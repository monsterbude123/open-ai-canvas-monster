---
phase: "02"
plan: "02-16"
status: complete
commits: 1
duration: "40m"
requirements-completed: [REQ-14]
batch: "02-16"
batch-check-rounds: 2
---

## One-liner

S3-b：adapter 形态的契约事件经**宿主事件入口**（桥回调面那条 HTTP 通路）投递到 Go 侧——DSH 入口复用桥环那条投递通路（URL、鉴权头、载荷形状逐字对齐，既有 `runtime.mjs` 的桥环逻辑一个字未改），messageId 由 adapter 自己生成（`dsh-<runId>-<轮次>`，同一轮的多条 assistant 消息归同一个 id），投影差异在 Node 侧消化（Go 侧 handler 零改动）；S13 判据真跑三连全过：协作 3/3、`S13_RUNTIME_SWITCH_OK runtime=dsh pass=3/3`、末行 `S13_OK pass=3/3 status=completed board=1 messages=8 parkedWaiters=0 runtimeSwitch=ok`（退出码 0，判据脚本一行未改）。

## Accomplishments

- **宿主事件入口的投递面**（`backend/internal/agent/dramagon/runtime-dsh.mjs`）：`entryAdapter` 把 dsh adapter 包一层——契约事件照旧写 stdout（协议层诊断面），同时收集起来；**适配器跑完后按顺序投到宿主事件入口**（`postBridgeEvent`，与桥环同一条通路：同一个 URL、同一个 bearer、同一种平铺载荷 `{type, ...fields}`）。跑完才投有两个理由：① adapter 的事件回调是同步的、入口投递是异步的（要等 Go 侧应答），跑完统一按序投递既保序（Go 侧时间线顺序不变），又保证投递发生在 settled 之后、进程退出之前——回灌面断了必须在本轮内响亮失败，不能让本轮以「模型没说话」收场；② 投递失败沿用既有语义：入口投递失败是 `BridgeFailure` → 发 `bridge_error` 并置退出码 1（照桥环形态的同一判据），其余异常按 `runtime_error` 收场。
- **messageId 由 adapter 自己生成**（`backend/internal/agent/dramagon/adapters/dsh.mjs` 的 `dshMessageId`）：形如 `dsh-<runId>-<轮次>`，Go 侧不生成、不猜测、不合并；形状与桥环一致（一个 id 对应一条助手消息，前端气泡按它定稿）。
- **投影差异在 Node 侧消化**（同文件的 `dshEntryEvents`）：把 adapter 投影出的契约事件翻译成宿主入口要的平铺形状——`message_start {role, messageId}`、`message_delta {delta, messageId}`、`message_end {role, messageId, message: {role, content: [{type, text}]}}`、`error {error}`、`approval_wait {reason?, approvalId?, toolName?, callId?}`。载荷里**只带宿主 handler 读的字段**，不多带（也不带凭据）。两处判断写进注释：① `thinking` 不是模型正文（桥环形态也不把它当模型正文发——它只进助手消息的 thinking 分片），所以只收 `text` 事件；② 协议层语义（`settled` / `runtime_error` / `bridge_error`）**不投**入口——那是 `ReadOutput` 的控制语义，不是事件流。
- **`runtime.mjs` 只加两个 export**（`bridgeOf` / `postBridgeEvent`）：DSH 入口复用既有实现，桥环的分发优先级与投递逻辑一个字未改。
- **工具与审批同路**（D-30 理由二的落点）：DSH 形态的**工具执行**本来就过 Go 侧工具闸——DSH CLI → 影策 MCP server → Go 执行桥（`cmd/mcp-stdio`）→ Go 侧 MCP 调用面 → 工具闸与审批闸都在那条路上（01-21 已接线）；runtime 事件面上 DSH 只投影出 `error`（工具失败）与 `approval_wait`，两者都经宿主事件入口投递，Go 侧 handler 零改动。
- **三条新断言**（`adapters/dsh.test.mjs`）：① `dshEntryEvents` 的翻译形状与 messageId（含反例：没有轮次不产出事件——空 messageId 会让前端开一个空气泡）；② DSH 入口把事件投到宿主入口（URL、bearer、载荷逐字对齐）；③ 投递失败响亮失败（不被吞掉）。用例数 30 → **33**（`# pass 32` / `# fail 0` / `# skipped 1`，跳过的是需真实 DSH 采样的用例）。

