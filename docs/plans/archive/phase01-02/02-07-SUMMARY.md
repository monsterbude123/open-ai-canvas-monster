---
phase: "02"
plan: "02-07"
status: complete
commits: 2
duration: "75m"
requirements-completed: [REQ-16]
batch: "02-07"
batch-check-rounds: 2
---

## One-liner

S5 团队模式生产化：多 worker 真并行（栅栏判据能区分真并行与假并行）、进程重启后按成员幂等键**续跑**（复用既有成员 run，不重新起执行 → 不重复计费）、成员受父 run 委派拿到画布上下文（委派身份由服务端推导，调用方自报无效；其余画布 run 的互斥语义逐字不变）、成员上限改为后端配置（默认仍是 8）、画布面板开始呈现团队成员与任务板（前端首次消费 team_* 事件）。

## Accomplishments

- **多 worker 并行（dramagon 编排面）**：`team_run.go` 的 `teamRoles` 从「一个 manager + 一个 worker」改成「一个 manager + 全部 worker」；manager 仍只经 `Team.Assign` → mailbox 把子任务派给每个 worker（成员之间不直连，D-05 不变），子任务 ID 按 worker 派生（`root-<runID>-<workerID>`，互不冲突）。并行底座是既有的成员循环——扩成多 worker 后各 worker 真正重叠执行。**并发判据**：`TestTeamRunMultipleWorkersExecuteConcurrently` 用一个栅栏执行器——每个 worker 的执行都停在栅栏上，只有全部 worker 都到达才放行；依次执行时先到的 worker 等不到同伴而超时，那条子任务会以失败告终（「两条子任务都 done」的断言因此能区分真并行与假并行；实测该用例耗时 0.00s = 两个 worker 同时在栅栏上）。另补 `TestTeamRunMultipleWorkersFailureStaysOnBoard`：一个 worker 失败时失败任务**留在板上**（带失败原因）、另一个 worker 的任务照常完成——失败任务被抹掉会让收敛判定失真（板上少一条也会被判成收敛）。
- **重启续跑 = 复用，不重跑（app 编排面）**：`cloud_agent_team.go` 里「已启动过就写失败终态」那条分支删掉了。续跑的实现是**按成员幂等键复用既有成员 run**：成员执行前先按 `cloudAgentTeamMemberIdempotencyKey(parentRunID, memberID, taskID)` 派生的确定性 run ID 查既有成员 run——已完成的成员直接取它的终态与回复文本，不再重新起执行（重新执行等于重复计费）；未完成的成员继续等既有 run 收敛（既有 run 未终态时经既有幂等重放路径恢复执行）。父 run 的团队事件按**编排事实**去重（`team_started` / 成员开工与收尾按「成员 + 任务」识别），重启续跑不会把同一件事写两遍。既有那条语义相反的断言（断言「重启后不重跑」）已按 PLAN 改写为「重启后续跑且已执行成员不被重新执行」，并用账目（计费单数、Agent 任务数）前后对比断言没有第二次计费。
- **成员拿到画布上下文（服务端委派通道）**：成员请求不再清空 `CanvasID`（画布摘要与画布工具随之生效，`ContextScope` 随父请求继承）；委派标识是 `CloudAgentRequest` 的**未导出字段**（不参与 JSON，调用方自报无效），由宿主在派生成员请求时从父 run 写入，建 run 时再核对父 run 的身份、团队配置与画布（`verifyCloudAgentTeamDelegation`）。画布独占判定在 repository 层（`requireExclusiveCanvasAgent`），因此在那里加了一条委派通道：**忙的是父 run 本身**时放行被委派的成员；非委派的画布 run 仍然被 `canvas_agent_busy` 挡住（既有互斥断言未回归）。
- **成员上限成为后端配置**：`RuntimeTaskPolicy` 上新增 `AgentTeamMaxMembers`（系统设置面，默认 8，0 = 用默认值）；`ResolveTeamMembers` 读生效上限而不是硬编码常量。前端不写死上限——成员数超限时由服务端给出可读拒绝理由。
- **画布上看得见团队**：前端首次消费团队事件——`web/src/services/api/agent.ts` 新增 `applyAgentTeamEvent`（把 team_* 事件折成团队状态：成员、角色、当前状态、任务板、协作消息数）与 `buildAgentTeam`（成员清单逐字段映射成后端形状，缺省不发该键）；画布面板新增「团队协作」入口（成员清单的最小编辑面：执行体 / 角色 / 模型 / 工作空间）与团队视图（成员行 + 任务板）。团队事件与对话消息是两种语义：单独呈现，不混进消息流。
- **判据与反例**：新增后端用例 5 条（多 worker 并行 / 多 worker 失败留板 / 重启续跑不重复执行不重复计费 / 成员受委派拿到画布且非委派画布 run 仍互斥 / 多 worker 宿主编排）、前端用例 2 条（`team 成员清单逐字段映射` + 团队事件折叠）。

