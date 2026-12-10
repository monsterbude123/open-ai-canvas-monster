---
phase: "02"
plan: "02-05"
status: halted
commits: 1
duration: "90m"
requirements-completed: []
batch: "02-05"
batch-check-rounds: 2
---

> **状态说明（主上下文改写）**：施工方自报 `complete` + `requirements-completed: [REQ-14]`，
> 主上下文核对后改为 **`halted`** —— 本票的**机制**全部落地（第二个 runtime key、真实入口、
> 运行期事实注入、镜像补齐、前端映射），但本阶段验收判据「同一任务分别指定两种执行体各
> 自成功」**未达成**：S13 判据末行逐字是 `S13_FAIL runtime 切换（dsh）未稳定跑通：pass=0/3`。
> REQ-14 要求「运行时切换有可执行判据（各自成功）」，端到端未成功就不能记完成 —— 记
> `complete` 是假完成信号。阻塞点与后续票见文末「阻塞点」一节。

## One-liner

S3 第二执行体进生产路径：Go 侧 runtime 注册表登记第二个 key `dsh`（指向**新入口** `runtime-dsh.mjs`，adapter 优先分发，不是同一个入口改名），DSH 运行期事实（系统渠道 ID / 模型 SKU / 后端 origin / MCP 桥坐标 / 用户与运行 ID）只经请求 JSON 的非敏感字段传递、**API Key 只经进程环境注入**（请求结构体里既无明文也无哈希）；Node 侧 dsh adapter 把八项事实逐字透传进 DSH 子进程、缺任一项响亮失败并点名缺哪一项；前端执行 Agent 选项只留管理台一个来源，DSH 映射到真 runtime `dsh`（不再是「dramagon + agent」的死标签），前端自带的死接口（`EXECUTION_AGENT_OPTIONS` / `executionAgentRunConfig`）删除。

## Accomplishments