## Task Commits

- af1ed035 feat(02-16): adapter 形态的事件回灌面 - DSH 执行体的助手文本与治理回到宿主入口（6 文件，+316/-65）

## Files

- modified: `backend/internal/agent/dramagon/runtime-dsh.mjs`（宿主事件入口的投递面：收集 → 翻译 → 按序投递；投递失败响亮失败；adapter / postEvent / registry 可注入）
- modified: `backend/internal/agent/dramagon/adapters/dsh.mjs`（`dshMessageId` + `dshEntryEvents`：messageId 身份与宿主入口形状的投影）
- modified: `backend/internal/agent/dramagon/adapters/dsh.test.mjs`（三条新用例：用例 30 → 33）
- modified: `backend/internal/agent/dramagon/runtime.mjs`（**只加两个 export**：`bridgeOf` / `postBridgeEvent`，供 DSH 入口复用；桥环的分发优先级与投递逻辑一字未改）
- modified: `backend/internal/agent/runtime/runtime.go`（**票面清单外**：把 `runtimeEnv` / `dshHomeEnv` 挪到新文件，605 → 548 行，见 Deviations 的行数上限回归）
- added: `backend/internal/agent/runtime/runtime_env.go`（子进程环境白名单；**纯文件拆分，零行为变化**）
- 未改: `backend/internal/app/cloud_agent_pi_bridge.go`（Go 侧 handler 零改动——投影差异在 Node 侧消化，D-30 的要求）、`backend/internal/app/**`、`web/**`（本票只动 Node 侧）、两个入库生成物（保持 full，`git diff` 为空）

## Verification

| 验收项 | 退出码 | 末行 / 实测 |
| --- | --- | --- |
| **票面 batch_verify（原文照跑，容器内）**：`node --test --test-reporter=tap …/dsh.test.mjs > /tmp/vt-02-16-batch-node.out && grep -q "^# fail 0" … && grep -qE "^# pass [1-9]" … && TEAM_E2E=1 node scripts/verify-team-mailbox-e2e.mjs > /tmp/vt-02-16-batch-s13.out && grep -qE "^S13_OK" …` | **0** | `# fail 0` / `# pass 32`；S13 末行 `S13_OK pass=3/3 status=completed board=1 messages=8 parkedWaiters=0 runtimeSwitch=ok` |
| T1 票面 verify：`node --test --test-reporter=tap backend/internal/agent/dramagon/adapters/dsh.test.mjs` | **0** | `# tests 33` / `# pass 32` / `# fail 0` / `# skipped 1` |
| T2 票面 verify：`TEAM_E2E=1 node scripts/verify-team-mailbox-e2e.mjs`（判据脚本一行未改） | **0** | `S13_RUNTIME_SWITCH_OK runtime=dsh pass=3/3` + `S13_OK pass=3/3 status=completed board=1 messages=8 parkedWaiters=0 runtimeSwitch=ok` |
| S13 的协作三连跑（同一脚本的前半段） | 0 | 3/3 `status=completed`，看板有 manager 派发与 worker 回报（`board=1`、`message kinds={"task.dispatched":1,"board.updated":4,"task.assigned":1,"task.reported":2}`） |
| S13 的 runtime 切换三连跑（`runtime=dsh`） | 0 | 3/3 无 failures（02-05 时这里是 0/3，失败逐条为「成员没有产出文本」） |
| 既有 Node 用例全量（`backend/internal/agent/dramagon/*.test.mjs`） | 0 | `# tests 73` / `# pass 73` / `# fail 0`（桥环形态的投递与分发行为逐字未变） |
| 架构门禁 `go test ./internal/agent/architecture/`（容器内） | **0** | `ok yingce/backend/internal/agent/architecture`（02-05 遗留的 `runtime.go` 605 行超限已修，见 Deviations） |
| 全量后端 `go test ./...`（容器内，gcc 可用） | 1 | 3 条失败：`TestResolveAudioOrderFromPersistedOutput` / `TestAudioSettlementFromStagedDelivery` / `TestMeasureCompleteAudioOrigin`——**与本票无关的既存音频计费失败**（票面已知），本票未动 Go 侧逻辑 |
| 全量前端 `bun test`（容器内 LF 检出 `git archive HEAD` + `bun test`） | 0 | `4055 pass` / `0 fail`（4055 tests across 577 files，258.00s）——LF 检出即权威口径；宿主 CRLF 工作树的 13 条红是检出噪音，02-05 已逐条归因 |
| `git status --short` | 0 | 只有本票四个 Node 文件；两个入库生成物不出现（`git diff` 为空，首行仍是 `// 部署档位：full`） |