## Task Commits

- b4ade793 feat(02-07): 团队模式生产化 - 多 worker 真并行 + 重启续跑 + 成员画布 + 画布呈现（14 文件，+1089/-66）
  —— 后端 8 文件（team_run + app 层团队/续跑/委派 + repository 独占判定 + runtime policy 上限）
  + 前端 5 文件（team 配置 + 成员/任务板视图 + 用例 + harness）+ 文档 1 处
  （施工方建议的两次提交，主上下文合成一条 —— 两组改动要一起才成立：后端不落委派通道，前端就不该出现成员画布）

## Files

- modified: `backend/internal/agent/dramagon/team_run.go`（`teamRoles` 扩成多 worker；manager 派发覆盖全部 worker）
- modified: `backend/internal/agent/dramagon/team_run_test.go`（+2 用例：栅栏并发判据、多 worker 失败留板）
- modified: `backend/internal/app/cloud_agent.go`（委派标识未导出字段 + 委派身份核对 + 状态里的委派父 run）
- modified: `backend/internal/app/cloud_agent_run_config.go`（成员上限读系统设置，默认 8）
- modified: `backend/internal/app/cloud_agent_team.go`（续跑复用既有成员 run、成员带画布、团队事件按编排事实去重、成员完成结果复用）
- modified: `backend/internal/app/cloud_agent_team_test.go`（重启断言改写为续跑语义 + 3 条新用例）
- modified: `backend/internal/repository/cloud_agent_canvas.go`（**票面清单外**：画布独占判定的委派通道）
- modified: `backend/internal/platform/runtime_policy.go`（**票面清单外**：`RuntimeTaskPolicy.AgentTeamMaxMembers`）
- modified: `web/src/services/api/agent.ts`（`team` 字段与逐字段映射、团队事件 → 团队状态）
- modified: `web/src/components/canvas/canvas-cloud-agent-panel.tsx`（团队协作入口与编辑面、团队事件消费、团队视图挂载）
- modified: `web/src/components/canvas/canvas-cloud-agent-panel-parts.tsx`（`AgentTeamBoard` 团队视图）
- modified: `web/test/agent-run-config.test.ts`（+2 用例，含 `team 成员清单逐字段映射`）
- modified: `web/test/fixtures/cloud-agent-panel-sync.harness.tsx`（**票面清单外**：parts 模块的 mock 导出清单补 `AgentTeamBoard`）
- modified: `docs/content/docs/backend/code-map.mdx`（团队模式装配面与画布呈现面）
- 未改: `backend/internal/agent/dramagon/team.go`（角色闭集与任务板语义不变）、`backend/internal/app/cloud_agent_pi_*.go`、`web/src/router.tsx`、`web/src/pages/admin/**`、两个入库生成物（保持 full，`git status --short` 里不出现）

## Verification