- **Go 侧第二个 runtime key**（`backend/internal/agent/runtime/runtime.go`）：`runtimeRegistry` 登记 `"dsh" → {entry: "runtime-dsh.mjs", resolve: DramagonDshDir, adapter: "dsh"}`。key 必须写字面量——S13 判据脚本用正则从注册表块取 key，标识符形式取不到（已实测脚本解析出 `["dramagon","dsh"]`）。`runtimeKind` 新增 `adapter` 字段：该形态自带默认 adapter（请求点名 adapter 时以请求为准）；`DramagonDir` 旁边新增 `DramagonDshDir`（以 `runtime-dsh.mjs` 为准探测目录，注册上去的入口必须真实存在）。
- **运行期事实与密钥分离**：`ProcessRequest.DSH *DSHRuntimeFacts` 只放非敏感事实（`backendOrigin` / `systemChannelId` / `systemModelId` / `mcpBridgeCmd` / `mcpBridgeArgs` / `userId` / `runId`）；`RunSecrets{APIKey}` 走**独立的函数参数**（`RunWithSecrets`），`Run` 保留为无密钥形态（`backend/internal/agent/dramagon/task_config.go:67` 的注册表探测调用点零改动）。请求 JSON 里既不出现明文也不出现哈希——`TestAgentRuntimeInjectsDshEnvWithoutHostEnv` 断言 JSON 里没有 `apikey` 字样。
- **进程环境白名单扩展**（`runtimeEnv`）：非 DSH 形态的环境与今天**逐字不变**（仍是 PATH / NODE_ENV / YINGCE_AGENT_RUN_DIR / HOME / TMPDIR）；DSH 形态额外注入八项运行期事实、声明通道坐标（`YINGCE_MCP_DECLARE_CMD/ARGS`）、`YINGCE_MCP_SERVER_PATH`（容器里 profile 的仓库相对路径解析不到）、`DSH_HOME`（DSH CLI 自己的配置目录，profile 就在 `$DSH_HOME/profiles/yingce` 下）与桥进程需要的 `CANVAS_BACKEND_DATA_DIR` / `CANVAS_AUTO_MIGRATE`（MCP 执行桥是 Go 进程，必须打开同一个数据目录）。宿主环境的其它变量一律不进子进程（测试里植入 `DATABASE_URL` / `CANVAS_ADMIN_TOKEN` 断言不泄漏）。
- **app 层装配**（`cloud_agent_pi_request.go` / `cloud_agent_pi_runtime.go`）：`buildDshRuntimeFacts` 只在选 DSH 执行体时装配事实，缺任一项**响亮失败并点名缺哪一项**（`YINGCE_BACKEND_ORIGIN` / `YINGCE_SYSTEM_CHANNEL_ID` / `YINGCE_SYSTEM_MODEL_ID` / `YINGCE_MCP_BRIDGE_CMD` / `YINGCE_MCP_USER_ID` / `YINGCE_MCP_RUN_ID`），不静默用默认值；`cloudAgentBackendOrigin` 取 `YINGCE_BACKEND_ORIGIN`，缺省按本进程监听地址推回环 origin；`cloudAgentMCPBridgeCommand` 取「与自身可执行文件同目录」的 `mcp-stdio`；`runCloudAgentPi` 把密钥经 `RunSecrets` 交给 runtime（不进请求 JSON）。
- **Node 侧第二种执行形态**：新入口 `backend/internal/agent/dramagon/runtime-dsh.mjs`（adapter 优先的宿主）；`runtime.mjs` 的 `createRuntimeHost` 新增 `preferAdapter` 选项——**既有入口不设它，桥优先的既定设计一个字不改**（01-11 的理由：桥在时直连会绕过计费切面与工具治理）；分发逻辑抽成 `runAdapter(request, name)` 一份，两个入口共用。
- **DSH 子进程环境逐字对齐 profile**（`adapters/dsh.mjs`）：`RUNTIME_FACT_ENV` 八项与 `deploy/dsh/profile-yingce/cordis.patch.yml:17-28` 逐字一致；`missingRuntimeFacts` 列出缺哪几项（`YINGCE_MCP_BRIDGE_ARGS` 允许为空——没有参数就是没有参数），`dshChildEnv` 用基础白名单 + 八项事实组子进程环境，宿主其它变量（含凭据形状）不进子进程。profile 里**没有**写死任何渠道 ID / origin / SKU。
- **镜像补齐**（`backend/Dockerfile`）：`cmd/mcp-stdio` 一起编译并 COPY 到 `/usr/local/bin/`（DSH 形态的工具通道要它），`runtime-dsh.mjs` 加进逐文件 COPY 清单（注册上去的第二执行体在部署镜像里必须真的有那个入口文件）。
- **前端标签诚实化**：`web/src/lib/agent-runtime.ts` 的 `agentRuntimeRunConfig` 按「是否已接入生产路径」分流——已接入（`integration = "ready"`）的执行体映射到**自己的 runtime key**（DSH → `{runtime: "dsh"}`），未接入候选（codex / claude-code）保持「内置宿主 + adapter」形态；`web/src/services/api/agent.ts` 删掉死接口 `ExecutionAgent` / `EXECUTION_AGENT_OPTIONS` / `executionAgentRunConfig`（前端自带白名单正是死标签的第二套来源，现在选项只来自管理台清单）。
- **既有契约按 E1 口径更新**（`backend/internal/agent/runtime/registry_test.go`，票面清单外）：原断言「CLI 型执行体不得作为独立 runtime 登记进注册表」与本票核心要求直接冲突，改成能区分两者的形式——**未接入的候选仍不得登记**（codex / claude-code 的旧契约路径仍绿），已接入的执行体必须可解析。
- **S13 判据**：脚本的注册表解析从 1 个 key 变成 2 个 key（`S13_RUNTIME_SWITCH_BLOCKED` 的前置已满足），判据脚本**未改一行**；实测真跑见下。

## Task Commits

- 3904de50 feat(02-05): 第二执行体进生产路径 - 注册表第二个 key + DSH 运行期事实注入（15 文件，+795/-99）

## Files

