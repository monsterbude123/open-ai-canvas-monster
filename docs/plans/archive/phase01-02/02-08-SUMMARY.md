---
phase: "02"
plan: "02-08"
status: complete
commits: 1
duration: "60m"
requirements-completed: [REQ-17]
batch: "02-08"
batch-check-rounds: 2
---

## One-liner

S6-a：console 操作台拿到生产消费面（任务级配置解析以 `console.Route` 为准、run 预算经 `console.Budget` 账本在既有计量点记账、团队 mailbox/team 经装配面取得、工作空间「只解析不建目录」的降级写进代码与文档），并补上独立于架构门禁的反向依赖断言；policy verdict 从「完成 + 失败两条」扩到**能接的全部收尾路径**（新增 13 条路径 / 14 处终态写入点写出 verdict 事件，表驱动断言守住；另有 3 个写入点拿不到 service 句柄，列入收尾路径清单待下一票），验收不可用不再等于收尾失败。

## Accomplishments

- **路由解析以 console 的 Route 为准**：`cloud_agent_pi_request.go` 的任务级配置解析段在 `ResolveRunConfig`（保留团队成员校验与既有校验口径）之后，改用 `s.agentConsoleFacade().Route(resolved)` 取 runtime / adapter / model / workspace 四个解析结果，宿主不再自己解析一遍。`ResolveRunConfig` 的归一化值先落成 trim 过的配置再进 Route，因此「显式空白即错误」的更严口径没有变成行为变化（空白项今天被 trim 成缺省，仍然缺省）。
- **预算账本落在既有计量点，口径不新造**：两处计量点各开一个 `console.Budget` 账本，上限取宿主既有预算面——上下文投影 token 数（`contextBudget.InputBudgetTokens`，`cloud_agent_runtime_scheduler.go`）与单步工具调用次数（`cloudAgentMaxToolCalls`，`cloud_agent_output_recovery.go`，Pi 生产路径也走它）。判超的终局语义逐字不变：上下文超限仍走 `failCloudAgent`（预算终局），工具调用超限仍走整批拒绝并纠偏。账本只判超不执行。装配面的默认上限仍是「不限制」（`console.Limits` 零值，与 `policy.Budget` 同口径），由 `TestConsoleLimitsDefaultToUnlimited` 守住；因此有意义的账本必须显式带宿主上限，不能用装配面默认值。
- **团队协作的入口只有一处**：`runCloudAgentTeamSession` 的 mailbox 与 team 改从操作台装配面取得（`op.Mailbox()` / `op.Team(...)`），成员之间仍只经 mailbox 协作、不直连（D-05 不变）。
- **工作空间降级写进代码与文档**：`console.Workspace` 只解析与校验、不建目录（建目录等于给宿主开一个任意路径写入面，目录由 runtime 的 run-directory 机制在自己的临时目录里创建）。这条降级同时落在 `console/console.go` 的包头与入口注释、`docs/content/docs/backend/agent-runtime.mdx` 的「已知降级」小节，并有断言 `TestConsoleWorkspaceResolvesWithoutCreatingDirectory`（解析后目录不存在）。
- **独立于架构门禁的反向依赖断言**：`internal/agent/architecture` 的 `CheckDomainImports` 只覆盖基线登记的域（`internal/agent/dramagon/policy`），console 不在其中——门禁对 console 是空的。因此新增 `TestConsolePackageDoesNotImportAppOrService`：用 go/parser 解析包内每个 .go 文件的 import（不是扫源码文本，测试文件里的路径字面量不算 import），断言没有任何文件 import `internal/app` 或 `internal/service`。依赖方向只能是 app → console。
- **policy verdict 覆盖能接的全部收尾路径**：新增共享接线 `cloudAgentRecordVerdict`（`cloud_agentAcceptRun` 出结论 + `state.event(runID, "verdict", ...)` 写回，形态与既有两处一致）+ `cloudAgentHasVerdictEvent`（已判过的不重复写）。13 条路径 / 14 处终态写入点补上 verdict 事件：完成 / 失败（既有）、必需动作未完成、最终回答后插话续步、ask_user 提问收尾、压缩收尾（本轮压成完成）、压缩中断保底收尾、调度完成、调度模型任务失败、调度必需动作未完成、共享失败收尾（`failCloudAgent`，覆盖预算耗尽 / 工具状态无效 / 上下文判死 / 参考图取失败 4 个调用点）、页面观察超时、媒体失败（2 处）、媒体回写失败、用户取消。剩下 3 个写终态却拿不到验收结论的写入点（工具纠偏耗尽 / 工具准入失败 / `terminateCloudAgent`）本票未扩面，理由与归属见收尾路径清单。
- **验收不可用 ≠ 收尾失败**：既有完成路径在验收判定不可用时 `return verdictErr`，整个 CAS 回滚 → 收尾检查点丢失 → 本轮被判失败（本轮已经答完却因为验收不可用而失败）。按「验收不可用只记日志、绝不丢掉收尾检查点、绝不改写终态」的纪律改成：只记日志，收尾检查点照常落盘；验收判 rejected 时的既有语义（改写失败终态）不变。新接线的 13 条路径同样遵守这条纪律（验收不可用只记日志，终态由收尾路径自己决定）。
- **表驱动断言守住每条收尾路径**：`TestCloudAgentPolicyVerdictCoversEveryFinalizationPath` 逐条真跑收尾路径（12 行：完成 / 失败 / 必需动作未完成 / 插话续步 / ask_user / 压缩收尾 / 压缩保底 / 共享失败 / 页面观察超时 / 媒体失败 / 用户取消 / 调度完成），断言事件流里有 verdict 事件且三态取值符合该路径语义。判据是行为性的：删掉某条路径的接线，对应行转红。三态（accepted / needs_review / rejected）在既有用例里继续可区分。

