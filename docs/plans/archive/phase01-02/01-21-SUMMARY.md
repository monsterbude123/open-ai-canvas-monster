---
phase: "01"
plan: "21"
status: complete
commits: 3
duration: 24m
requirements-completed: []
batch: 01-21
batch-check-rounds: 2
---

## One-liner

新增 `backend/cmd/mcp-stdio`（MCP 桥生产入口，身份只从 `--user-id/--run-id` 或环境变量取），桥行协议加 `declare` 操作且**只在 `--declare` 实例开启**（MCP 客户端拉起的实例不带该开关，不能自声明）；dsh adapter 观察到 `mcp__yingce__*` 的 tool_call 就先向声明桥登记，再由 DSH 的 MCP 客户端去调 `ServeCloudAgentMCPStdio`；profile 显式声明执行桥与身份环境变量。实测 `DSH_E2E_OK … pass=3/3`（①②③ 三轮全成立），`ExecuteCloudAgentMCPTool` 三道闸**零改动**（diff 无一个 hunk 落在该函数体内）。

## Accomplishments

- **T1 生产入口**（`backend/cmd/mcp-stdio/main.go`，141 行）：stdin/stdout 接到 `ServeCloudAgentMCPCallStdio`（MCP server 侧实例，不开声明通道，call 有界等待声明落库）或 `ServeCloudAgentMCPDeclareStdio`（声明侧实例，`--declare`）；身份缺失直接失败、绝不回落默认值；只监听 stdio——不起 HTTP、不注册路由、不启 worker、不播种数据。`go -C backend build ./cmd/mcp-stdio` → `BUILD_OK`。
- **T2 Go 声明路径**（`backend/internal/app/cloud_agent_tools_mcp.go`）：新增 `DeclareCloudAgentMCPToolCall`（白名单前置——不在暴露面内的工具连声明都不接受；同 callID 幂等；`CallIndex` 指向新声明；**不碰 `state.Approval`**；`ErrCreationConflict` 重试 8 次）与 `awaitCloudAgentMCPDeclaration`（只读轮询状态、有界 10s、等不到仍交给既有闸拒绝）；`cloudAgentMCPDispatch` 多一个 `declare` 分支，由实例开关 `allowDeclare` 把守。
- **T2 adapter**（`adapters/dsh.mjs`）：新增 `mcpToolNameOf` / `mcpDeclarationOf` / `createDeclarationChannel`；adapter 每次 run 起一个声明侧桥进程（`YINGCE_MCP_DECLARE_CMD` + `["--declare"]`），在 NDJSON 流里看到影策 MCP 的 tool_call 就立刻登记（不阻塞事件流，声明失败只写诊断）；未配置声明通道时不起第二个进程、不声明。
- **T2 profile**（`deploy/dsh/profile-yingce/cordis.patch.yml`）：mcp-client 显式 `env` 声明 `YINGCE_MCP_BRIDGE_CMD` / `YINGCE_MCP_BRIDGE_ARGS` / `YINGCE_MCP_USER_ID` / `YINGCE_MCP_RUN_ID` / `YINGCE_MCP_DECLARE_WAIT_MS`；桥参数**不含** `--declare`（MCP 客户端不能自声明）。`dsh --profile yingce --dump-config` 合成通过。
- **T2 测试**：`node --test` 26 tests / 25 pass / **0 fail** / 1 skipped（真实采样用例按环境门跳过），新增 4 条声明通道用例含 3 条反例。
- **T3 判据**（`scripts/verify-dsh-e2e.mjs`）：现场构建桥 → 问清单挑工具（本轮 `mcp_list_tools`）→ 每条 DSH 链路建一个锚点 run、用完即 cancel → 原始链路实时读 NDJSON 声明 → 三条判据照旧判定（未改判据口径）。
- **判据实测**：`DSH_E2E_OK profile=yingce dsh=0.2.2-rc.5 channel=CHANNEL_000001 model=glm-5 runs=3 pass=3/3`（exit=0）。三轮逐条：assistant `textEvents=1` + adapter `message_delta`；订单 8 / 8 / 11 条；`mcpCalls=1 mcpReceipts=1`（`mcp__yingce__mcp_list_tools` 经影策 MCP server 执行，`tool_result.status=completed`）。