- modified: `backend/internal/agent/runtime/runtime.go`（第二个 key + `DSHRuntimeFacts` / `RunSecrets` / `runtimeEnv` / `DramagonDshDir`）
- modified: `backend/internal/agent/runtime/runtime_test.go`（两条具名用例：`TestAgentRuntimeRegistryHasSecondKey`、`TestAgentRuntimeInjectsDshEnvWithoutHostEnv`）
- modified: `backend/internal/agent/runtime/registry_test.go`（**票面清单外**：既有契约与本票核心要求冲突，按 E1 口径改成「未接入候选不得登记」）
- modified: `backend/internal/app/cloud_agent_pi_request.go`（DSH 运行期事实装配 + origin / 桥坐标解析）
- modified: `backend/internal/app/cloud_agent_pi_runtime.go`（密钥经 `RunSecrets` 交给 runtime）
- modified: `backend/internal/agent/dramagon/runtime.mjs`（`preferAdapter` 分发选项 + `runAdapter` 抽取；既有入口优先级不变）
- added: `backend/internal/agent/dramagon/runtime-dsh.mjs`（DSH 执行体入口：adapter 优先）
- modified: `backend/internal/agent/dramagon/adapters/dsh.mjs`（八项事实校验 + 子进程环境白名单）
- modified: `backend/internal/agent/dramagon/adapters/dsh.test.mjs`（既有用例补齐事实环境 + 三条新用例 + DSH 入口分发用例）
- modified: `backend/Dockerfile`（编 `cmd/mcp-stdio` + COPY `runtime-dsh.mjs`）
- modified: `web/src/lib/agent-runtime.ts`（**票面清单外，票面明示**：执行 Agent → runConfig 映射改到真 runtime）
- modified: `web/src/services/api/agent.ts`（删死接口）
- modified: `web/test/agent-run-config.test.ts`（改写：测新映射 + 保留「自动态不发 runConfig」等既有断言）
- modified: `web/test/agent-runtime-console.test.ts`（**票面清单外，票面明示**：映射断言同步）
- modified: `docs/content/docs/backend/agent-runtime.mdx`（**票面清单外**：新增「两种执行形态」一节——DSH 执行形态的运行期事实契约与运维配套条件；AGENTS.md §9 要求部署 / 安全边界变化同步专题文档。本仓库的 `docs/` 没有可跑的构建（无 package.json），只改了内容）
- 未改: `web/src/components/canvas/canvas-cloud-agent-panel.tsx`（面板的选项来源、展示名与映射本来就走管理台清单 + `agentRuntimeRunConfig`，改映射即生效，无需改面板）、`backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts`（两个入库生成物保持 full，`git diff` 为空）

## Verification

| 验收项 | 退出码 | 末行 / 实测 |
| --- | --- | --- |
| T1 票面 verify（容器内跑 Go：`go -C backend test -count=1 -v -run "TestAgentRuntime" ./internal/agent/runtime/` + 两条具名 `--- PASS:` 断言 + `^ok ` + 无 `no tests to run`） | **0** | `ok  yingce/backend/internal/agent/runtime 0.369s`；两条具名用例都有 `--- PASS:` 行 |
| T2 票面 verify：`node --test --test-reporter=tap backend/internal/agent/dramagon/adapters/dsh.test.mjs`（宿主 Node 22.14） | **0** | `# tests 30` / `# pass 29` / `# fail 0` / `# skipped 1`（跳过的是「真实 DSH 采样」用例，需 `YINGCE_DSH_SAMPLE`） |
| T3 票面 verify（原文照跑：`bun test web/test/agent-run-config.test.ts` + 用例名断言 + `bun --cwd web run typecheck` + `tsc --noEmit` 断言） | **0** | `5 pass` / `0 fail`；用例名「两个执行体选项映射到不同 runtime」出现在输出里 |
| 批级 verify 的 Node 段（同 T2） | **0** | `# fail 0` |
| 批级 verify 的 Go 段（容器内，`grep -q "^ok "`） | **0** | `ok  yingce/backend/internal/agent/runtime 0.369s` |
| 批级 verify 的 `bun scripts/verify-before-push.mjs` 段 | — | **按票面第七条明令不在宿主跑**（宿主 CRLF 检出 → 格式类检查满屏假失败），由主上下文在容器内 LF 检出统一跑 |
| `cd web && bun run typecheck`（真实执行，`bun --cwd web run typecheck` 只打印 usage 不真跑） | **0** | `$ tsc --noEmit`（无其它输出） |
| `cd web && bun run lint` | **0** | `$ eslint src test`（无其它输出） |
| S13 判据脚本的注册表解析（脚本逻辑逐字复刻） | 0 | `keys = ["dramagon","dsh"]`（改前只有 `["dramagon"]`） |
| **S13 判据真跑**（`TEAM_E2E=1 node scripts/verify-team-mailbox-e2e.mjs`，判据脚本一行未改） | **1** | 协作三连跑 **3/3 全过**；runtime 切换三连跑 **0/3**；末行逐字：`S13_FAIL runtime 切换（dsh）未稳定跑通：pass=0/3`——**未达成**（`S13_RUNTIME_SWITCH_OK` / `S13_OK` 都没出现），阻塞点见下「阻塞点」与 Known Stubs |
| **全量前端 `bun test`（宿主工作树）** | 1 | `13 fail`（失败集合见下）——**全部是 CRLF 检出噪音**，逐条单跑复现，且都不在本票改动的文件里 |
| **全量后端 `go test ./...`（容器内，gcc 可用）** | 1 | 3 条失败：`TestResolveAudioOrderFromPersistedOutput` / `TestAudioSettlementFromStagedDelivery` / `TestMeasureCompleteAudioOrigin`（`internal/app`）——**与本票无关的既存音频计费失败**（票面已知 3 条），其余包全绿 |
| `node --test --test-reporter=tap backend/internal/agent/dramagon/*.test.mjs`（dramagon 全量 Node 用例） | 0 | `# tests 73` / `# pass 73` / `# fail 0` |