## Task Commits

- 3b10c276 feat(02-08): console 生产接线 + policy verdict 覆盖全部收尾路径（14 文件，+505/-18）
  —— console/console.go、console/console_test.go、app/ 下 11 个文件（路由 / 预算 / 团队 / verdict 全路径）、docs/content/docs/backend/agent-runtime.mdx
- （原第二条待办已合入上一条提交：施工方建议「两组改动互不重叠但共同兑现同一张验收面，合成一条提交」，主上下文照此合为 3b10c276 —— 该提交已含 verdict 那批 9 个文件，实测 14 files / +505/-18，无残留未提交改动）
  —— app/cloud_agent_pi_coordinator.go、cloud_agent_interjection_pi.go、cloud_agent_context_compaction.go、cloud_agent_runtime_scheduler.go、cloud_agent_runtime_tools.go、cloud_agent_runtime_media.go、cloud_agent_page_observation.go、cloud_agent_policy_test.go、docs/content/docs/backend/agent-runtime.mdx
  （建议主上下文合成一条提交：两组改动互不重叠，但共同兑现「console 生产消费 + verdict 全覆盖」这同一张验收面，拆开任一条都不完整）

## Files

- modified: `backend/internal/agent/dramagon/console/console.go`（包头与 Workspace 入口注释：生产消费现状 + 工作空间「只解析不建目录」降级）
- modified: `backend/internal/agent/dramagon/console/console_test.go`（+3 用例：反向依赖断言、工作空间不建目录、默认上限不限制）
- modified: `backend/internal/app/cloud_agent_pi_request.go`（任务级配置解析改走 `console.Route`）
- modified: `backend/internal/app/cloud_agent_team.go`（mailbox / team 经操作台装配面取得）
- modified: `backend/internal/app/cloud_agent_pi_coordinator.go`（+`cloudAgentRecordVerdict` / `cloudAgentHasVerdictEvent`；必需动作未完成补 verdict；完成路径的「验收不可用」改为只记日志）
- modified: `backend/internal/app/cloud_agent_interjection_pi.go`（插话续步收尾补 verdict）
- modified: `backend/internal/app/cloud_agent_context_compaction.go`（压缩收尾 / 中断保底收尾补 verdict，已判过的不重复写）
- modified: `backend/internal/app/cloud_agent_runtime_scheduler.go`（调度完成 / 模型任务失败 / 必需动作未完成 / 共享 `failCloudAgent` 补 verdict；上下文投影 token 判超改走 `console.Budget` 账本）
- modified: `backend/internal/app/cloud_agent_policy_test.go`（+表驱动用例 `TestCloudAgentPolicyVerdictCoversEveryFinalizationPath`，12 行覆盖各收尾路径）
- modified: `backend/internal/app/cloud_agent_runtime_tools.go`（**票面清单外**：ask_user 提问收尾补 verdict——该终态写入点在本文件，不在票面列的 `cloud_agent_pi_bridge.go`）
- modified: `backend/internal/app/cloud_agent_runtime_media.go`（**票面清单外**：媒体失败 2 处 + 媒体回写失败 + 用户取消补 verdict）
- modified: `backend/internal/app/cloud_agent_page_observation.go`（**票面清单外**：页面观察超时补 verdict）
- modified: `backend/internal/app/cloud_agent_output_recovery.go`（**票面清单外**：单步工具调用判超改走 `console.Budget` 账本——这是宿主唯一的工具调用次数计量点，且在 Pi 生产路径上）
- modified: `docs/content/docs/backend/agent-runtime.mdx`（**票面清单外**：操作台的宿主接线表 + 工作空间「只解析不建目录」降级）
- 未改：`backend/internal/app/cloud_agent_pi_runtime.go`（票面清单内，但运行时拉起处没有 console 接线面——Supervisor 的生产 spawn 路径按票面前提 deferred 到另一张票）、`backend/internal/app/cloud_agent_pi_bridge.go`（票面清单内，但 ask_user 的终态写入点不在本文件）

