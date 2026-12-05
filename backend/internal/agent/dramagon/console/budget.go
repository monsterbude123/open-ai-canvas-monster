package console

import (
	"errors"
	"fmt"
	"sync"
)

// Limits 是预算上限；零值表示对应维度不限制（与 policy.Budget 的口径一致）。
type Limits struct {
	// MaxContextTokens 是上下文窗口上限；0 表示不限制。
	MaxContextTokens int64
	// MaxOutputTokens 是累计输出上限；0 表示不限制。
	MaxOutputTokens int64
	// MaxToolCalls 是工具调用次数上限；0 表示不限制。
	MaxToolCalls int
}

// Validate 拒绝负数上限：负数不是"不限制"，是配置错误。
func (l Limits) Validate() error {
	switch {
	case l.MaxContextTokens < 0:
		return fmt.Errorf("console: max context tokens must not be negative, got %d", l.MaxContextTokens)
	case l.MaxOutputTokens < 0:
		return fmt.Errorf("console: max output tokens must not be negative, got %d", l.MaxOutputTokens)
	case l.MaxToolCalls < 0:
		return fmt.Errorf("console: max tool calls must not be negative, got %d", l.MaxToolCalls)
	}
	return nil
}

// Usage 是一次计量的用量。
type Usage struct {
	ContextTokens int64
	OutputTokens  int64
	ToolCalls     int
}

// Dimension 是预算维度闭集。
type Dimension string

const (
	// DimensionContext 是上下文 token 维度。
	DimensionContext Dimension = "context_tokens"
	// DimensionOutput 是输出 token 维度。
	DimensionOutput Dimension = "output_tokens"
	// DimensionToolCalls 是工具调用次数维度。
	DimensionToolCalls Dimension = "tool_calls"
)

// Decision 是一次计量的判定。
type Decision struct {
	// Allowed 为 false 表示这次计量不被放行。
	Allowed bool
	// Terminal 为 true 表示超限即终局：账本不再放行任何后续计量，也不再累加用量。
	Terminal bool
	// Dimension 是超限维度；未超限时为空。
	Dimension Dimension
	// Reason 是判定理由；超限时可直接展示。
	Reason string
}

// ErrNegativeUsage 表示调用方给了负数用量：负数不是退款，是调用错误。
var ErrNegativeUsage = errors.New("console: usage must not be negative")

// Budget 是一个 run 的预算账本：计量累加，超限即终局。
//
// 终局是本层的核心不变量：一旦某个维度超限，账本进入终局，之后的计量一律不再放行
// 也不再累加——超限的 run 不允许继续花钱。账本只记账、不执行：终止进程由进程治理
// 职责（dramagon.Supervisor）负责，本类型不碰进程。
type Budget struct {
	mu       sync.Mutex
	limits   Limits
	usage    Usage
	terminal *Decision
}

// NewBudget 校验上限并开一个空账本。
func NewBudget(limits Limits) (*Budget, error) {
	if err := limits.Validate(); err != nil {
		return nil, err
	}
	return &Budget{limits: limits}, nil
}

// Charge 计量一次用量并给出判定。负数用量返回 ErrNegativeUsage 且不记账。
func (b *Budget) Charge(usage Usage) (Decision, error) {
	if usage.ContextTokens < 0 || usage.OutputTokens < 0 || usage.ToolCalls < 0 {
		return Decision{Reason: ErrNegativeUsage.Error()}, ErrNegativeUsage
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.terminal != nil {
		return *b.terminal, nil
	}
	b.usage.ContextTokens += usage.ContextTokens
	b.usage.OutputTokens += usage.OutputTokens
	b.usage.ToolCalls += usage.ToolCalls
	if dimension, reason, exceeded := b.exceededLocked(); exceeded {
		decision := Decision{Dimension: dimension, Terminal: true, Reason: reason}
		b.terminal = &decision
		return decision, nil
	}
	return Decision{Allowed: true}, nil
}

// Usage 返回当前累计用量（终局后不再变化）。
func (b *Budget) Usage() Usage {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.usage
}

// Limits 返回本账本的上限。
func (b *Budget) Limits() Limits { return b.limits }

// Exhausted 返回账本是否已进入终局。
func (b *Budget) Exhausted() bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.terminal != nil
}

// exceededLocked 按固定顺序（上下文 → 输出 → 工具调用）判定超限维度。
func (b *Budget) exceededLocked() (Dimension, string, bool) {
	switch {
	case b.limits.MaxContextTokens > 0 && b.usage.ContextTokens > b.limits.MaxContextTokens:
		return DimensionContext, fmt.Sprintf("上下文用量 %d 超过上限 %d", b.usage.ContextTokens, b.limits.MaxContextTokens), true
	case b.limits.MaxOutputTokens > 0 && b.usage.OutputTokens > b.limits.MaxOutputTokens:
		return DimensionOutput, fmt.Sprintf("输出用量 %d 超过上限 %d", b.usage.OutputTokens, b.limits.MaxOutputTokens), true
	case b.limits.MaxToolCalls > 0 && b.usage.ToolCalls > b.limits.MaxToolCalls:
		return DimensionToolCalls, fmt.Sprintf("工具调用 %d 次超过上限 %d", b.usage.ToolCalls, b.limits.MaxToolCalls), true
	}
	return "", "", false
}