### 02-05 留下的阻塞点，现在闭合了

02-05 的 S13 末行是 `S13_FAIL runtime 切换（dsh）未稳定跑通：pass=0/3`，失败逐条为「成员 manager 没有产出文本」——DSH 形态的助手回复只写 stdout，没进 Go 侧时间线，Go 侧收尾判定按「没有助手回复」拒绝。本票把这条链路接上后，同一判据真跑三连全过：切换 3/3、末行 `S13_OK … runtimeSwitch=ok`。

## Deviations from Plan

- **[R3 - 阻塞性问题] 动了 Go 侧（票面清单外）：`backend/internal/agent/runtime/runtime.go` 拆出 `runtime_env.go`**——本票本来只动 Node 侧，但全量后端测试暴露出一条**在 HEAD（02-05 的提交 `3904de50`）里就已经红**的门禁：`internal/agent/runtime/runtime.go:file_lines: production Go file exceeds 600 lines`（实测 605 行）。成因是 02-05 我给 runtime.go 加 DSH 运行期事实与环境注入时越过了架构基线的 600 行上限（02-05 那轮全量测试是在最后几次编辑**之前**跑的，所以当时还是绿的——这是我的漏报，在此更正）。修法是**纯文件拆分**：把 `runtimeEnv` / `dshHomeEnv` 挪进同包的 `runtime_env.go`（605 → 548 行），**零行为变化**（同包、同函数、同一份逻辑）。修完 `go test ./internal/agent/architecture/` 与 `./internal/agent/runtime/` 都绿。
- **无其它越界文件**：本票的四个 Node 文件都在 PLAN 的 `files_modified` 里；Go 侧 handler 一行未改（PLAN 里「若 T1 发现 Go 侧 handler 漏事件类型才动 `cloud_agent_pi_bridge.go`」的条件**没有触发**：核实后 handler 的 `message_start` / `message_delta` / `message_end` / `error` / `compaction_*` / `session_snapshot` 都认得本票投递的形状）。
- **[R4 - 实现替换] 事件在「适配器跑完后」按序投递，不在事件回调里逐条投递**：adapter 的事件回调是同步的（`emit(projected)` 不 await），而宿主入口的投递是异步的（要等 Go 侧应答）。逐条投递只能 fire-and-forget（投递失败无法响亮、顺序也可能乱）；跑完统一按序投递既保序又能让失败响亮，且保证投递发生在进程退出之前（Go 侧在进程退出后才收尾判定，助手消息一定赶在收尾之前到）。
- **[R4 - 投影取舍] `thinking` 事件不投宿主入口、`settled` 等协议层语义不投**：前者是推理不是模型正文（桥环形态也不把它当模型正文发），后者是 `ReadOutput` 的控制语义不是事件流。两条都写进代码注释。
- **[R4 - 现状登记] DSH 形态不发布 runtime 会话快照**：DSH CLI 自己管会话（`$DSH_HOME/sessions`），runtime 形态没有可交接的会话历史；空快照在 Go 侧是 no-op（`handlePiSessionSnapshot` 遇空 `sessionJSONL` 直接返回），发不发都不改行为，故不发。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）