## Task Commits

- T1+T2(Go): `8fd442a6` feat(01-21): MCP 桥生产入口 - cmd/mcp-stdio 固定身份并按实例开关声明通道
- T2(Node+profile): `ad8bc858` feat(01-21): DSH 工具调用声明路径 - adapter 声明桥与 profile 显式桥参数
- T3: `506a0c9c` test(01-21): H1 判据 - 桥构建与锚点 run 释放及声明通道接线

## Files

- created: `backend/cmd/mcp-stdio/main.go`
- modified: `backend/internal/app/cloud_agent_tools_mcp.go`、`backend/internal/agent/dramagon/adapters/dsh.mjs`、`backend/internal/agent/dramagon/adapters/dsh.test.mjs`（**超出票面 files_modified，见偏差**）、`deploy/dsh/profile-yingce/cordis.patch.yml`、`scripts/verify-dsh-e2e.mjs`

## 批级检查（整批一次）

- **批级检查命令**：`DSH_E2E=1 node scripts/verify-dsh-e2e.mjs`（本容器需补 `DSH_E2E_DSH_BIN` 与 `DSH_E2E_API_KEY_FILE`，见偏差）
- **跑了几轮**：2（第 1 轮 `pass=1/3` FAIL，第 2 轮 `pass=3/3` OK；另跑过 1 次 `DSH_E2E_RUNS=1` 冒烟，不计入）
- **这一轮修了什么**：① 后端并发下订单查询连接级 `fetch failed` → `fetchOrders` 重试 3→5 次、逐次退避；② 第 2/3 轮 403 `quota_exceeded`（每账号最多 5 个进行中 Agent 对话，锚点 run 累积）→ 锚点用完即 `cancel`，并在建新锚点前按锚点提示词逐字匹配释放遗留锚点（读不到提示词就不动，不误取消别人的对话）。

## Deviations from Plan

- **[R2 - missing]** `backend/internal/agent/dramagon/adapters/dsh.test.mjs` 不在票面 `files_modified`，但 T2 的 verify 正是跑这个文件；为给声明通道补反例（未配置声明通道不得起第二个进程/不得声明；桥进程先退出时声明必须失败）加了 4 条用例。**超出 files_modified 一处，披露由编排层裁决**（不涉及产品代码面）。
- **[R4 - 偏差]** 判据脚本必须为每条 DSH 链路建一个**活着的 Go run（锚点）**——票面没写这一步。理由：MCP 执行闸要求「必须指向已声明的待执行调用」，而 DSH adapter 路径本身不产生 Go 侧 run；锚点是不带画布的平台级对话，提示词只要长文本、不要调工具（避免与 DSH 声明的那一次调用抢 `CallIndex`），用完即 cancel。锚点是真实 run（真实模型步 + 真实计费），不是替身。
- **[R1 - bug]** 判据脚本首轮 ② 失败：并发下后端连接级 `fetch failed` → `fetchOrders` 重试 3→5 次、逐次退避（`scripts/verify-dsh-e2e.mjs`）。
- **[R1 - bug]** 判据脚本第 2/3 轮建锚点 403 `quota_exceeded` → 锚点释放（`cancelRun` + `releaseAnchors`）。
- **环境/命令偏差（不入库）**：容器内 `dsh` 不在 PATH、系统渠道 API Key 是容器本地文件，判据需 `DSH_E2E_DSH_BIN=/home/vscode/dsh-install/node_modules/.bin/dsh DSH_E2E_API_KEY_FILE=/tmp/dsh-e2e-setup/apikey.txt`；脚本本身不含任何机器路径或密钥（按 AGENTS.md「本地定制经验不落仓库」）。
- **T2 verify 口径**：票面 `node --test … | grep -q "^# fail 0"` 在容器 Node v24.22（默认 spec reporter，输出 `ℹ fail 0`）下不成立；`node --test --test-reporter=tap …` 实测 `# tests 26 / # pass 25 / # fail 0`、exit 0。
- **`pending-test.mdx`**：T3 要求登记的两条缺口（DSH 订单多数 `uncertain`、系统渠道 API Key 无 HTTP 管理路由）已由 01-20（commit `33c1ad16`）写进 HEAD，本票未重复改该文件；T3 的 `grep -q "uncertain"` 守卫仍成立。