### 全量前端 `bun test` 的 13 条失败（宿主 CRLF 工作树）

`agent-panel-layout`(1)、`canvas-keyboard`(1)、`canvas-media-performance`(2)、`canvas-resource-mention-editor`(1)、`canvas-sync-progress`(5)、`canvas-workspace-sidebar`(1)、`director-template-mode-wiring`(1)、`drama-create-platform-preset`(1) = 13 条，分布在 8 个文件。

**归因**：这 13 条**逐条单跑复现**（`bun test <8 个文件>` → 同样 `13 fail`），且断言内容是源码文本匹配——例如 `canvas-keyboard` 断言 `"event.preventDefault();\n                copySelectedNodes();"`，而工作树里的文件是 `\r\n`（`Received` 里全是 `\r\n`）。本票改动的四个 web 文件不在其中任何一个文件里。

### S13 判据实测（三次真跑，判据脚本一行未改）

环境：容器 `yingce-dev` 内已启动后端（`/home/vscode/.cache/yingce-server`，本票新代码）、受管渠道 `CHANNEL_000001`（3 个模型）、`dsh 0.2.2-rc.5` 在 `/home/vscode/dsh-install/node_modules/.bin/dsh`（已放进后端进程的 PATH）、影策 profile 在 `/home/vscode/.dsh/profiles/yingce`。

| 跑次 | 协作三连跑 | runtime 切换三连跑 | 切换失败原因（后端日志逐字） |
| --- | --- | --- | --- |
| ① 未配 API Key | 3/3 全过（`status=completed`，看板有 manager 派发与 worker 回报） | 0/3 | `DSH 运行期事实缺失：YINGCE_API_KEY（本次 run 必须注入这些环境变量）`——**「缺任一项响亮失败并说明缺哪一项」的实测形态** |
| ② 补上系统渠道 API Key | 3/3 全过 | 0/3 | DSH CLI 真的拉起来了（`dsh --profile yingce --json`），但 MCP server 的相对路径解析不到（`MODULE_NOT_FOUND`）+ 助手回复没进 Go 时间线 → `no assistant response, refusing to mark as completed` |
| ③ 修掉 MCP server 路径（`YINGCE_MCP_SERVER_PATH` 进子进程环境） | 3/3 全过 | 0/3 | DSH 的模型流量**真的走了影策系统渠道代理**（后端日志 6 次 `POST /api/ai/system/CHANNEL_000001/chat/completions`，全部 `status=200`，MCP server 的路径错也消失了），但助手回复仍没进 Go 时间线 → `no assistant response, refusing to mark as completed` |

**第三跑的判据脚本末行（逐字）**：

```
S13_FAIL runtime 切换（dsh）未稳定跑通：pass=0/3
```

