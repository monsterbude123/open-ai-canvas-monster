---
phase: "01"
plan: "14"
status: complete
commits: 3
duration: "39min"
requirements-touched: [REQ-09, REQ-06]
batch: "01-14"
batch-check-rounds: 2
---

## One-liner

Dramagon 的 console 层落地（目录 + 六职责装配面，预算与路由为本票新实现，其余四项复用包根既有实现），policy 三个接口各有一个实现并被宿主真实消费：请求构建走 ContextAssembler（模型覆盖与装配校验在策略层生效），run 收尾走 Acceptance 并把 verdict 以事件写回，失败终态走 Recovery 写恢复计划；S14 判据脚本连跑 3 次全过（`CONSOLE_POLICY_OK pass=3/3`）。

## Accomplishments

- **console 层（`backend/internal/agent/dramagon/console/`）**：D-02 的六个职责各有可调用入口——进程治理 `Process`（复用 `dramagon.Supervisor`）、工作空间 `Workspace`（复用 `task_config.go` 白名单根）、并发 `Mailbox`（复用共享批次队列与唤醒语义）、路由 `Route`（经注册表解析，不按名字分支）、预算 `NewBudget`（上限 + 超限终局）、团队编排 `Team`（复用 `team.go` / `mailbox.go`）。本包不 import `internal/app` / `internal/service`，也不 import `policy`。
- **policy 三接口实现**：
  - `assembler.go` — `Assembler`：装配会话句柄（带快照摘要作续接游标）、技能、工具与模型覆盖；12 类装配失败（缺 run/user id、缺提示词、缺模型、空白覆盖、技能缺 id / 重复、工具缺名 / 重名 / schema 非法、profile 非法 JSON、预算为负、ctx 已取消）一律返回错误，不静默降级成空上下文。
  - `acceptance.go` — `EventAcceptance`：按事件流与结果给 Verdict。声明成功但没有任何产出证据 → rejected；成功但事件流里有错误 / 工具参数校验失败 / 审批等待 → needs_review（不确定，不是拒绝）；证据齐备 → accepted。Rejected 必带可直接展示的理由。`Verdict.State()` / `Valid()` 收敛三态取值（接口文件 `policy.go` 未动）。
  - `recovery.go` — `FailureRecovery`：只规划不执行，动作落在闭集内。budget / policy / unknown / 闭集外类别一律 `none`；provider → `degrade`；transport → 有会话 `resume`、无会话 `retry`；internal → `retry`；次数用尽一律 `none`。
- **宿主真实消费**：
  - 请求构建（`buildEnhancedPiRequest`）经 `cloudAgentAssemblePiContext` 调 ContextAssembler，任务级 Model 覆盖改由装配器应用；装配失败直接报错。
  - run 收尾（`completeCloudAgentPiRun`）必经 Acceptance，verdict 以 `verdict` 事件写回；判 rejected 时本轮不标完成，按验收理由写失败终态。
  - 失败终态（`failPiRunner`）写 `verdict`（rejected）与 `recovery_plan` 事件。
- **判据可执行化**：`POLICY_E2E=1 node scripts/verify-console-policy.mjs` 真跑 run 并断言 verdict 事件存在、取值合法、与终态自洽，失败终态额外断言 recovery_plan；连跑 3 次全过。

## Task Commits

- T1: `149e9d27` feat(01-14): 操作台 - console 层落目录与六职责装配面（预算与路由新实现）
- T2: `d06097b3` feat(01-14): 策略层 - policy 三接口实现（上下文装配 / 验收 / 恢复规划）
- T3: `8c764c2f` feat(01-14): 宿主接线 - run 收尾过 Acceptance 写回 verdict、失败终态写恢复计划、S14 判据脚本

## Files

- created: `backend/internal/agent/dramagon/console/{console.go,budget.go,routing.go,console_test.go}`、`backend/internal/agent/dramagon/policy/{assembler.go,acceptance.go,recovery.go}`、`backend/internal/app/cloud_agent_policy_test.go`、`scripts/verify-console-policy.mjs`
- modified（票内）: `backend/internal/agent/dramagon/policy/policy_test.go`、`backend/internal/app/cloud_agent_policy.go`、`backend/internal/app/cloud_agent_pi_coordinator.go`
- modified（**票外**，见 Deviations 第 1 条）: `backend/internal/app/cloud_agent_pi_request.go`

