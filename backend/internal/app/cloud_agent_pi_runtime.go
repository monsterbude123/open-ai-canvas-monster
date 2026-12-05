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

func runCloudAgentPi(ctx context.Context, request cloudAgentPiProcessRequest, bridge cloudAgentPiBridge) error {
	// request 已是 agentruntime.ProcessRequest（别名），无需逐字段搬运。
	runtimeRequest := request
	if endpoint := strings.TrimSpace(os.Getenv("YINGCE_AGENT_URL")); endpoint != "" {
		return yingceagent.Run(ctx, endpoint, os.Getenv("YINGCE_AGENT_TOKEN"), os.Getenv("YINGCE_AGENT_BRIDGE_HOST"), runtimeRequest, agentruntime.Bridge(bridge))
	}
	return agentruntime.Run(ctx, runtimeRequest, agentruntime.Bridge(bridge))
}