**关键事实**（三次都成立）：切换的 run 确实以 `runtime=dsh` 创建并执行——后端解析到了注册表里的第二个 key（没有「unknown Agent runtime」），Go 侧装配出了运行期事实，Node 侧走了新入口 `runtime-dsh.mjs` 的 adapter 优先分支，DSH CLI 被真的拉起。判据脚本的注册表解析从 1 个 key 变成 2 个 key（`S13_RUNTIME_SWITCH_BLOCKED` 的前置已满足），**但 `S13_RUNTIME_SWITCH_OK` / `S13_OK` 未达成**。

### 阻塞点（未达成的那一条，已定位到具体位置）

**DSH 执行形态的助手回复没有回灌到 Go 侧时间线**——这一条挡住了 runtime 切换子判据：

- DSH 形态的模型流量走影策系统渠道代理（不经 Go 桥的模型步），所以助手文本的来源是 DSH CLI；adapter 把它投影成契约事件（`message_start` / `message_delta` / `message_end`）后**只写 stdout**（`backend/internal/agent/dramagon/runtime.mjs` 的 `emitProjected`），而 Go 侧的助手消息只认**桥回调面**（`backend/internal/app/cloud_agent_pi_bridge.go:589-596` 的 `message_start` / `message_delta` / `message_end` 三个 case）。
- 结果：DSH 形态的 run 事件里只有 `verdict` / `recovery_plan` / `run_failed`，没有任何助手事件；Go 侧收尾判定按「没有助手回复」拒绝收尾（`no assistant response, refusing to mark as completed`），本轮判失败。
- 修它要定两件图纸没定的事：① adapter 形态的事件怎么投桥回调面（宿主层不能读厂商 payload 的字段，那会越过 adapters 层的边界；要么 adapter 额外发出契约形状的事件、要么宿主只认契约形状的字段）；② adapter 形态的 `messageId` 身份方案（前端气泡按它定稿，DSH 原生事件里没有 message id）。这两条是设计决策，本票 PLAN 的 T1/T2/T3 都没定，**不自行发明**——建议开一张「adapter 形态的助手文本回灌面」的票。
- 本票范围内能证明的都证明了：切换真的发生（run 以 `runtime=dsh` 创建并执行）、事实真的注入、缺项真的响亮失败、**DSH 的模型流量真的走了影策系统渠道代理（6 次 `POST /api/ai/system/CHANNEL_000001/chat/completions` 全 200）**、工具走 MCP 声明通道、DSH 不直连上游。

## Deviations from Plan

- **[R2 - 关键功能缺失] `backend/internal/agent/runtime/registry_test.go` 改了（票面清单外）**：既有契约断言「CLI 型执行体是适配器，不应作为独立 runtime 登记进注册表」与本票核心要求（DSH 作为第二个 runtime key）**直接冲突**——不改它就是一条永久红的既有契约。按 E1 纪律改成能区分两者的形式：**未接入的候选仍不得登记**（codex / claude-code 的旧路径仍绿），已接入的执行体必须可解析；没有删断言、没有放宽判定。
- **[R4 - 票面明示的前端两处]** `web/src/lib/agent-runtime.ts` 与 `web/test/agent-runtime-console.test.ts` 在票面清单外（票面第三节已明示必须改）；`web/src/components/canvas/canvas-cloud-agent-panel.tsx` 在清单内但**无需改**（面板本来就走管理台清单 + `agentRuntimeRunConfig`）。
- **[R2 - 密钥来源] API Key 取自部署级环境变量 `YINGCE_API_KEY`（不是按 run 签发的用户密钥）**：本票的文件清单不含签发路由（02-06 的范围：API Key 只有签发函数、没有管理路由），服务端只落哈希、拿不到明文。**后果**：DSH 的模型流量以该 Key 所属账号计费，不是 run 的发起人；02-06 落地后注入点可换成按 run 签发。密钥仍只走进程环境（不进请求 JSON / 不落盘 / 不写日志 / 不进 URL）。
- **[R4 - 注入契约外的两项]** ①`DSH_HOME`（DSH CLI 自己的配置目录，profile 就在其下；不在 profile 声明的八项里，但缺了 DSH 找不到影策 profile）；②`CANVAS_BACKEND_DATA_DIR` / `CANVAS_AUTO_MIGRATE`（MCP 执行桥是 Go 进程，必须打开与后端同一个数据目录，否则工具闸落到空库）。两者都是非敏感路径/开关，且只在 DSH 形态注入。
- **[R4 - 实现替换] `runtime-dsh.mjs` 未点名 adapter 时仍走桥环**（照 PLAN T2 原文「未点名 adapter 时行为与今天逐字不变」）；「DSH 形态默认跑 DSH」这件事由 Go 侧的 `runtimeKind.adapter`（注册表 key 同时是 Node 侧 adapter key）补默认 adapter 实现，而不是在 Node 入口里改缺省。
- **[R4 - 环境事实] S13 需要一把系统渠道 API Key，而当前构建签不出**：判据脚本未改一行；为了让 DSH 形态真跑一次，用一次性探针（`backend/cmd/tmp-s13-key/main.go`，**已删除**，路径见本 SUMMARY 的 Self-Check）在开发库里签发了一把 Key 并打开了 `CHANNEL_000001` 的 API Key 鉴权通道（该通道**默认关闭**，这是一次显式的开发环境配置变更，已在本 SUMMARY 登记），并把明文放进后端进程环境。生产部署要同样配 `YINGCE_API_KEY` 与该渠道的鉴权通道。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）

