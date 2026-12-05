package policy

import (
	"context"
	"testing"

	"yingce/backend/internal/agent/contract"
)

// TestPolicyContractsAreSatisfiable 断言三个策略接口各自可被一个最小实现满足——
// 接口定义若自相矛盾（例如返回值类型不完整、参数无法构造），这里会编译失败。
// 本包只立边界不搬实现，所以测试只验证「合同可实现」，不验证任何业务行为。
func TestPolicyContractsAreSatisfiable(t *testing.T) {
	var (
		_ ContextAssembler = stubAssembler{}
		_ Acceptance       = stubAcceptance{}
		_ Recovery         = stubRecovery{}
	)

	// 三个接口的最小实现必须真的能跑通一次调用（不是只满足签名）。
	if _, err := (stubAssembler{}).Assemble(context.Background(), AssembleInput{RunID: "r1"}); err != nil {
		t.Fatalf("stub assembler returned error: %v", err)
	}
	verdict, err := (stubAcceptance{}).Check(context.Background(), RunResult{RunID: "r1", Success: true})
	if err != nil || !verdict.Accepted {
		t.Fatalf("stub acceptance should accept a successful run: %+v (%v)", verdict, err)
	}
	plan, err := (stubRecovery{}).Plan(context.Background(), Failure{RunID: "r1", Kind: FailureBudget, Attempt: 1})
	if err != nil || plan.Action != RecoveryNone {
		t.Fatalf("budget failure must not auto-retry: %+v (%v)", plan, err)
	}
}

// TestPolicyFailureKindsAreClosed 断言失败类别闭集：新增类别必须同步这里，
// 避免「未分类失败被当成可重试」这类隐式约定漂移。
func TestPolicyFailureKindsAreClosed(t *testing.T) {
	kinds := []FailureKind{
		FailureTransport, FailureProvider, FailureBudget,
		FailurePolicy, FailureInternal, FailureUnknown,
	}
	seen := map[FailureKind]bool{}
	for _, kind := range kinds {
		if kind == "" {
			t.Fatal("failure kind must not be empty")
		}
		if seen[kind] {
			t.Fatalf("duplicate failure kind %q", kind)
		}
		seen[kind] = true
	}
	if len(seen) != 6 {
		t.Fatalf("failure kind set changed: got %d kinds", len(seen))
	}
}

// TestPolicyRecoveryActionsAreClosed 同上，恢复动作闭集。
func TestPolicyRecoveryActionsAreClosed(t *testing.T) {
	actions := []RecoveryAction{RecoveryRetry, RecoveryResume, RecoveryDegrade, RecoveryNone}
	seen := map[RecoveryAction]bool{}
	for _, action := range actions {
		if action == "" || seen[action] {
			t.Fatalf("invalid or duplicate recovery action %q", action)
		}
		seen[action] = true
	}
}

// TestPolicyUsesContractTypes 断言策略层消费 contract 的类型（事件、工具描述、会话句柄），
// 而不是自己另定一套——两层共用同一份契约是 D-02 的要求。
func TestPolicyUsesContractTypes(t *testing.T) {
	result := RunResult{
		RunID:   "r1",
		Success: true,
		Events:  []contract.Event{{Kind: contract.EventSettled}},
		Session: contract.SessionHandle{Transport: "stdio", NativeID: "n1"},
	}
	if len(result.Events) != 1 || result.Events[0].Kind != contract.EventSettled {
		t.Fatalf("policy must consume contract events: %+v", result.Events)
	}
	if result.Session.NativeID != "n1" {
		t.Fatalf("policy must consume contract session handle: %+v", result.Session)
	}

	input := AssembleInput{Tools: []contract.ToolDescriptor{{Name: "t1"}}}
	if len(input.Tools) != 1 || input.Tools[0].Name != "t1" {
		t.Fatalf("policy must consume contract tool descriptors: %+v", input.Tools)
	}
}

type stubAssembler struct{}

func (stubAssembler) Assemble(context.Context, AssembleInput) (AssembledContext, error) {
	return AssembledContext{}, nil
}

type stubAcceptance struct{}

func (stubAcceptance) Check(context.Context, RunResult) (Verdict, error) {
	return Verdict{Accepted: true}, nil
}

type stubRecovery struct{}

func (stubRecovery) Plan(context.Context, Failure) (RecoveryPlan, error) {
	return RecoveryPlan{Action: RecoveryNone, Reason: "budget exhausted"}, nil
}