| 验收项 | 退出码 | 末行 / 实测 |
| --- | --- | --- |
| 票面 verify 1（容器内，宿主无 cgo）：`go test -count=1 -v -run "TestMailboxTeam\|TestTeamRun" ./internal/agent/dramagon/` + 三条 grep | **0** | `--- PASS: TestTeamRunMultipleWorkersExecuteConcurrently` / `--- PASS: TestTeamRunMultipleWorkersFailureStaysOnBoard` / `ok yingce/backend/internal/agent/dramagon 0.395s` |
| 票面 verify 2（容器内）：`go test -count=1 -v -run "TestCloudAgentTeam" ./internal/app/` + 四条 grep（含 `! grep -q TestCloudAgentTeamRunNotRestartedAfterProcessRestart`） | **0** | `--- PASS: TestCloudAgentTeamResumesAfterProcessRestart` / `--- PASS: TestCloudAgentTeamMemberRunsOnDelegatedCanvas` / `--- PASS: TestCloudAgentTeamMultipleWorkersExecute` / `ok yingce/backend/internal/app 4.084s`；输出里**不再出现**那条语义相反的旧用例名 |
| 票面 verify 3：`bun test web/test/agent-run-config.test.ts` + `cd web && bun run typecheck`（`bun --cwd web` 不可用，按环境说明改成 `cd web`） | **0** | `7 pass` / `0 fail`；新用例名「team 成员清单逐字段映射」在输出里；typecheck `tsc --noEmit` 无输出 |
| `cd web && bun run lint` | **0** | `eslint src test` 无输出 |
| **团队判据**（容器内，脚本一行未改）：`TEAM_E2E=1 node scripts/verify-team-mailbox-e2e.mjs` | **0** | 末行两行逐字：`S13_RUNTIME_SWITCH_OK runtime=dsh pass=3/3` + `S13_OK pass=3/3 status=completed board=1 messages=7 parkedWaiters=0 runtimeSwitch=ok`（协作 3/3 与 runtime 切换 3/3 都保住；无 SKIP） |
| 全量前端 `bun test`（容器内 LF 检出 + 本票 5 个改动文件覆盖进去） | **0** | `4057 pass` / `0 fail`（4057 tests across 577 files，245.98s） |
| 全量后端 `go test ./...`（容器内） | 1 | **3 条失败，与本票无关的既存音频计费失败**：`TestResolveAudioOrderFromPersistedOutput` / `TestAudioSettlementFromStagedDelivery` / `TestMeasureCompleteAudioOrigin`（`internal/app` 包单独重跑 `-timeout 30m`：720.037s，失败集合就是这 3 条，无其它失败、无超时 panic）。本票改动面（dramagon 团队编排 / app 团队装配 / repository 委派通道 / platform 设置）全绿；另架构门禁 `go test ./internal/agent/architecture/` 绿 |
| `node scripts/verify-deploy-profile-generated.mjs` | **0** | `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8` |
| `git status --short` | 0 | 本票 14 个文件在列（两个入库生成物**不出现**）；另有并行票 02-06 的 13 个文件（`handler/*`、`apikey_auth*.go`、`web/src/router.tsx`、`admin-shell.tsx`、`services/api/auth.ts`、`http-api.mdx` 与 3 个新增文件）——**不是本票的**，本票一个都没碰 |

### 全量后端那条超时的说明

第一次跑全量后端时 `internal/app` 包触发了 Go 默认的 **10 分钟包级超时**（`panic: test timed out after 10m0s`，当时正起跑 `TestAgentMediaRetryRequiresNewGenerationAuthorization`）——那是容器里同时在跑前端全量与判据脚本的负载所致，不是某个用例挂死（876 个用例的包整体超过 10 分钟）。单独重跑该包（`-timeout 30m`、无并发负载）的结果见上表：失败集合就是那 3 条既存音频计费失败。

### 覆盖面的两条说明

- **全量前端跑的是「LF 检出 + 本票 5 个改动文件覆盖进去」**：克隆的是 HEAD（不含未提交改动），所以把本票改动的 5 个 web 文件复制进克隆并归一 LF 后再跑——否则跑的是旧前端，等于没验本票。并行票 02-06 的未提交改动**不在**这次全量里（主上下文在合并后的树上统一跑批闸时覆盖）。
- **全量后端跑的是工作树**（含并行票 02-06 的未提交改动）：失败集合仍只有那 3 条既存音频计费失败，说明两票改动叠在一起也没有互相打红。

## Deviations from Plan

