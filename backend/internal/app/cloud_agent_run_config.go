package app

import (
	"path/filepath"
	"strings"

	"yingce/backend/internal/agent/dramagon"
)

// agentWorkspaceDirectory 是工作空间白名单根在数据目录下的固定子目录：工作空间只在
// 这里分配，宿主其它路径都不是候选（照 run-directories 的隔离先例：目录由服务自己
// 掌握，不接受调用方给的任意宿主路径）。
const agentWorkspaceDirectory = "agent-workspaces"

// CloudAgentRunConfig 是 run 创建请求里的任务级配置（对应 dramagon.RunConfig）。
// 字段全部可选；缺省时 ResolveRunConfig 返回零值配置，行为与今天完全一致。
type CloudAgentRunConfig struct {
	Runtime   string `json:"runtime,omitempty"`
	Agent     string `json:"agent,omitempty"`
	Model     string `json:"model,omitempty"`
	Workspace string `json:"workspace,omitempty"`
}

// agentWorkspaceRoots 返回允许分配工作空间的根目录列表。没有数据目录就没有白名单：
// 调用方拿不到任何根，workspace 非空即被拒绝（fail-closed，不退化成任意宿主路径）。
func (s *Service) agentWorkspaceRoots() []string {
	dataDir := strings.TrimSpace(s.dataDir)
	if dataDir == "" {
		return nil
	}
	return []string{filepath.Join(dataDir, agentWorkspaceDirectory)}
}

// ResolveRunConfig 把请求里的配置解析成 dramagon.RunConfig：
//   - 配置全空 → 返回零值 RunConfig（IsZero=true），不触碰任何既有默认链路
//   - runtime 非空 → 校验它能被注册表解析（未知即报错，不静默回退）
//   - workspace 非空 → 校验在白名单根下
//
// 校验本身在 dramagon.RunConfig.Validate 里完成（runtime 经注册表解析、workspace 经
// 白名单根解析），本方法不按 runtime 名字分支；失败一律返回零值配置，让调用方无法
// 拿着半份配置继续走默认链路。
func (s *Service) ResolveRunConfig(input CloudAgentRunConfig) (dramagon.RunConfig, error) {
	config := dramagon.RunConfig{
		Runtime:   input.Runtime,
		Agent:     input.Agent,
		Model:     input.Model,
		Workspace: input.Workspace,
	}
	if err := config.Validate(s.agentWorkspaceRoots()); err != nil {
		return dramagon.RunConfig{}, err
	}
	// 校验通过后落成规范化值：注册表按 trim 后的名字解析，空白不该带进配置。
	return dramagon.RunConfig{
		Runtime:   strings.TrimSpace(config.Runtime),
		Agent:     strings.TrimSpace(config.Agent),
		Model:     strings.TrimSpace(config.Model),
		Workspace: strings.TrimSpace(config.Workspace),
	}, nil
}