## 批级检查（整批一次）

- **批级检查命令**（在 devcontainer `yingce-dev` 内执行；本机 Windows 无 cgo，sqlite 驱动的用例会 skip，所以判据在容器里跑）：
  `go -C backend test -count=1 -v -run 'TestConsole|TestAssembler|TestAcceptance|TestRecovery|TestCloudAgentPolicyVerdict' ./internal/agent/dramagon/console/ ./internal/agent/dramagon/policy/ ./internal/app/ 2>&1 | tee /tmp/vt-01-14-batch.out && grep -q "^ok " /tmp/vt-01-14-batch.out && node scripts/verify-console-policy.mjs 2>&1 | tee /tmp/vt-01-14-policy.out && grep -qE "^CONSOLE_POLICY_OK|^SKIP" /tmp/vt-01-14-policy.out`
- **跑了几轮**：2
- **第 1 轮**：三包全绿 + 脚本 SKIP；随后独立跑全量 `internal/app`（CI 同款 4 分片）发现回归：`TestCloudAgentPiRecoversFailedStepUsingOriginalSubmissionFacts/submission-uncertain` 断言「最后一条事件是 `run_failed`」，而我把 verdict / recovery_plan 写在了它之后。修复方式：两条 policy 事件改写到 `run_failed` **之前**（终态事件必须仍是最后一条可操作事件）。
- **第 2 轮（修复后）**：`ok yingce/backend/internal/agent/dramagon/console 0.014s` + `ok yingce/backend/internal/agent/dramagon/policy 0.007s` + `ok yingce/backend/internal/app 3.288s`（5 个 `TestCloudAgentPolicyVerdict*` 全 PASS）；架构门禁 `ok yingce/backend/internal/agent/architecture 0.645s`（`TestAgentWorkspaceBoundary` 零 finding）。
- **真实判据（`POLICY_E2E=1`，修复后重跑）**：`CONSOLE_POLICY_OK pass=3/3 status=completed verdict=accepted verdictEvents=1 recoveryPlans=0`，三轮 run 分别为 `agb26cd48e1db5c9848906b49ef378c684` / `agf1ec2a95d56c7f7510239b7fdf2d30f5` / `ag4745a748c9c5e7d6048c24ea09009c12`，输出存 `/tmp/vt-01-14-policy.out`。
- **判据不含随机源**：verdict 事件在成功与失败两条收尾路径上都会写，脚本只断言「事件存在 + 取值合法 + 与终态自洽」，不要求某一轮必须是某个取值，也不依赖模型调没调某个工具。

## Deviations from Plan

1. **[R2 - missing] files_modified 超出 1 个文件：`backend/internal/app/cloud_agent_pi_request.go`**。T3 的 action 要求「Assemble 供请求构建」，而装配调用点就在这个文件里（票面 files_modified 只列了 `cloud_agent_policy.go` 与 coordinator）。改动 12 行：`ctx` 参数启用、装配调用、模型配置改用 `assembled.Model`、Prompt / SystemPrompt 改用装配结果。未动 01-13 的团队分叉行，也未整理该文件。
2. **[R4 - 事件顺序] 失败终态的 policy 事件写在 `run_failed` 之前**（见批级检查第 1 轮）。语义上 `run_failed` 必须仍是最后一条可操作的终态事件。
3. **[R4 - 判据口径] E2E 默认跑平台级（无画布）run**。首次尝试用账号下第一个画布时撞上 `409 canvas_agent_busy`（同一画布上另一个执行在跑），判据不该依赖「别人有没有在跑」；需要画布时用 `POLICY_E2E_CANVAS_ID` 指定。
4. **[R4 - 接口文件不动] `Verdict` 的三态收敛方法（`State()` / `Valid()`）写在 `acceptance.go`**，同包方法，不改 `policy.go`（票面回退方案要求接口文件不动）。

## Known Stubs

（只报事实；阻碍与否的判定归 mm-gsd-verify）

