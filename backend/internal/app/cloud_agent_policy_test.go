package app

// 票 01-14 T3 的验收测试：policy 三实现在宿主链路上被真实消费。
//   - ContextAssembler → 请求构建：模型覆盖与装配校验
//   - Acceptance       → run 收尾：verdict 事件写回，三态可区分
//   - Recovery         → 失败终态：recovery_plan 事件写回
//
// 判据不依赖模型输出：这里只验证宿主链路把 policy 的结论写进事件流，不起进程、不调模型。

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"testing"
	"time"

	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

// policyVerdictEvents 读出 run 的全部事件里的 verdict / recovery_plan 事件。
func policyVerdictEvents(t *testing.T, s *Service, userID, runID string) []CloudAgentEvent {
	t.Helper()
	view, err := s.CloudAgentRun(userID, runID, CloudAgentRunViewOptions{FromStart: true, EventLimit: 500})
	if err != nil {
		t.Fatalf("读取 run 事件失败：%v", err)
	}
	out := make([]CloudAgentEvent, 0, 4)
	for _, event := range view.Events {
		if event.Type == "verdict" || event.Type == "recovery_plan" {
			out = append(out, event)
		}
	}
	return out
}

// policyMutateState 改运行状态并落检查点（测试用：只改本用例关心的字段）。
func policyMutateState(t *testing.T, s *Service, userID, runID string, mutate func(state *cloudAgentRuntime)) {
	t.Helper()
	run, err := s.repo.CloudAgent(userID, runID)
	if err != nil {
		t.Fatalf("读取 run 失败：%v", err)
	}
	err = s.repo.MutateCloudAgent(userID, runID, run.Revision, func(current *model.CloudAgentExecution, _ *repository.Repository) error {
		state, decodeErr := cloudAgentDecode(current)
		if decodeErr != nil {
			return decodeErr
		}
		mutate(&state)
		return cloudAgentSave(current, &state)
	})
	if err != nil {
		t.Fatalf("改写运行状态失败：%v", err)
	}
}

// policyNewRunningRun 建一个可收尾的 run（助手响应计数置 1，模拟本轮已有真实回复）。
// 每个 run 用独立幂等键：同一幂等键会被重放成同一个 run，三态用例就分不出来了。
func policyNewRunningRun(t *testing.T, s *Service, mutate func(state *cloudAgentRuntime)) string {
	t.Helper()
	req := agentTestRequest()
	req.IdempotencyKey = fmt.Sprintf("policy-verdict-%s-%d", t.Name(), time.Now().UnixNano())
	run, err := s.CreateCloudAgentRun("user", req, "")
	if err != nil {
		t.Fatalf("创建 run 失败：%v", err)
	}
	policyMutateState(t, s, "user", run.ID, func(state *cloudAgentRuntime) {
		state.PiAssistantResponses = 1
		state.ActiveTaskID = ""
		if mutate != nil {
			mutate(state)
		}
	})
	return run.ID
}

// TestCloudAgentPolicyVerdictOnCompletion 断言 run 收尾必经 Acceptance，verdict 以事件写回。
func TestCloudAgentPolicyVerdictOnCompletion(t *testing.T) {
	s, _ := wiringTestService(t)
	runID := policyNewRunningRun(t, s, nil)

	if err := s.completeCloudAgentPiRun("user", runID); err != nil {
		t.Fatalf("收尾失败：%v", err)
	}
	execution, err := s.repo.CloudAgent("user", runID)
	if err != nil {
		t.Fatalf("读取 run 失败：%v", err)
	}
	if execution.Status != "completed" {
		t.Fatalf("验收通过后 run 应完成：status=%s failure=%s", execution.Status, execution.FailureMessage)
	}
	verdicts := policyVerdictEvents(t, s, "user", runID)
	if len(verdicts) != 1 || verdicts[0].Type != "verdict" {
		t.Fatalf("收尾必须写恰好一条 verdict 事件：%+v", verdicts)
	}
	payload := verdicts[0].Payload
	if payload["verdict"] != "accepted" || payload["accepted"] != true || payload["needsReview"] != false {
		t.Fatalf("verdict 载荷 = %+v，want accepted", payload)
	}
	if reason, _ := payload["reason"].(string); reason == "" {
		t.Fatalf("verdict 必须带理由：%+v", payload)
	}
}