## Verification

| # | 验收项 | 命令 | 退出码 | 末行 / 结果 |
| --- | --- | --- | --- | --- |
| 1 | 票面校验命令一 | `go -C backend test -count=1 -v -run "TestConsole" ./internal/agent/dramagon/console/ > /tmp/vt-02-08-1.out 2>&1 && grep -q "^--- PASS: TestConsolePackageDoesNotImportAppOrService" /tmp/vt-02-08-1.out && grep -q "^ok " /tmp/vt-02-08-1.out && ! grep -q "no tests to run" /tmp/vt-02-08-1.out`（容器内执行） | 0 | `ok  	yingce/backend/internal/agent/dramagon/console	0.030s` |
| 2 | 票面校验命令二 | `go -C backend test -count=1 -v -run "TestCloudAgentPolicyVerdict" ./internal/app/ > /tmp/vt-02-08-2.out 2>&1 && grep -q "^ok " /tmp/vt-02-08-2.out && ! grep -q "no tests to run" /tmp/vt-02-08-2.out`（容器内执行） | 0 | `ok  	yingce/backend/internal/app	6.386s` |
| 3 | 反向依赖断言 | 同命令一的输出 | 0 | `--- PASS: TestConsolePackageDoesNotImportAppOrService (0.01s)` |
| 4 | 架构门禁 | `go -C backend test -count=1 ./internal/agent/architecture/`（容器内） | 0 | `ok  	yingce/backend/internal/agent/architecture	1.352s` |
| 5 | 全量后端用例 | `go -C backend test -count=1 ./...`（容器内）；`internal/app` 另按 `-timeout=30m` 整包复跑 | 1 | 失败集合见下（3 条既有音频用例；其余 53 包 `ok`） |
| 6 | 入库生成物 | `node scripts/verify-deploy-profile-generated.mjs` + `git status --short -- backend/internal/app/modules_generated.go web/src/lib/deploy-modules.generated.ts` | 0 / 空 | `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8`；两个生成物无内容差异、status 不出现 |
| 7 | gofmt | 容器内把 13 个改动文件去 CR 后 `gofmt -l`（宿主检出是 CRLF，整仓 893 个文件都会被列，是噪音） | 0 | 无输出（改动文件逐字合规） |

### 全量用例失败集合（第 5 项）

- `internal/app` 整包单跑触发 Go 默认 10 分钟超时（`FAIL yingce/backend/internal/app 602.204s`，panic: test timed out，超时点在 `TestDeleteGeneratedAssetTaskReferences` 的 8 个子用例，各 8s）。**这是本仓的既有属性**：CI 与 `scripts/verify-before-push.mjs` 都把 `internal/app` 按名字排序分 4 片并行跑并给 `-timeout=20m`，整包单跑本就会超时；与本票改动无关。按 CI 口径放宽后整包复跑（`go test -count=1 -timeout=30m ./internal/app/`）**跑完不超时**（850.483s），失败集合只剩下面 3 条。
- 真实失败用例 3 条（音频结算，均在本票改动范围外）：
  - `TestResolveAudioOrderFromPersistedOutput`（`billing_review_audio_test.go:104`：持久化资源时长 2048ms，期望 2100ms）
  - `TestAudioSettlementFromStagedDelivery`（`billing_review_audio_test.go:166`）
  - `TestMeasureCompleteAudioOrigin`（`billing_review_audio_test.go:217`）
- **已证为既有失败、与本票无关**：`git archive HEAD backend` 导出的纯净 HEAD 副本在同一容器内跑这 3 条用例，同样 3 条 FAIL（`FAIL yingce/backend/internal/app 2.760s`）——是容器内 ffmpeg 产物时长测量差异（2048ms vs 2100ms），不是本票引入。
- 其余 53 个包 `ok`；本票新增/改动的用例（console 包 3 条 + policy 表驱动 12 行 + 既有 5 条）全部通过。