- `console.Workspace` 只解析与校验（返回白名单根下的绝对路径），不创建目录——按 workspace 隔离进程工作目录仍需改 runtime 的 run-directory 机制（既有 deferred）。
- `console.Router` 的 adapter 存在性判定靠宿主注入的 `AdapterLookup`；Go 侧今天没有 adapter 注册表，缺省不判定，交给 runtime 侧注册表解析。
- 宿主只投影它有权威状态的证据（助手输出、最后一次错误、收尾）；工具参数校验失败与审批等待这两类事件宿主目前不投影，因此 E2E 里不会出现由它们触发的 needs_review。
- 恢复计划只规划不执行：宿主不因计划自动重跑。

## Deferred Issues

- **E2E 未覆盖失败分支**：三轮都是 `completed`，`recovery_plan` 分支在 E2E 中未触发（脚本在该分支出现时会断言闭集）；失败路径由具名测试 `TestCloudAgentPolicyVerdictOnFailureWithRecoveryPlan` 经宿主 `failPiRunner` 覆盖。
- **E2E 只观测到 `accepted`**：`needs_review` / `rejected` 由具名测试 `TestCloudAgentPolicyVerdictStatesAreDistinguishable`（走宿主链路）覆盖，不是靠模型行为凑出来的。
- **其它收尾路径未接 verdict**：`cloud_agent_runtime_scheduler.go` 的 completed 分支、`cloud_agent_runtime_tools.go` 的 ask_user 收尾、`cloud_agent_context_compaction.go` 的收尾压缩、`cloud_agent_interjection_pi.go` 的 `settleCloudAgentPiFinalAnswer` 仍按原样写终态——超出票面授权的两个文件范围。E2E 与具名测试覆盖的是 coordinator 收尾与 `failPiRunner`。
- **全量 `internal/app`（CI 同款 4 分片）另有 3 个音频用例失败**：`TestAudioSettlementFromStagedDelivery`、`TestMeasureCompleteAudioOrigin`、`TestResolveAudioOrderFromPersistedOutput`（前者串行重跑仍失败，断言的是音频时长 / ffmpeg 环境）。与本票无关；本票未做 pristine 基线对比（禁止 `git stash`），只按「串行重跑仍失败 + 不涉及 Agent 链路」记录事实。

## Threat Flags

- 未新增端点 / 认证路径 / 信任边界：仍走既有 `POST /api/agent/runs` 与既有 run 详情读接口。
- **新的失败面（有意）**：请求构建现在会因装配失败而报错（缺提示词 / 缺模型 / 技能或工具清单非法）。原先这些情况会静默发出空上下文；现在失败在宿主侧可见。
- **验收拒绝会改写终态**：`completeCloudAgentPiRun` 里 Acceptance 判 rejected 时本轮写 `failed`（含 `acceptance_rejected` 原因）。当前宿主投影的证据下，正常收尾不会触发 rejected（助手响应计数已由既有闸门保证），该分支由具名测试覆盖。
- 恢复计划只写事件，不触发任何重跑，不产生额外计费。

## Issues Encountered

- E2E 首次运行撞 `409 canvas_agent_busy`（见 Deviations 3）。
- 重启后端时 `pkill -f` 模式误杀了执行它的 shell（同一命令行里还含二进制路径），改为分两条命令：先只跑 `pkill`，再单独 `mv` / 启动。
- 宿主工作树里有其它子代理的 in-flight 改动（dramagon 的 `.mjs`、`deploy/`、`scripts/verify-dramagon-pi-parity.mjs` 等）；本票只逐文件 `git add` 自己的 13 个路径，未触碰、未提交它们。

## Next Phase Readiness

- **verdict / recovery_plan 事件类型**：父 run 上新增 `verdict`（`verdict` / `accepted` / `needsReview` / `reason`）与 `recovery_plan`（`action` / `maxAttempts` / `reason`），前端尚未消费。
- **宿主装配点**：`newCloudAgentRunPolicy`（`cloud_agent_policy.go`）是三实现的唯一装配入口；后续新增策略实现应从这里接，不要在调用点各造一套。
- **必需工具契约的新口径**（01-13）不受本票影响；本票没有改 `cloud_agent_action_contract.go`。
- S14 判据命令：`POLICY_E2E=1 node scripts/verify-console-policy.mjs`（前置：已启动的后端 + 受管渠道上至少一个可用模型；可用 `POLICY_E2E_MODEL` / `POLICY_E2E_CANVAS_ID` / `POLICY_E2E_TIMEOUT_MS` 指定）。
- 上下文占用（子代理自报）：约 80%。

## Self-Check: PASSED
