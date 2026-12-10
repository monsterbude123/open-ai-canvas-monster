---
phase: "01"
plan: "20"
status: complete
commits: 2
duration: "23m"
requirements-completed: []
batch: "01-20"
batch-check-rounds: 2
---

## One-liner
S13 判据脚本不再把未达成的「runtime 切换」盖成绿：三条全成立才 S13_OK，否则末行 S13_PARTIAL runtimeSwitch=not_applicable 并点名「需第二个可解析 runtime key = 新范围」；两处收尾闸（Pi 完成路径 + runtime 调度器）补上与 cloudAgentToolAllowed 同源的可用性兜底——必需工具在本 run 不可用时按「无契约」收尾并记 required_action_skipped 诊断事件，工具可用时两个闸逐字保留；CANVAS_ASPECTS_OFF / CANVAS_AUTH_HOST 进 .env.example，uncertain 订单无人工核对入口等三条产品缺口进 pending-test。

## Accomplishments
- 判据诚实化：脚本末行三态（S13_OK / S13_PARTIAL runtimeSwitch=not_applicable / S13_FAIL）。注册表只有 dramagon 一个可解析 key 时不再打印 S13_OK，末行点名未达成子项与它的前置；PARTIAL 与 FAIL 都以非零退出。
- 末行的 canvasInitiation=ok 有实测依据：assertCollaboration 新增父 run 画布绑定断言（run.canvasId 必须等于请求发起的画布），三轮团队 run 全部绑定。
- 收尾闸可用性兜底：cloud_agent_pi_coordinator.go 与 cloud_agent_runtime_scheduler.go 在催办/判失败前先按 cloudAgentToolAllowed(state.Request, requiredTool) 判可用性；不可用时跳过两个闸、按「无契约」收尾，并写一条 required_action_skipped 事件（reason=required_tool_unavailable、text 可读）。
- 严格性不变：工具可用时两个闸逐字保留——先催办一次，催办后仍无真实成功回执仍写 failed + reason=required_action_not_completed。
- 文档同步：.env.example 补 CANVAS_ASPECTS_OFF（存储/鉴权/通知/限流四切面共用的唯一关停来源）与 CANVAS_AUTH_HOST（auth.Host 第二实现）的默认值与效果（含两者同时存在时切面关闭优先）；pending-test.mdx 新增「计费待核对订单与系统渠道 API Key 通道」三条产品缺口。
- 实测：容器内具名测试 ok yingce/backend/internal/app 16.995s（无 no tests to run）；TEAM_E2E=1 真跑 3 轮团队 run 全过，末行 S13_PARTIAL runtimeSwitch=not_applicable collaboration=ok canvasInitiation=ok pass=3/3 status=completed board=1 messages=8 parkedWaiters=0。

## Task Commits

- T1+T2+T3: `33c1ad16` fix(01-20): 收口 - S13 判据如实报 PARTIAL + 收尾闸可用性兜底 + env 开关与缺口文档
- 兜底具名测试（主上下文授权的第 6 个文件）: `b4a83fda` test(01-20): 收尾闸兜底 - 补三条具名测试（工具不可用/可用未调/可用已调）

## Files

- created: 无
- modified: `scripts/verify-team-mailbox-e2e.mjs`、`backend/internal/app/cloud_agent_pi_coordinator.go`、`backend/internal/app/cloud_agent_runtime_scheduler.go`、`.env.example`、`docs/content/docs/progress/pending-test.mdx`
- modified（**票外，主上下文授权**）: `backend/internal/app/cloud_agent_action_contract_test.go`（+192 行，三条收尾闸具名测试）

## 批级检查(整批一次)

