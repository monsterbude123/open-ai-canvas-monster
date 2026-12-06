package app

import (
	"context"
	"os"
	"strings"

	agentruntime "yingce/backend/internal/agent/runtime"
	"yingce/backend/internal/agent/yingceagent"
)

// These aliases keep the app coordinator's request shape stable while the
// process lifecycle and loopback bridge live in internal/agent/runtime.
type cloudAgentPiBridge = agentruntime.Bridge

// cloudAgentPiProcessRequest 与 agentruntime.ProcessRequest 是同一份契约：
// 历史上这里重复声明了一份字段一一对应的结构体（仅 SessionId/UserId/CanvasId/RunId
// 与 Go 惯用的 SessionID/UserID/CanvasID/RunID 命名不同），既制造漂移风险，也让
// 两处都要维护 json tag。改为别名后只有 runtime 一处定义。
type cloudAgentPiProcessRequest = agentruntime.ProcessRequest

// llmConfigFromEnv 读取直连 OpenAI 兼容端点的最小配置。三项全非空才注入；
// 任一缺失返回 nil，runtime 侧 llm 缺失时 dsh / 骨架按既有语义走。
// 只在拉起 runtime 前的内存里存在，不落盘、不写日志。
//
// 这不是生产路径：桥齐备（bridgeURL + bridgeToken + model.id）时 runtime 走桥回调环
// （/model + /tool），模型流量落在 run 上指定的受管渠道，计费与工具治理都在服务端。
// 本函数只服务「无桥的独立运行形态」（e2e / 本地直跑），那种形态本来就没有计费切面。
func llmConfigFromEnv() *agentruntime.LLMConfig {
	baseURL := strings.TrimSpace(os.Getenv("YINGCE_LLM_BASE_URL"))
	apiKey := strings.TrimSpace(os.Getenv("YINGCE_LLM_API_KEY"))
	model := strings.TrimSpace(os.Getenv("YINGCE_LLM_MODEL"))
	if baseURL == "" || apiKey == "" || model == "" {
		return nil
	}
	return &agentruntime.LLMConfig{BaseURL: baseURL, APIKey: apiKey, Model: model}
}

func runCloudAgentPi(ctx context.Context, request cloudAgentPiProcessRequest, bridge cloudAgentPiBridge) error {
	// request 已是 agentruntime.ProcessRequest（别名），无需逐字段搬运。
	runtimeRequest := request
	runtimeRequest.LLM = llmConfigFromEnv()
	if endpoint := strings.TrimSpace(os.Getenv("YINGCE_AGENT_URL")); endpoint != "" {
		return yingceagent.Run(ctx, endpoint, os.Getenv("YINGCE_AGENT_TOKEN"), os.Getenv("YINGCE_AGENT_BRIDGE_HOST"), runtimeRequest, agentruntime.Bridge(bridge))
	}
	return agentruntime.Run(ctx, runtimeRequest, agentruntime.Bridge(bridge))
}