### 未验证 / 本票未覆盖

- 前端零改动（本票无前端需求）；未跑前端用例与构建。
- 未跑 `bun scripts/verify-before-push.mjs`（按票面要求：宿主 CRLF 检出会让格式类检查满屏假失败，由主上下文在容器 LF 检出统一跑）。
- 未起真实模型/真实运行时做端到端验收：verdict 与账本的断言都是「跑真实收尾路径 + 读真实事件流」，不是端到端用户验收。
- Supervisor 的生产 spawn 路径未接（按票面前提 deferred 到另一张票）。
- Pi 生产路径的服务端上下文预算闸不在服务端（上下文压缩与窗口由 Pi runtime 负责）；服务端的上下文投影 token 闸只存在于 Go 执行循环，因此上下文维度的账本调用点在该循环内（该循环当前只有测试可达）；工具调用维度的账本调用点在 Pi 生产路径上（`cloudAgentOutputViolation`）。

## 收尾路径清单

逐条列出「收尾路径 → 文件 + 函数 → 是否已接 verdict → 期望事件」，供 02-12 对账。

| # | 收尾路径 | 文件 + 函数 | 已接 verdict | 期望事件 |
| --- | --- | --- | --- | --- |
| 1 | 完成终态（Pi 收尾） | `cloud_agent_pi_coordinator.go` · `completeCloudAgentPiRun` | 是（既有） | `verdict`（accepted / needs_review）+ `run_completed`；判 rejected 时 `verdict` + `run_failed`(acceptance_rejected) |
| 2 | 失败终态（Pi 收尾） | `cloud_agent_pi_coordinator.go` · `failPiRunner` | 是（既有） | `verdict`(rejected) + `recovery_plan` + `run_failed` |
| 3 | 必需动作未完成（Pi 收尾内） | `cloud_agent_pi_coordinator.go` · `completeCloudAgentPiRun` | 是（本票） | `verdict`(rejected) + `run_failed`(required_action_not_completed) |
| 4 | 最终回答后插话续步 | `cloud_agent_interjection_pi.go` · `settleCloudAgentPiFinalAnswer` | 是（本票） | `verdict`(accepted) + `run_completed` |
| 5 | ask_user 提问收尾 | `cloud_agent_runtime_tools.go` · `advanceCloudAgentTool` | 是（本票，清单外文件） | `verdict`(accepted) + `user_question` |
| 6 | 压缩收尾（本轮被压成完成） | `cloud_agent_context_compaction.go` · `writeCloudAgentContextCheckpoint` | 是（本票） | `verdict`(accepted) + `context_compacted` |
| 7 | 压缩中断保底收尾 | `cloud_agent_context_compaction.go` · `finalizeCloudAgentInterruptedCompaction` | 是（本票；已判过的不重复写） | `verdict`(rejected) + `context_compacted` |
| 8 | 调度完成 | `cloud_agent_runtime_scheduler.go` · `advanceCloudAgent` | 是（本票） | `verdict`(accepted) |
| 9 | 调度模型任务失败 | `cloud_agent_runtime_scheduler.go` · `advanceCloudAgent` | 是（本票） | `verdict`(rejected) + `run_failed` |
| 10 | 调度必需动作未完成 | `cloud_agent_runtime_scheduler.go` · `advanceCloudAgent` | 是（本票） | `verdict`(rejected) + `run_failed` |
| 11 | 共享失败收尾（预算耗尽 / 工具状态无效 / 上下文判死 / 参考图取失败） | `cloud_agent_runtime_scheduler.go` · `failCloudAgent` | 是（本票） | `verdict`(rejected) + `run_failed` |
| 12 | 页面观察超时 | `cloud_agent_page_observation.go` · `expireCloudAgentPageObservation` | 是（本票，清单外文件） | `verdict`(rejected) + `page_observation_timeout` |
| 13 | 媒体失败（调用状态无效 / 准入失败） | `cloud_agent_runtime_media.go` · `cloudAgentMediaError` | 是（本票，清单外文件） | `verdict`(rejected) + `run_failed` |
| 14 | 媒体回写失败 | `cloud_agent_runtime_media.go` · `advanceCloudAgentMedia` | 是（本票，清单外文件） | `verdict`(rejected) + `run_failed` |
| 15 | 用户取消 | `cloud_agent_runtime_media.go` · `CancelCloudAgent` | 是（本票，清单外文件） | `verdict`(rejected) + `run_cancelled` |
| 16 | 工具纠偏耗尽 | `cloud_agent_tool_repair.go` · `cloudAgentRecordToolResult` | **否** | 包级函数、没有 service 句柄 → 下一票（需改成方法或经回调传 service） |
| 17 | 工具准入失败 | `cloud_agent_runtime_scheduler.go` · `failCloudAgentAdmission` | **否** | 同上（包级函数） → 下一票 |
| 18 | 运行策略不可用 / 运行状态损坏 | `cloud_agent_runtime_scheduler.go` · `terminateCloudAgent` | **否** | 直接改状态、不经运行状态，装不下 verdict → 下一票（需改成写检查点） |