- **批级检查命令**：`node scripts/verify-team-mailbox-e2e.mjs 2>&1 | tee /tmp/vt-01-20-1.out && grep -qE "^S13_(PARTIAL|OK)" /tmp/vt-01-20-1.out`（按 01-13 口径带 `TEAM_E2E=1` 真跑）+ `go -C backend test -count=1 -run "TestCloudAgentActionContract|TestCloudAgentPi" ./internal/app/ 2>&1 | tee /tmp/vt-01-20-2.out && grep -q "^ok " /tmp/vt-01-20-2.out && ! grep -q "no tests to run" /tmp/vt-01-20-2.out`（容器内）+ T3 三条 grep；第 2 轮追加 `go -C backend test -count=1 -run TestCloudAgentActionContract ./internal/app/`（授权补测后复验）
- **跑了几轮**：2
- **这一轮修了什么**：第 1 轮全绿（脚本末行 `S13_PARTIAL …`、具名测试 `ok yingce/backend/internal/app 16.995s`、三条 grep 全命中）。第 2 轮是主上下文授权补测后的复验：三条新具名测试首跑即绿（`ok yingce/backend/internal/app 3.038s`，无 `no tests to run`），无需修复。
- **实测输出**：脚本末行 `S13_PARTIAL runtimeSwitch=not_applicable collaboration=ok canvasInitiation=ok pass=3/3 status=completed board=1 messages=8 parkedWaiters=0 未达成子项：同一任务可切换 runtime（注册表当前 ["dramagon"]）—— 需第二个可解析 runtime key = 新范围`（三轮 run 全过，画布绑定断言全部成立）。
- **反例核验（改实现看它会不会红）**：把兜底条件临时改成 `requiredToolUnavailable := false`（等于没有兜底）→ `TestCloudAgentActionContractFinalGateSkipsUnavailableRequiredTool` 变红、另两条仍绿；改成 `requiredToolUnavailable := requiredTool != ""`（把兜底写成放宽）→ `...StillFailsWhenToolAvailableAndUncalled` 与 `...CompletesWithAppliedToolReceipt` 双双变红。两次改完即回退，`git diff` 对两个 Go 文件为空。