- DSH 形态的**助手回复还没回灌到 Go 侧时间线**：adapter 投影出的契约事件只写 stdout，Go 侧的助手消息只认桥回调面 → DSH 形态的 run 被判「没有助手回复」而失败（这是 S13 runtime 切换子判据未达成的直接原因，见上「阻塞点」）。修它要定两件图纸没定的事（事件怎么投桥回调面、adapter 形态的 messageId 身份方案），本票不自行发明。
- DSH 形态的模型流量鉴权用**部署级** API Key（`YINGCE_API_KEY`），不是按 run 签发的用户密钥：计费落在该 Key 所属账号上（见 Deviations）。
- 独立 agent 容器形态（`YINGCE_AGENT_URL`）下的 DSH 执行体**未接线**：agent 镜像（`yingce-agent/Dockerfile`）仍带退役的 pi 入口 `agent-runtime.mjs`，本票未动该镜像；密钥在那种形态下由 agent 容器环境提供（`runtimeEnv` 有兜底读取）。
- 后端 origin 缺省按本进程监听地址推回环地址（`http://127.0.0.1:<port>`）：跨机部署必须显式配 `YINGCE_BACKEND_ORIGIN`，否则 DSH 的模型流量会打到自己。
- 面板上 DSH 选项的新文案与切换行为**没有人工浏览器验收**（只验到映射层与请求体层）。
- DSH 子进程的工作目录仍是 runtime 目录（工作空间隔离是后续票的机制，本票没动）。

## Threat Flags

- **新增第二个可解析 runtime key**：任何能建 run 的调用方都可以点名 `runtime: "dsh"`，这一轮由 DSH CLI 执行（不再与 dramagon 桥环同一条路径）。治理面没丢——模型流量仍走影策系统渠道代理、工具仍走 MCP 声明通道，两条都在 Go 侧；但**DSH 形态的模型流量靠一把部署级 API Key 认证**，谁拿到这把 Key 就能以该身份跑模型流量（这是 D-19 的边界，也是这把 Key 必须由运维保管的原因）。
- **进程环境新增注入项**（只在 DSH 形态）：八项运行期事实 + 声明通道坐标 + `YINGCE_MCP_SERVER_PATH` + `DSH_HOME` + 桥进程的数据目录变量；宿主其它环境变量仍整体不进子进程（有断言钉住）。
- 前后端行为在 full 档位下**逐字不变**：「自动」态仍发不带 `runConfig` 的请求体（既有断言未回归），非 DSH 执行体的请求 JSON 与子进程环境与今天逐字相同（`request.DSH` 为 nil 时 `runtimeEnv` 直接返回原五项）。

## Self-Check: PASSED