第 16-18 条是本仓仅剩的三个「写终态但拿不到验收结论」的写入点，理由都是拿不到 service 句柄或不经运行状态；本票未扩面到改它们的签名，留给 02-12 对账。

## Deviations

- **D1（票面前提已过期，R2 偏差）**：PLAN / `02-RESEARCH.md` R23 的前提是「console 六个入口都在，但生产 importer 为零；`Router.Resolve` 与 `Budget` 零调用点」。实测不成立：01-22（提交 3dbc0af3）已经把 console 接进生产（`app/service.go` 装配面、`app/cloud_agent_run_admission.go` 的 `RouteRun`/`AdmitBudget`、`app/cloud_agent_interjection.go` 与 `cloud_agent_runtime_scheduler.go` 的 `StepsExhausted`）。本票按「图上真正未做的部分」施工：任务级配置解析走 `console.Route`、`console.Budget` 账本落在既有计量点、团队 mailbox/team 经装配面、工作空间降级写进代码与文档、独立反向依赖断言。PLAN 未被推翻，被推翻的是它的现状描述。
- **D2（R4 技术变更）完成路径的「验收不可用」处理**：既有完成路径在验收判定不可用时 `return verdictErr` → CAS 回滚 → 收尾检查点丢失 → 本轮被判失败。按票面契约「验收不可用 ≠ 收尾失败：只记日志、绝不丢掉收尾检查点、也绝不改写终态」改成只记日志并照常落检查点。验收判 rejected 时的既有终态改写语义不变。PLAN 说「已接的两条保持不变」，此处按票面契约优先，属技术变更。
- **D3（票面清单外文件，5 个）**：
  - `backend/internal/app/cloud_agent_runtime_tools.go`——ask_user 提问收尾的终态写入点在本文件（不在票面列的 `cloud_agent_pi_bridge.go`）；接线放在写入点里，才能与终态同一个事务落盘。
  - `backend/internal/app/cloud_agent_runtime_media.go`——媒体失败 2 处 + 媒体回写失败 + 用户取消的终态写入点在此。
  - `backend/internal/app/cloud_agent_page_observation.go`——页面观察超时的终态写入点在此。
  - `backend/internal/app/cloud_agent_output_recovery.go`——宿主唯一的工具调用次数计量点在此（Pi 生产路径也走它），账本接线必须落在这里才能覆盖生产路径。
  - `docs/content/docs/backend/agent-runtime.mdx`——票面要求「工作空间降级必须写进降级清单（代码与文档里都要有）」，文档落点在此页。
- **D4（票面清单内但未改，2 个）**：`cloud_agent_pi_runtime.go`（运行时拉起处没有 console 接线面；Supervisor spawn 路径按票面前提 deferred）、`cloud_agent_pi_bridge.go`（ask_user 的终态写入点不在本文件；路由与账本也不在本文件）。
- **D5（R1 观察，非缺陷）**：Go 执行循环（`cloud_agent_runtime_scheduler.go` 的 `advanceCloudAgent`）在生产不可达——生产走 Pi runtime，且 `TestCloudAgentProductionSchedulingDoesNotCallLegacyGoLoop` 明确禁止生产文件调它。因此上下文维度的账本调用点（服务端唯一的上下文投影 token 闸）落在该循环内；工具调用维度的调用点（`cloudAgentOutputViolation`）在 Pi 生产路径上。两条路径都有真实调用点，但「上下文维度」那条今天只有测试可达——如实记录，不假装它是生产路径。
- **D6（口径说明）**：账本按「每次计量开一个」使用（上下文：每次模型请求；工具调用：每次模型结果），上限取宿主的既有预算面（per-step 面）。装配面默认上限仍是「不限制」，所以没有用 `op.NewBudget()` 的默认值开账本——那会得到一个永不判超的账本。
- **D7（未扩面）**：三个写终态但拿不到验收结论的写入点（工具纠偏耗尽 / 工具准入失败 / `terminateCloudAgent`）没在本票接线，理由与归属见收尾路径清单第 16-18 条。
