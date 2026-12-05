package app

// 票 01-13 T2 的验收测试：任务级团队配置 + 宿主编排入口。
// 成员执行器在测试里替换成假实现：不调模型、不起进程，只验证编排与持久化事实。

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"yingce/backend/internal/agent/dramagon"
	"yingce/backend/internal/model"
)

// teamMemberCall 记录一次成员执行（宿主侧收到的成员元数据与任务）。
type teamMemberCall struct {
	memberID  string
	role      string
	adapter   string
	model     string
	workspace string
	taskID    string
	taskBody  string
}

// withFakeTeamMemberRunner 把成员执行替换成假实现，返回调用记录读取函数。
func withFakeTeamMemberRunner(t *testing.T, outputs map[string]string, errs map[string]error) func() []teamMemberCall {
	t.Helper()
	var mu sync.Mutex
	calls := make([]teamMemberCall, 0, 2)
	previous := cloudAgentTeamMemberRunner
	cloudAgentTeamMemberRunner = func(_ *Service, _ context.Context, _ string, _ CloudAgentRequest, _ string, member dramagon.Member, task dramagon.Task) (string, error) {
		mu.Lock()
		calls = append(calls, teamMemberCall{
			memberID: member.ID, role: string(member.Role), adapter: member.Adapter, model: member.Model,
			workspace: member.Workspace, taskID: task.ID, taskBody: task.Body,
		})
		mu.Unlock()
		if err, ok := errs[member.ID]; ok && err != nil {
			return "", err
		}
		return outputs[member.ID], nil
	}
	t.Cleanup(func() { cloudAgentTeamMemberRunner = previous })
	return func() []teamMemberCall {
		mu.Lock()
		defer mu.Unlock()
		return append([]teamMemberCall(nil), calls...)
	}
}

func teamRunConfig() *CloudAgentRunConfig {
	return &CloudAgentRunConfig{Team: []CloudAgentTeamMember{
		{ID: "manager", Role: "manager", Adapter: "dsh", Model: "model-manager", Workspace: "wt-manager"},
		{ID: "worker", Role: "worker", Adapter: "claude-code", Model: "model-worker", Workspace: "wt-worker"},
	}}
}

func teamTestRequest() CloudAgentRequest {
	req := agentTestRequest()
	req.Prompt = "把一句话扩成两句"
	req.RunConfig = teamRunConfig()
	return req
}