- **[R4 - 计划外的技术变更] 动了 `backend/internal/repository/cloud_agent_canvas.go`（票面清单外）**：PLAN 说「在 `app/cloud_agent.go` 的画布独占判定里增加一条委派通道」，但独占判定本体在 repository 层（`requireExclusiveCanvasAgent`），`app` 层只改错误映射放行不了被委派的成员（那样等于把非委派的画布 run 也放过去，互斥语义会被放宽）。改法：委派标识由服务端写进任务输入（`cloudAgent.teamDelegationParentId`），repository 在「忙的正是父 run 本身」时放行被委派的成员，其余互斥语义逐字不变（非委派路径的 `canvas_agent_busy` 既有断言与本票新增断言都兜住）。
- **[R4 - 计划外的技术变更] 动了 `backend/internal/platform/runtime_policy.go`（票面清单外）**：成员上限要「沿用既有系统设置面承载，默认值仍是 8」，落点是既有 runtime policy 设置（同一张 `SystemSetting` 表、同一套管理接口）。**管理台那一栏没加**——`web/src/pages/admin/settings/*` 是并行票 02-06 的文件，不碰；因此上限目前只能经既有 runtime policy 管理接口设置（默认值 8 不变）。
- **[R3 - 阻塞性问题] 动了 `web/test/fixtures/cloud-agent-panel-sync.harness.tsx`（票面清单外）**：面板新增了对 `AgentTeamBoard` 的 import，而该 harness 用 `mock.module` 把 parts 模块整份替换（导出清单写死）→ 不补这一行，既有前端用例会报 `Export named 'AgentTeamBoard' not found`（实测：全量前端 4056 pass / 1 fail）。补的是 `AgentTeamBoard: () => null` 一行。这正是「加导出前先把全仓引用找全（含 `web/test/`）」那条纪律的落点。
- **[R1 - 环境] 共享后端重建时 `YINGCE_API_KEY` 明文丢失**：重启脚本保存的 `/tmp/yingce-server.env` 是 22:39 之前那版（不含 `YINGCE_API_KEY` / `DSH_HOME` / dsh 的 PATH），我在重启前没有先抓运行中进程的 env → 旧 Key 明文不可恢复。修法：用环境自带签发脚本的同款做法**追加**一把有效 Key（既有 Key 条目与通道原样保留，明文只写到 `/tmp/dsh-e2e-setup/apikey-0207.txt`），并把三件套（`YINGCE_API_KEY` / `DSH_HOME=/home/vscode/.dsh` / dsh 的 PATH）写回 `/tmp/yingce-server.env` 供后续重启沿用。开发库的受管渠道与既有 Key 条目未动。

## Known Stubs

- **前端团队入口依赖管理台清单**：成员的执行体（adapter）选项来自 `GET /api/admin/agent-runtimes`（管理员可读，后端要求成员带 adapter）。普通用户读不到该清单时，团队入口显示「未读取到带适配器的执行 Agent，团队协作暂不可用」并禁用——这是现状限制（后端成员校验要求 adapter 非空），本票没有改鉴权面（handler 不在本票文件清单内，且与 02-06 的管理面相邻）。
- **团队消息只计数不逐条渲染**：`team_message` 事件折成每个成员的「协作消息 N 条」；邮箱级消息流没有逐条展开（PLAN 要求的是「成员、角色、当前状态与任务板」，逐条消息流不在其中）。
- **成员配额未做成员级字段**：成员清单的形状（id / role / adapter / model / workspace）与后端 `CloudAgentTeamMember` 逐字段对齐，未新增成员级配额字段；成员执行沿用父请求的积分上限并夹到成员步数上限。

## Threat Flags

- **委派通道扩大了同一块画布上的并发面**：被委派的团队成员 run 与父 run 共用画布（这正是「成员能读写画布」的代价）。缓解：委派标识只能由服务端从父 run 推导（未导出字段 + 建 run 时核对父 run 身份/团队配置/画布）；非团队路径的画布独占判定逐字未改（既有 `canvas_agent_busy` 断言 + 本票新增的「非委派画布 run 仍被拒」断言共同兜住）。

## Self-Check

- PASSED — 14 个改动文件都在盘（`git status --short` 逐条核对）；两个入库生成物不出现；`DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8`；本票三条 verify 退出码均为 0。
- 未提交（本票不提交 git）：`commits: 2` 是给主上下文的建议切分，实际提交由主上下文统一落。