## Known Stubs

None — 本次落地无占位实现。判据里的锚点 run 是脚本建的真实平台级对话（真实模型步、真实计费订单），不是假数据或替身；`mcp_list_tools` 是暴露面里的真实工具。

## Deferred Issues

- **DSH 驱动的系统渠道订单仍大量落 `uncertain`**（`系统渠道响应读取失败，费用状态待核对`）：本票三轮订单 8 / 8 / 11 条里多数为 `uncertain`（第 3 轮含 5 条 `settled`）。判据 ② 只要求订单产生，结算质量已在 pending-test 登记（01-20），本票未修。
- **Go 侧声明/等待逻辑没有独立 Go 单测**：新增测试文件会超出 `files_modified`，因此该逻辑目前只由 E2E（真实链路）与 Node 侧用例覆盖；若编排层认可，可另开一票补 `internal/app` 声明路径单测（含「未声明 → 闸拒绝」反例）。

## Threat Flags

- 新增 stdio 入口 `backend/cmd/mcp-stdio`：无 HTTP、无路由、无 worker、不播种；身份只从启动参数/环境变量取，请求体里没有身份字段，缺身份直接失败。声明操作 `{"op":"declare"}` 只在 `--declare` 实例开启，MCP server 侧实例（profile 的 `YINGCE_MCP_BRIDGE_ARGS` 不含该开关）无法自声明。
- 判据脚本会在验证数据目录创建/取消锚点 run；桥进程以 `CANVAS_AUTO_MIGRATE=false` 打开同一数据目录（只读 schema 校验 + 声明/执行写入），与后端并发访问同一 SQLite。

## Issues Encountered

- 桥构建产物两次误落 `backend/mcp-stdio.exe`，已精确删除（脚本构建目标在 `.local/cache/dsh-e2e/mcp-stdio`，gitignored）。
- Windows 工作树 `core.autocrlf=true` → `gofmt -l` 对**所有** Go 文件报 CRLF（既存条件，非本票引入）；把 CRLF 归一后 `gofmt -l` 对本票两个 Go 文件零输出，容器内 `go build` 通过。

## Next Phase Readiness

- 判据裸跑（`DSH_E2E=1 node scripts/verify-dsh-e2e.mjs`）要成立，需要环境侧把 `dsh` 放进 PATH 并提供系统渠道 API Key——这两项不能写进仓库脚本。
- 锚点 run 靠「长文本模型步」保活：若上游模型显著变快，判据可能变脆；后续可给锚点一个显式保活机制（而非依赖输出长度）。
- 上下文占用自报：约 320k tokens。

## Self-Check: PASSED

- key files 在盘：`backend/cmd/mcp-stdio/main.go`、`backend/internal/app/cloud_agent_tools_mcp.go`、`backend/internal/agent/dramagon/adapters/dsh.mjs`、`backend/internal/agent/dramagon/adapters/dsh.test.mjs`、`deploy/dsh/profile-yingce/cordis.patch.yml`、`scripts/verify-dsh-e2e.mjs`。
- 三个提交 `8fd442a6` / `ad8bc858` / `506a0c9c` 均为当前分支 `feat/phase-01-modular-agent-runtime` 的祖先（`git merge-base --is-ancestor` 实测），`git show --diff-filter=D --name-only HEAD~2..HEAD` 零删除，工作区无本票遗留未跟踪产物。
- 安全闸证据：`git diff -U0 -- backend/internal/app/cloud_agent_tools_mcp.go` 的 hunk 头为 `@@ -7,0 +8 @@`（import）、`@@ -11,0 +13 @@`（import）、`@@ -221,0 +224,3 @@`（`ExecuteCloudAgentMCPTool` 结束行**之后**的注释）、`@@ -225,0 +231 @@`（请求结构体 +`callId`）、`@@ -240,0 +247,18 @@` 与之后（serve/dispatch 包装与新增声明/等待函数）——`ExecuteCloudAgentMCPTool` 函数体（白名单 / 已声明调用 / 审批拦截三道闸）零 hunk。