- DSH 形态**不发布 runtime 会话快照**：多轮续跑按「新会话」处理（桥环形态有快照）。这是 DSH CLI 自己管会话的现状，不影响本票的判据（成员执行是单轮）。
- DSH 形态的**模型流量鉴权仍用部署级 API Key**（`YINGCE_API_KEY`，02-05 的边界）：计费落在该 Key 所属账号上。
- **独立 agent 容器形态**（`YINGCE_AGENT_URL`）下的 DSH 执行体未接线（02-05 的边界）：agent 镜像仍带退役的 pi 入口。
- 面板上 DSH 选项的人工浏览器验收仍未做（02-05 起就未做）。

## Threat Flags

- adapter 形态的事件现在会进 Go 侧的事件 handler（与桥环同一条路）：**没有新增投递来源**（桥环的事件本来就走这条路），也没有绕过任何闸——工具闸与审批闸在 Go 侧那条路上，runtime 事件面上根本没有工具执行。
- 事件载荷里只带宿主 handler 读的字段 + messageId，**不带凭据**（API Key 只在进程环境里，与 02-05 的边界一致）。
- 投递失败一律响亮（`bridge_error` + 退出码 1），不会让本轮以「模型没说话」静默收场——这是 02-05 那类假成功的反面。

## Self-Check: PASSED

（五个改动文件 + 一个新文件全部在盘：`git status --short` 只有上面 Files 一节列的那些；两个入库生成物 `git diff` 为空、首行仍是 `// 部署档位：full`；票面 batch_verify 在容器内原文照跑**两次**（第一次是实现落地后、第二次是修完 02-05 遗留的行数上限回归后、在最终状态上），两次退出码都是 0、末行逐字相同；按指令未 `git add` / `git commit` / `git stash`，本文件按纪律不 commit；本票没有新建任何临时文件（02-05 的一次性探针已在 02-05 删除）。）

**开发环境三处的当前状态与还原方法**（02-05 登记过，本票继续用，没有还原）：

1. 开发库 `system_proxy_api_key_auth` 设置：`enabled=true`、`channels={"CHANNEL_000001":true}`、一把给 verifyadmin 的 Key（**只落哈希**，明文在容器后端进程环境 `YINGCE_API_KEY` 里）。还原：把该设置改回 `enabled:false`（并可删掉那条 grant）。
2. 管理台里 DSH 执行体的允许模型：`["glm-5","Qwen3.6-35B"]`（S13 脚本要两个不同模型）。还原：PATCH `/api/admin/agent-runtimes/dsh` 改回 `allowedModelKeys:["glm-5"]`。
3. 容器后端：`/home/vscode/.cache/yingce-server`（本票因修行数上限而**重建过一次**（纯文件拆分，行为不变），旧二进制留在 `yingce-server.old-0205*` / `yingce-server.old-0216`）。启动环境带了 `YINGCE_API_KEY` / `DSH_HOME=/home/vscode/.dsh` / dsh 的 PATH（`/home/vscode/dsh-install/node_modules/.bin`）——**这三项一个都不能少**，缺 `YINGCE_API_KEY` 会让 DSH 形态以「DSH 运行期事实缺失：YINGCE_API_KEY」响亮失败。还原：按旧二进制换回并去掉这三个环境变量。

上下文占用自报：约 55%（读 PLAN + D-30 裁决 + 桥环投递面 / 宿主入口 handler / 契约层三处源码；S13 的日志只取末行与失败摘要，没有把整段脚本输出灌进上下文）。