// TestCloudAgentPolicyVerdictNeedsReview 断言「不确定」不是拒绝：带最后一次错误的成功收尾
// 判 needs_review，run 仍完成，verdict 三态可区分。
func TestCloudAgentPolicyVerdictNeedsReview(t *testing.T) {
	s, _ := wiringTestService(t)
	runID := policyNewRunningRun(t, s, func(state *cloudAgentRuntime) {
		state.LastError = "上游 500（已重试成功）"
	})

	if err := s.completeCloudAgentPiRun("user", runID); err != nil {
		t.Fatalf("收尾失败：%v", err)
	}
	execution, err := s.repo.CloudAgent("user", runID)
	if err != nil {
		t.Fatalf("读取 run 失败：%v", err)
	}
	if execution.Status != "completed" {
		t.Fatalf("needs_review 不是拒绝：status=%s", execution.Status)
	}
	verdicts := policyVerdictEvents(t, s, "user", runID)
	if len(verdicts) != 1 {
		t.Fatalf("收尾必须写恰好一条 verdict 事件：%+v", verdicts)
	}
	payload := verdicts[0].Payload
	if payload["verdict"] != "needs_review" || payload["accepted"] != false || payload["needsReview"] != true {
		t.Fatalf("verdict 载荷 = %+v，want needs_review", payload)
	}
}

// TestCloudAgentPolicyVerdictOnFailureWithRecoveryPlan 断言失败终态同样过 policy：
// verdict 判 rejected 且带可直接展示的理由，并写出恢复计划事件。
func TestCloudAgentPolicyVerdictOnFailureWithRecoveryPlan(t *testing.T) {
	s, _ := wiringTestService(t)
	runID := policyNewRunningRun(t, s, nil)

	s.failPiRunner(runID, "user", errors.New("上游 500"))

	execution, err := s.repo.CloudAgent("user", runID)
	if err != nil {
		t.Fatalf("读取 run 失败：%v", err)
	}
	if execution.Status != "failed" {
		t.Fatalf("失败终态 = %s，want failed", execution.Status)
	}
	events := policyVerdictEvents(t, s, "user", runID)
	var verdict, plan *CloudAgentEvent
	for index := range events {
		switch events[index].Type {
		case "verdict":
			verdict = &events[index]
		case "recovery_plan":
			plan = &events[index]
		}
	}
	if verdict == nil || plan == nil {
		t.Fatalf("失败终态必须同时写 verdict 与 recovery_plan：%+v", events)
	}
	if verdict.Payload["verdict"] != "rejected" || verdict.Payload["accepted"] != false || verdict.Payload["needsReview"] != false {
		t.Fatalf("失败 verdict 载荷 = %+v，want rejected", verdict.Payload)
	}
	if reason, _ := verdict.Payload["reason"].(string); reason != "上游 500" {
		t.Fatalf("拒绝理由必须可直接展示：%+v", verdict.Payload)
	}
	action, _ := plan.Payload["action"].(string)
	switch action {
	case "retry", "resume", "degrade", "none":
	default:
		t.Fatalf("恢复动作必须落在闭集内：%+v", plan.Payload)
	}
	if reason, _ := plan.Payload["reason"].(string); reason == "" {
		t.Fatalf("恢复计划必须带理由：%+v", plan.Payload)
	}
}