（14 个改动文件 + 1 个新文件全部在盘：`git status --short` 只有上面 Files 一节列的那些 + `backend/internal/agent/dramagon/runtime-dsh.mjs`（未跟踪，新文件）；两个入库生成物 `git diff` 为空、首行仍是 `// Code generated by cmd/deploy-profile; DO NOT EDIT.` + 第 2 行 `// 部署档位：full`；票面三条 verify（T1 / T2 / T3）在最后一轮改动后各跑一遍，退出码都是 0；按指令未 `git add` / `git commit` / `git stash`，本文件按纪律不 commit；本次会话自建的临时探针 `backend/cmd/tmp-s13-key/main.go` 已删除（先 `ls` 确认归属，再单独 `rm` 文件 + `rmdir` 目录），`git status --short` 里已无该路径。

**开发环境侧的改动（如需还原）**：① 容器 `yingce-dev` 的后端换成了本票新代码（`/home/vscode/.cache/yingce-server`，旧二进制留在 `yingce-server.old-0205*`），启动时多带了 `YINGCE_API_KEY`、`DSH_HOME` 与 dsh 的 PATH；② 开发库里 `system_proxy_api_key_auth` 设置被打开（`CHANNEL_000001` 的 API Key 鉴权通道 = 开，一把给 verifyadmin 的 Key，只落哈希）；③ 管理台里 DSH 执行体的允许模型从 `["glm-5"]` 放宽到 `["glm-5","Qwen3.6-35B"]`（S13 脚本要两个不同模型）。②③ 要还原：把该设置改回 `enabled:false` 并删掉那条 grant、把 DSH 执行体的允许模型改回 `["glm-5"]`。）

上下文占用自报：约 70%（读 PLAN + 研究底稿 R13~R17 + 十余个源文件；三次 S13 真跑 + 两次后端重建的日志都只取摘要与末行，没有把全仓搜索结果灌进上下文）。

## 阻塞点与后续票（主上下文 2026-12-07 核对后补记）

**阻塞点（已定位，不是猜测）**：adapter 形态的契约事件只写 stdout；而 Go 侧 `backend/internal/agent/runtime/runtime.go:361` 的 `ReadOutput` 只认三种 stdout 语义（`settled` / `runtime_error` / `bridge_error` —— **控制语义**，不是事件流），助手消息只认宿主事件入口（`backend/internal/app/cloud_agent_pi_bridge.go` 那条 HTTP 回调面，handler 齐备）。于是 DSH 形态跑完一轮时 Go 侧时间线里没有助手回复，`backend/internal/app/cloud_agent_pi_coordinator.go:539` 的收尾判定按「没有助手回复」拒绝 → `no assistant response, refusing to mark as completed`。

**已证实的部分**（不因未达成而抹掉）：切换真的发生（run 以 `runtime=dsh` 创建执行、后端解析到注册表第二个 key、没有「unknown Agent runtime」）；DSH 模型流量真走影策系统渠道代理（6 次 `POST /api/ai/system/CHANNEL_000001/chat/completions` 全 200）；缺项响亮失败真发生（`DSH 运行期事实缺失：YINGCE_API_KEY（…）`）；判据脚本的注册表解析从 1 个 key 变成 2 个 key（`S13_RUNTIME_SWITCH_BLOCKED` 的前置已满足），**判据脚本一行未改**。

**后续票**：`.planning/02-16-PLAN.md`（S3-b adapter 形态的事件回灌面）。图纸未定的两件事在 D-30 里定了：事件经**宿主事件入口**投递（不扩 `ReadOutput` 的 stdout 语义 —— runtime 层不能反向依赖 app 层，且工具闸与审批闸都在入口那条路上），messageId 由 adapter 自己生成并随事件带（Go 侧不猜不合并）。

**阻塞点已消除**：`.planning/02-16-PLAN.md`（S3-b）按 D-30 落地后，S13 判据（**脚本一行未改**）真跑三连的末行是
`S13_RUNTIME_SWITCH_OK runtime=dsh pass=3/3` + `S13_OK pass=3/3 status=completed board=1 messages=8 parkedWaiters=0 runtimeSwitch=ok`
（协作 3/3、切换 3/3；本票结束时切换是 0/3）。主上下文独立复跑确认，提交 `af1ed035`。
**本票的 `status: halted` 保持不变** —— 它记录的是「这张票收口时端到端未通」这个事实，不因后续票补上就改写成完成；REQ-14 的完成由 02-16 的 SUMMARY 承担（`requirements-completed: [REQ-14]`）。