// waitCloudAgentTeamTerminal 轮询到 run 终态（团队编排写终态，不走单会话收尾）。
func waitCloudAgentTeamTerminal(t *testing.T, s *Service, userID, runID string) *model.CloudAgentExecution {
	t.Helper()
	deadline := time.Now().Add(30 * time.Second)
	for time.Now().Before(deadline) {
		run, err := s.repo.CloudAgent(userID, runID)
		if err != nil {
			t.Fatalf("读取团队 run 失败：%v", err)
		}
		if cloudAgentRunTerminal(run.Status) {
			return run
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("团队 run %s 未在上限内收敛", runID)
	return nil
}

// teamEvents 读出 run 的全部事件（按类型分组便于断言）。
func teamEvents(t *testing.T, s *Service, userID, runID string) []CloudAgentEvent {
	t.Helper()
	view, err := s.CloudAgentRun(userID, runID, CloudAgentRunViewOptions{FromStart: true, EventLimit: 500})
	if err != nil {
		t.Fatalf("读取团队 run 事件失败：%v", err)
	}
	return view.Events
}

func eventsOfKind(events []CloudAgentEvent, kind string) []CloudAgentEvent {
	out := make([]CloudAgentEvent, 0, len(events))
	for _, event := range events {
		if event.Type == kind {
			out = append(out, event)
		}
	}
	return out
}

// 1. 缺省零语义：请求体与今天逐字节一致（runConfig / team 键都不出现）。
func TestCloudAgentTeamDefaultRequestUnchanged(t *testing.T) {
	encoded, err := json.Marshal(CloudAgentRequest{})
	if err != nil {
		t.Fatalf("序列化缺省请求失败: %v", err)
	}
	if strings.Contains(string(encoded), "runConfig") || strings.Contains(string(encoded), "team") {
		t.Fatalf("缺省请求体不得出现 runConfig / team 键: %s", encoded)
	}
	// 显式配置只有 runtime 时，team 键同样不出现（omitempty）。
	explicit, err := json.Marshal(CloudAgentRequest{RunConfig: &CloudAgentRunConfig{Runtime: "dramagon"}})
	if err != nil {
		t.Fatalf("序列化显式配置失败: %v", err)
	}
	if !strings.Contains(string(explicit), `"runConfig":{"runtime":"dramagon"}`) {
		t.Fatalf("显式 runtime 的请求体 = %s, want 含 {\"runtime\":\"dramagon\"}", explicit)
	}
	if strings.Contains(string(explicit), "team") {
		t.Fatalf("未配置团队时不得出现 team 键: %s", explicit)
	}
	service := &Service{dataDir: t.TempDir()}
	config, err := service.ResolveRunConfig(CloudAgentRunConfig{})
	if err != nil {
		t.Fatalf("ResolveRunConfig(空配置) error = %v, want nil", err)
	}
	if !config.IsZero() {
		t.Fatalf("ResolveRunConfig(空配置) = %+v, want 零值配置", config)
	}
	members, err := service.ResolveTeamMembers(CloudAgentRunConfig{})
	if err != nil || members != nil {
		t.Fatalf("缺省团队配置应返回 nil 成员且无错误：%+v / %v", members, err)
	}
}

// 2. 团队配置校验：非法团队在建 run 之前被拒，合法团队归一化成 dramagon.Member。
func TestCloudAgentTeamConfigValidation(t *testing.T) {
	service := &Service{dataDir: t.TempDir()}
	valid := []CloudAgentTeamMember{
		{ID: "manager", Role: "manager", Adapter: "dsh", Model: "model-a", Workspace: "wt-manager"},
		{ID: "worker", Role: "worker", Adapter: "codex", Model: "model-b"},
	}
	members, err := service.ResolveTeamMembers(CloudAgentRunConfig{Team: valid})
	if err != nil {
		t.Fatalf("合法团队配置被拒：%v", err)
	}
	if len(members) != 2 || members[0].Role != dramagon.RoleManager || members[1].Role != dramagon.RoleWorker {
		t.Fatalf("成员归一化不符：%+v", members)
	}
	if members[0].Adapter == members[1].Adapter || members[0].Model == members[1].Model {
		t.Fatalf("两个成员应使用不同 adapter 与不同模型：%+v", members)
	}

	invalid := map[string][]CloudAgentTeamMember{
		"缺 manager":     {{ID: "w", Role: "worker", Adapter: "codex", Model: "m"}},
		"缺 worker":      {{ID: "m", Role: "manager", Adapter: "dsh", Model: "m"}},
		"重复 ID":         {{ID: "m", Role: "manager", Adapter: "dsh", Model: "m"}, {ID: "m", Role: "worker", Adapter: "codex", Model: "m2"}},
		"非法角色":         {{ID: "m", Role: "boss", Adapter: "dsh", Model: "m"}, {ID: "w", Role: "worker", Adapter: "codex", Model: "m2"}},
		"空 adapter":     {{ID: "m", Role: "manager", Model: "m"}, {ID: "w", Role: "worker", Adapter: "codex", Model: "m2"}},
		"空模型":           {{ID: "m", Role: "manager", Adapter: "dsh"}, {ID: "w", Role: "worker", Adapter: "codex", Model: "m2"}},
		"工作空间逃逸":       {{ID: "m", Role: "manager", Adapter: "dsh", Model: "m", Workspace: "../escape"}, {ID: "w", Role: "worker", Adapter: "codex", Model: "m2"}},
		"成员数超过安全上限":    manyTeamMembers(cloudAgentTeamMaxMembers + 1),
	}
	for name, team := range invalid {
		t.Run(name, func(t *testing.T) {
			if _, err := service.ResolveTeamMembers(CloudAgentRunConfig{Team: team}); err == nil {
				t.Fatalf("%s：非法团队配置必须被拒绝", name)
			}
			// ResolveRunConfig 与团队校验同源：非法团队不得拿到可用的零值配置继续走默认链路。
			if config, err := service.ResolveRunConfig(CloudAgentRunConfig{Team: team}); err == nil || !config.IsZero() {
				t.Fatalf("%s：ResolveRunConfig 必须报错并返回零值配置（got %+v / %v）", name, config, err)
			}
		})
	}
}

func manyTeamMembers(count int) []CloudAgentTeamMember {
	members := make([]CloudAgentTeamMember, 0, count)
	for i := 0; i < count; i++ {
		role := "worker"
		if i == 0 {
			role = "manager"
		}
		members = append(members, CloudAgentTeamMember{ID: "m" + string(rune('a'+i%26)) + string(rune('a'+i/26)), Role: role, Adapter: "dsh", Model: "model"})
	}
	return members
}

// 3. 非法团队配置在建 run 之前被拒，不留下任何任务。
func TestCloudAgentTeamInvalidConfigRejectedBeforeCreatingRun(t *testing.T) {
	s, db := wiringTestService(t)
	req := agentTestRequest()
	req.RunConfig = &CloudAgentRunConfig{Team: []CloudAgentTeamMember{{ID: "solo", Role: "worker", Adapter: "codex", Model: "m"}}}
	if _, err := s.CreateCloudAgentRun("user", req, ""); err == nil {
		t.Fatal("缺 manager 的团队配置必须在建 run 前被拒绝")
	}
	var tasks int64
	if err := db.Model(&model.Task{}).Where("operation = ?", cloudAgentOperation).Count(&tasks).Error; err != nil {
		t.Fatalf("统计任务失败: %v", err)
	}
	if tasks != 0 {
		t.Fatalf("非法团队配置不得创建 run，got %d 个 cloud_agent 任务", tasks)
	}
}

// 4. Truth 1：带团队配置的 run 起两个成员（不同模型与工作空间）并经 mailbox 收敛，
//    消息无重复投递、等待无泄漏，run 终态由宿主写入。
func TestCloudAgentTeamRunCollaboratesViaMailbox(t *testing.T) {
	s, _ := wiringTestService(t)
	calls := withFakeTeamMemberRunner(t, map[string]string{"manager": "派给 worker 的活", "worker": "干完了"}, nil)

	run, err := s.CreateCloudAgentRun("user", teamTestRequest(), "")
	if err != nil {
		t.Fatalf("创建团队 run 失败：%v", err)
	}
	if !s.startCloudAgentTeamRun("user", run.ID) {
		t.Fatal("带团队配置的 run 必须由团队编排接管")
	}
	execution := waitCloudAgentTeamTerminal(t, s, "user", run.ID)
	if execution.Status != "completed" {
		t.Fatalf("团队 run 终态 = %q，want completed（failure=%q）", execution.Status, execution.FailureMessage)
	}

	// 两个成员各自独立执行一次：不同 adapter / 模型 / 工作空间。
	recorded := calls()
	if len(recorded) != 2 {
		t.Fatalf("成员执行次数 = %d，want 2：%+v", len(recorded), recorded)
	}
	if recorded[0].memberID != "manager" || recorded[1].memberID != "worker" {
		t.Fatalf("成员执行顺序不符：%+v", recorded)
	}
	if recorded[0].model == recorded[1].model || recorded[0].adapter == recorded[1].adapter || recorded[0].workspace == recorded[1].workspace {
		t.Fatalf("两个成员必须用不同 adapter / 模型 / 工作空间：%+v / %+v", recorded[0], recorded[1])
	}
	if recorded[1].taskBody != "派给 worker 的活" {
		t.Fatalf("worker 的任务正文应是 manager 的执行结果：%q", recorded[1].taskBody)
	}

	events := teamEvents(t, s, "user", run.ID)
	if len(eventsOfKind(events, "team_started")) != 1 {
		t.Fatalf("应恰好有一条 team_started 事件：%+v", events)
	}
	messages := eventsOfKind(events, "team_message")
	assigned, reported := 0, 0
	seen := map[string]int{}
	for _, event := range messages {
		memberID, _ := event.Payload["memberId"].(string)
		messageID, _ := event.Payload["messageId"].(string)
		kind, _ := event.Payload["kind"].(string)
		if messageID == "" {
			t.Fatalf("team_message 缺少 messageId：%+v", event.Payload)
		}
		seen[memberID+"\x00"+messageID]++
		if seen[memberID+"\x00"+messageID] > 1 {
			t.Fatalf("消息 %s 被成员 %s 收到两次", messageID, memberID)
		}
		switch kind {
		case dramagon.KindTaskAssigned:
			assigned++
		case dramagon.KindTaskReported:
			reported++
		}
	}
	if assigned == 0 || reported == 0 {
		t.Fatalf("应至少有 1 条 manager 派发与 1 条 worker 回报：assigned=%d reported=%d", assigned, reported)
	}

	completed := eventsOfKind(events, "team_completed")
	if len(completed) != 1 {
		t.Fatalf("应恰好有一条 team_completed 事件：%+v", events)
	}
	payload := completed[0].Payload
	if converged, _ := payload["converged"].(bool); !converged {
		t.Fatalf("任务板未收敛：%+v", payload)
	}
	if waiters, _ := payload["parkedWaiters"].(float64); waiters != 0 {
		t.Fatalf("收敛后仍有 %v 个 waiter 留在 park 表", payload["parkedWaiters"])
	}
	if duplicates, _ := payload["duplicates"].([]any); len(duplicates) != 0 {
		t.Fatalf("同一消息被重复投递：%+v", duplicates)
	}
	board, _ := payload["board"].([]any)
	if len(board) != 1 {
		t.Fatalf("任务板应只有一条任务：%+v", payload["board"])
	}
	task, _ := board[0].(map[string]any)
	if task["from"] != "manager" || task["assignee"] != "worker" || task["status"] != string(dramagon.TaskDone) || task["result"] != "干完了" {
		t.Fatalf("任务板状态不符：%+v", task)
	}
}

// 5. 调度分叉：带团队配置的 run 走团队编排、不起单会话；不带团队配置的 run 逐字保持今天行为。
func TestCloudAgentTeamCoordinatorRoutesTeamRun(t *testing.T) {
	s, _ := wiringTestService(t)
	calls := withFakeTeamMemberRunner(t, map[string]string{"manager": "派活", "worker": "完成"}, nil)

	teamRun, err := s.CreateCloudAgentRun("user", teamTestRequest(), "")
	if err != nil {
		t.Fatalf("创建团队 run 失败：%v", err)
	}
	// 生产漏斗：startCloudAgentPi 是 create / replay / recovery / resume 的唯一入口。
	s.disablePiRuntime = false
	s.startCloudAgentPi("user", teamRun.ID)
	execution := waitCloudAgentTeamTerminal(t, s, "user", teamRun.ID)
	if execution.Status != "completed" {
		t.Fatalf("团队 run 终态 = %q，want completed（failure=%q）", execution.Status, execution.FailureMessage)
	}
	if len(calls()) != 2 {
		t.Fatalf("团队 run 应由团队编排执行两个成员：%+v", calls())
	}

	// 不带团队配置：分叉必须返回 false，交给今天的单会话链路（这里只断言不接管）。
	plainRequest := agentTestRequest()
	plainRequest.IdempotencyKey = "agent-team-plain-key"
	plainRun, err := s.CreateCloudAgentRun("user", plainRequest, "")
	if err != nil {
		t.Fatalf("创建缺省 run 失败：%v", err)
	}
	if s.startCloudAgentTeamRun("user", plainRun.ID) {
		t.Fatal("不带团队配置的 run 不得被团队编排接管")
	}
	// 终态 run（含待清理）同样不接管：收尾仍走既有路径。
	if s.startCloudAgentTeamRun("user", teamRun.ID) {
		t.Fatal("终态 run 不得被团队编排再次接管")
	}
}

// 6. 成员执行失败：任务板收敛到 failed，宿主写失败终态，成员事实落进父 run。
func TestCloudAgentTeamMemberFailureWritesFailedRun(t *testing.T) {
	s, _ := wiringTestService(t)
	withFakeTeamMemberRunner(t, map[string]string{"manager": "派活"}, map[string]error{"worker": errors.New("模型不可用")})

	run, err := s.CreateCloudAgentRun("user", teamTestRequest(), "")
	if err != nil {
		t.Fatalf("创建团队 run 失败：%v", err)
	}
	if !s.startCloudAgentTeamRun("user", run.ID) {
		t.Fatal("带团队配置的 run 必须由团队编排接管")
	}
	execution := waitCloudAgentTeamTerminal(t, s, "user", run.ID)
	if execution.Status != "failed" {
		t.Fatalf("成员失败时 run 终态 = %q，want failed", execution.Status)
	}
	events := teamEvents(t, s, "user", run.ID)
	completed := eventsOfKind(events, "team_completed")
	if len(completed) != 1 {
		t.Fatalf("失败的一轮也应写出 team_completed：%+v", events)
	}
	board, _ := completed[0].Payload["board"].([]any)
	if len(board) != 1 {
		t.Fatalf("任务板应有一条失败任务：%+v", completed[0].Payload["board"])
	}
	task, _ := board[0].(map[string]any)
	if task["status"] != string(dramagon.TaskFailed) {
		t.Fatalf("任务板状态应为 failed：%+v", task)
	}
}

// 7. 进程重启后的恢复不重跑：已启动过团队编排的 run 直接如实失败，不重复执行成员。
func TestCloudAgentTeamRunNotRestartedAfterProcessRestart(t *testing.T) {
	s, _ := wiringTestService(t)
	calls := withFakeTeamMemberRunner(t, map[string]string{"manager": "派活", "worker": "完成"}, nil)

	run, err := s.CreateCloudAgentRun("user", teamTestRequest(), "")
	if err != nil {
		t.Fatalf("创建团队 run 失败：%v", err)
	}
	members, err := s.ResolveTeamMembers(*teamRunConfig())
	if err != nil {
		t.Fatalf("解析团队成员失败：%v", err)
	}
	if err := s.mutateCloudAgentTeamRun("user", run.ID, "", "", []cloudAgentTeamEvent{{kind: "team_started", payload: map[string]any{"text": "已启动"}}}); err != nil {
		t.Fatalf("写入 team_started 失败：%v", err)
	}
	err = s.runCloudAgentTeamSession(context.Background(), "user", run.ID, members)
	if err == nil || !strings.Contains(err.Error(), "已启动过") {
		t.Fatalf("已启动过的团队 run 必须拒绝重跑：%v", err)
	}
	if len(calls()) != 0 {
		t.Fatalf("拒绝重跑时不得执行任何成员：%+v", calls())
	}
	execution, err := s.repo.CloudAgent("user", run.ID)
	if err != nil {
		t.Fatalf("读取 run 失败：%v", err)
	}
	if execution.Status != "failed" {
		t.Fatalf("拒绝重跑的 run 终态 = %q，want failed", execution.Status)
	}
}