// TestCloudAgentPolicyVerdictStatesAreDistinguishable 把三条链路放在一起断言三态取值
// 两两不同——「验收只有成功一种取值」在这里会失败。
func TestCloudAgentPolicyVerdictStatesAreDistinguishable(t *testing.T) {
	s, _ := wiringTestService(t)

	acceptedRun := policyNewRunningRun(t, s, nil)
	if err := s.completeCloudAgentPiRun("user", acceptedRun); err != nil {
		t.Fatalf("收尾失败：%v", err)
	}
	uncertainRun := policyNewRunningRun(t, s, func(state *cloudAgentRuntime) { state.LastError = "上游 500" })
	if err := s.completeCloudAgentPiRun("user", uncertainRun); err != nil {
		t.Fatalf("收尾失败：%v", err)
	}
	rejectedRun := policyNewRunningRun(t, s, nil)
	s.failPiRunner(rejectedRun, "user", errors.New("上游 500"))

	states := map[string]bool{}
	for _, runID := range []string{acceptedRun, uncertainRun, rejectedRun} {
		events := policyVerdictEvents(t, s, "user", runID)
		if len(events) == 0 || events[0].Type != "verdict" {
			t.Fatalf("run %s 没有 verdict 事件：%+v", runID, events)
		}
		state, _ := events[0].Payload["verdict"].(string)
		states[state] = true
	}
	for _, want := range []string{"accepted", "needs_review", "rejected"} {
		if !states[want] {
			t.Fatalf("三态取值 %q 未出现：%+v", want, states)
		}
	}
	if len(states) != 3 {
		t.Fatalf("三态必须可区分：%+v", states)
	}
}

// TestCloudAgentPolicyVerdictAssemblerConsumedByRequestBuild 断言请求构建真的经过
// ContextAssembler：任务级模型覆盖由装配器应用，装配失败直接报错而不是发空上下文。
func TestCloudAgentPolicyVerdictAssemblerConsumedByRequestBuild(t *testing.T) {
	s, _ := wiringTestService(t)
	run, err := s.CreateCloudAgentRun("user", agentTestRequest(), "")
	if err != nil {
		t.Fatalf("创建 run 失败：%v", err)
	}
	task, state, err := s.cloudAgentTask("user", run.ID)
	if err != nil {
		t.Fatalf("读取 run 失败：%v", err)
	}
	execution, err := s.repo.CloudAgent("user", run.ID)
	if err != nil {
		t.Fatalf("读取执行记录失败：%v", err)
	}
	runtimeState, err := cloudAgentDecode(execution)
	if err != nil {
		t.Fatalf("解码执行记录失败：%v", err)
	}
	runtimeState.Request.RunConfig = &CloudAgentRunConfig{Model: "model-override"}
	input := map[string]any{}
	if err := json.Unmarshal([]byte(task.InputJSON), &input); err != nil {
		t.Fatalf("解析任务输入失败：%v", err)
	}
	canonical := stateCanonicalFromInput(input)
	params := EnhancedPiRequestParams{
		UserID: "user", RunID: run.ID, CanvasID: state.Request.CanvasID,
		Prompt: state.Request.Prompt, SystemPrompt: canonical.SystemPrompt,
		ModelID:      firstNonEmpty(state.Request.ChannelModelKey, state.Request.Model),
		RuntimeState: &runtimeState, Canonical: &canonical,
	}

	request, err := s.buildEnhancedPiRequest(context.Background(), params)
	if err != nil {
		t.Fatalf("请求构建失败：%v", err)
	}
	var modelConfig map[string]any
	if err := json.Unmarshal(request.Model, &modelConfig); err != nil {
		t.Fatalf("解析模型配置失败：%v", err)
	}
	if modelConfig["id"] != "model-override" {
		t.Fatalf("任务级模型覆盖必须经装配器生效：%+v", modelConfig)
	}
	if request.Prompt != state.Request.Prompt || request.SystemPrompt != canonical.SystemPrompt {
		t.Fatalf("提示词必须来自装配结果：prompt=%q system=%q", request.Prompt, request.SystemPrompt)
	}

	// 装配失败（没有提示词）必须报错，而不是把空上下文发给 runtime。
	params.Prompt = "   "
	if _, err := s.buildEnhancedPiRequest(context.Background(), params); err == nil {
		t.Fatal("缺提示词的装配必须失败，不得静默降级成空上下文")
	}
}
