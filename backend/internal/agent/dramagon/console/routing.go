package console

import (
	"fmt"
	"strings"

	"yingce/backend/internal/agent/dramagon"
)

// Route 是一次 run 的路由结果。
type Route struct {
	// Runtime 是 runtime 实现标识；空表示交给注册表解析默认实现。
	// 本层不按名字分支，也不把空值补成某个具体名字（D-16）。
	Runtime string
	// Adapter 是 adapter 标识；空表示由 runtime 自己的默认 adapter 处理。
	Adapter string
	// Model 是任务级模型覆盖；空表示沿用请求里的模型字段。
	Model string
	// Workspace 是工作空间标识；空表示不指定（走默认工作空间）。
	Workspace string
}

// Router 经注册表解析 runtime 与 adapter。
type Router struct {
	roots         []string
	adapterLookup func(name string) bool
}

// NewRouter 构造路由器。adapterLookup 为 nil 时本层不判定 adapter 是否存在，
// 由 runtime 侧的 adapter 注册表解析。
func NewRouter(roots []string, adapterLookup func(name string) bool) *Router {
	return &Router{roots: append([]string(nil), roots...), adapterLookup: adapterLookup}
}

// Resolve 解析任务级配置。
//
// runtime 与 workspace 的校验复用 dramagon.RunConfig.Validate：runtime 经注册表解析
// （未知即报错，不静默回退），workspace 经白名单根解析。本层不另写一套注册表判定，
// 也不按 runtime 名字分支。
//
// adapter 与 model 只拒绝"显式给了空白"——空白不是缺省，缺省必须省略字段；否则会
// 出现「指定了 A 却跑了 B 且无人知道」的静默回退。adapter 的存在性由注册表判定：
// 宿主注入了 lookup 就在本层判定，没注入就交给 runtime 侧注册表。
func (r *Router) Resolve(config dramagon.RunConfig) (Route, error) {
	if err := config.Validate(r.roots); err != nil {
		return Route{}, err
	}
	// RunConfig 里 adapter 标识的字段名是 Agent（任务级 Agent = adapter 注册表的 key）。
	adapter, err := trimmedIdentifier("adapter", config.Agent)
	if err != nil {
		return Route{}, err
	}
	model, err := trimmedIdentifier("model", config.Model)
	if err != nil {
		return Route{}, err
	}
	if adapter != "" && r.adapterLookup != nil && !r.adapterLookup(adapter) {
		return Route{}, fmt.Errorf("console: unknown adapter %q", adapter)
	}
	return Route{
		Runtime:   strings.TrimSpace(config.Runtime),
		Adapter:   adapter,
		Model:     model,
		Workspace: strings.TrimSpace(config.Workspace),
	}, nil
}

// trimmedIdentifier 归一化标识：空字段是缺省（合法），显式空白是错误。
func trimmedIdentifier(label, value string) (string, error) {
	if value == "" {
		return "", nil
	}
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return "", fmt.Errorf("console: %s must not be blank; omit the field to keep the default", label)
	}
	return trimmed, nil
}