## Deviations from Plan
- [R4 - 工具限制] mm-gsd stage/commit 无法暂存 docs/content/docs/progress/pending-test.mdx：该文件已在 HEAD 跟踪，但 .gitignore:14 的 docs/content/docs/* 命中，隔离索引里 git add 需 -f 才放行（工具不带 -f）。改用派工简报指定的逐文件 git add -- ":(literal)<路径>" + git commit；提交前核对共享索引恰好只有本票 5 个文件（无 git add . / -A，无 push）。提交 33c1ad16 实测 5 files changed, 69 insertions(+), 11 deletions(-)，无删除。
- [R4 - 判据退出码] S13_PARTIAL 也以非零退出（原先只有 S13_FAIL 非零）：未达成不得被退出码当成绿。票面 verify 是 | tee + grep 形态，管道退出码不受影响（T1 grep 命中）。
- [R4 - 判据补强] 为让末行 canvasInitiation=ok 有依据，assertCollaboration 增加父 run 画布绑定断言；这是加严不是放宽，既有断言一条未动。
- [R2 - 授权补测] 兜底具名测试已补（授权超 files_modified 1 个文件）：主上下文授权后补 `backend/internal/app/cloud_agent_action_contract_test.go`（commit `b4a83fda`），三条收尾闸用例覆盖「工具不可用 → 不判失败 + required_action_skipped」「工具可用未调 → 先催办、催办后仍判失败」「工具可用已调 → 正常收尾」，并做了两次改实现核验（见批级检查）。本票收尾时该文件已入库。
- [R4 - 门禁观察] mm-gsd check --plan-check .planning/01-20-PLAN.md 的显式校验显示「预审 passed」，同时报 ✗ 工件早于 CONTEXT（CONTEXT 22:50 晚于 PLAN 22:31）。核对 CONTEXT 中与本票相关的内容只有 S19 行且与票面一致，按派工授权继续施工，未改图纸；主上下文指示后 `touch .planning/01-20-PLAN.md`，复跑该门禁已不再报 drift（`✅ 可以开工 —— 机器判据全过 + 预审 passed`）。
- [说明 - requirements] 本票不声称完成任何 REQ：covers 里的 REQ-13 / REQ-03 由 01-13 / 01-15 落地，本票只补收尾闸兜底与文档；S13 未达成（PARTIAL）。requirements-completed 留空。

## Known Stubs
- 本票落地里没有新增占位 / 硬编码空值。

## Deferred Issues
- 兜底分支缺具名测试（需覆盖「工具不可用 → 不判失败」与「工具可用 → 仍判失败」两向）：**已解决**——主上下文授权后补 `backend/internal/app/cloud_agent_action_contract_test.go`（commit `b4a83fda`），三条用例 + 两次改实现核验，见 Deviations 与批级检查。
- 「同一任务可切换 runtime」子判据仍未达成：注册表只有 dramagon 一个可解析 key，需登记第二个可解析 runtime key（新范围）。脚本已备好切换分支，登记后自动连跑 3 次并打印 S13_RUNTIME_SWITCH_OK。
- docs/content/docs/progress/pending-test.mdx 被 .gitignore:14 命中但已在 HEAD 跟踪：mm-gsd stage/commit 对它无法暂存（需 -f），后续改这个文件的票会撞同一限制；是否修 .gitignore 或工具属编排层决策，本票未动。
- 票面 verify 的字面命令 node scripts/verify-team-mailbox-e2e.mjs 在缺 TEAM_E2E=1 时打印 SKIP（grep 不命中 → 票级 verify 会红）；本轮按 01-13 口径用 TEAM_E2E=1 真跑。是否把 env 写进票面 verify 由编排层决定。

## Threat Flags
- 未新增端点 / 认证路径 / 信任边界。兜底缩小失败面：必需工具在本 run 不可用时不再把整轮判失败（改为按无契约收尾并留诊断事件）；工具可用时的必需工具治理不变。

## Issues Encountered

- 后端重编重启：`go build -o /tmp/mm-gsd-01-20-server ./cmd/server` → `pkill -f "[y]ingce-server"`（括号技巧避免自匹配）→ `mv` 覆盖 `/home/vscode/.cache/yingce-server` → `docker exec -d` 用原 env 拉起（数据目录 `.local/verify-fresh-data`）；健康检查 200 后才跑判据。判据跑的就是含本票改动的二进制。
- `mm-gsd stage --ticket 01-20` 在 `docs/content/docs/progress/pending-test.mdx` 上失败（详见 Deviations 第一条）；已用逐文件 `git add -- ":(literal)"` 完成提交，未用 `git add .` / `-A`，未 push。
- 等待后台 e2e 时 `pgrep -f` 在 Windows Git Bash 下看不到后台 node 进程（误判「进程已退出」），改用日志末行标记（`^S13_(OK|PARTIAL|FAIL)`）等待。

## Next Phase Readiness

- **收尾闸兜底的新口径**：两处收尾闸与建 run 侧 `cloudAgentActionContractForRun` 同源（`cloudAgentToolAllowed`）；后续任何新增契约推导仍必须走 `cloudAgentActionContractForRun` 收口，否则会重新引入随机失败。
- **新事件类型**：`required_action_skipped`（`reason=required_tool_unavailable`）已落库，前端尚未消费；排查「模型没调工具却判成功」时可按它定位。
- **S13 判据命令**：`TEAM_E2E=1 node scripts/verify-team-mailbox-e2e.mjs`（前置：受管渠道 `CHANNEL_000001` 上至少两个可用模型 + 账号下至少一个画布；单轮超时 `TEAM_E2E_TIMEOUT_MS`）。三条全成立才会 `S13_OK`。
- **runtime 切换子判据**：注册表（`backend/internal/agent/runtime/runtime.go` 的 `runtimeRegistry`）只有 `dramagon`；登记第二个可解析 key 后脚本自动连跑 3 次并打印 `S13_RUNTIME_SWITCH_OK`。
- **上下文占用（子代理自报）**：约 60%。

## Self-Check: PASSED
