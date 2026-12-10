---
phase: "01"
plan: "13"
status: complete
commits: 4
duration: "42m"
requirements-completed: [REQ-07, REQ-08]
batch: "01-13"
batch-check-rounds: 2
---

## One-liner

dramagon 团队模式从「库完备、零生产调用者」接到生产：`team_run.go` 的 `RunTeam` 做成员执行编排（成员只经 `mailbox.Wait` 取任务、经 `Team.Report` 回报，无直驱入口），app 侧 `cloud_agent_team.go` 做宿主编排（`runConfig.team` → 每成员各起一次真实 run → 任务板收敛写 run 终态），S13 判据脚本连跑 3 次全过（`S13_OK pass=3/3`）；并修掉主上下文独立复验抓到的真 bug——必需工具契约在本 run 不可用时仍被留下，导致成员 run 随机失败。

## Accomplishments

- 团队模式成为可达的产品能力：带 `runConfig.team` 的 run 由宿主编排，manager 与 worker 各自独立执行（不同模型、不同工作空间），经宿主 mailbox 完成派发与回报，任务板收敛后宿主写 run 终态。
- 缺省零语义：不带团队配置的请求体与今天逐字节一致（`runConfig` / `team` 键都不出现），单会话链路逐字不变。
- S13 的 mailbox 部分有了一条可重复执行且**稳定**的命令：`TEAM_E2E=1 node scripts/verify-team-mailbox-e2e.mjs` 连跑 3 轮全过（`S13_OK pass=3/3`），每轮各起一次全新团队 run。
- 修掉既有 bug（不限于团队模式）：推导出的必需工具在本 run 不可用时不再留下契约，任何 `read_only` run 的提示词里带「短剧 + 创建/新建/建立/立」都不再随机失败。
- 「同一任务可切换 runtime」子判据按前置标 blocked：注册表只有 `dramagon` 一个可解析 key，脚本打印 `S13_RUNTIME_SWITCH_BLOCKED`，不用「同一 runtime 换 adapter」冒充。

## Task Commits

- T1+T2+T3: `2e5e06d5` feat(01-13): 团队模式 - dramagon 成员执行编排 + 宿主接线与 S13 判据脚本
- 接线点（票外文件，主上下文授权）: `46b453c7` feat(01-13): 团队模式 - startCloudAgentPi 团队分叉（主上下文授权的接线点）
- 判据稳定性: `cec0e0a9` fix(01-13): 团队判据 - S13 脚本改连跑 3 次（单次通过不算判据）
- 根因修复（票外文件，主上下文授权）: `cab61c00` fix(01-13): 团队判据 - 必需工具在本 run 不可用时不设契约（消除随机失败）

## Files

- created: `backend/internal/agent/dramagon/team_run.go`、`backend/internal/agent/dramagon/team_run_test.go`、`backend/internal/app/cloud_agent_team.go`、`backend/internal/app/cloud_agent_team_test.go`、`scripts/verify-team-mailbox-e2e.mjs`
- modified（票内）: `backend/internal/agent/dramagon/team.go`（生产入口说明改为真实接线点）、`backend/internal/app/cloud_agent_run_config.go`（`Team` 字段 + 团队校验）、`scripts/verify-team-mailbox-e2e.mjs`（连跑 3 次）
- modified（**票外，主上下文授权**）: `backend/internal/app/cloud_agent_pi_coordinator.go`（6 行团队分叉）、`backend/internal/app/cloud_agent_action_contract.go`（新增 `cloudAgentActionContractForRun`）、`backend/internal/app/cloud_agent.go`（建 run 链路按可用性收口契约）、`backend/internal/app/cloud_agent_action_contract_test.go`（具名测试）

## 批级检查（整批一次）

- **批级检查命令**：`go -C backend test -count=1 -v -run 'TestTeamRun|TestMailbox|TestCloudAgentTeam' ./internal/agent/dramagon/ ./internal/app/ 2>&1 | tee /tmp/vt-01-13-batch.out && grep -q "^ok " /tmp/vt-01-13-batch.out && node scripts/verify-team-mailbox-e2e.mjs 2>&1 | tee /tmp/vt-01-13-s13.out && grep -qE "^S13_OK|^SKIP" /tmp/vt-01-13-s13.out`
- **跑了几轮**：2
- **这一轮修了什么**：第 1 轮（修复前）通过，但主上下文独立复验 `TEAM_E2E=1` 失败（成员 worker run 被判「用户要求的实际操作尚未完成」）；定位根因后一次修完（契约可用性收口 + 判据改连跑 3 次），第 2 轮通过：`ok dramagon 0.669s` + `ok app 4.468s`（33 PASS / 0 FAIL，含新增具名测试），脚本 `SKIP`。
- **真实判据（`TEAM_E2E=1`，修复后）**：`S13_OK pass=3/3 status=completed board=1 messages=8 parkedWaiters=0 runtimeSwitch=blocked`，三轮 run 分别为 `ag9cfe6e214bfa5bb61ed8444a4cf56854` / `agf0f1e7c880db102d9b5506ee4a54ff6b` / `ag87f9b4fe896e4a5298f5137ae9449197`，完整输出存 `/tmp/vt-01-13-s13-3pass.out`。

## Deviations from Plan

- **[R2 - missing] files_modified 超出 1 个文件：`backend/internal/app/cloud_agent_pi_coordinator.go`**（主上下文授权的接线点，commit `46b453c7`）。生产建 run 的唯一漏斗是 `startCloudAgentPi`，团队 run 必须在这里分叉才覆盖 create / replay / recovery / resume 全部入口。改动只有顶部 6 行；缺省 / nil repo / 终态 run 一律返回 false，行为与今天逐字一致。
- **[R2 - missing] files_modified 超出 3 个文件：`cloud_agent_action_contract.go`、`cloud_agent.go`、`cloud_agent_action_contract_test.go`**（主上下文授权修既有 bug，commit `cab61c00`）。
  - **根因（实测证据）**：失败的是 worker 成员 run `agfde3d5db150c1d7bbb64bebbbc8507b8`（`permissionMode=read_only`、`canvasId=''`、`contextScope=None`），落库 `actionContract={'requiredTool': 'drama_project_create', 'label': '创建短剧作品'}`。触发提示词是**成员 run 的 prompt**，其「任务说明」是 manager 模型的输出：`趁现在灵感正盛，正是构思短剧开局的绝佳契机，请立刻着手搭起最抓人的那一幕。` —— 含「短剧」且 `strings.ContainsAny(text, "创建新建建立")` 命中「**立**」（来自「立刻」），于是 `cloudAgentActionContractDirectDramaCreate` 推导出 `RequiredTool = drama_project_create`。该工具是 `KindWrite + RequiresWorkspace`，`read_only` 下不进工具集（`cloudAgentToolAllowed` 为 false），模型永远调不到；`cloud_agent_pi_coordinator.go:567` 的收尾闸在模型没调用时把整轮判失败 → **成败取决于模型输出里有没有碰巧出现那几个字，是随机不是判据**。
  - **修复选择：契约被清掉（不设契约），不是创建时快速失败。** 理由：推导是关键词级的（一句只提到「短剧」的话也会命中），在 `read_only` 下直接拒掉整轮会打断大量合法的只读请求；工具确实可用时契约原样保留，必需工具治理不变。判定口径与发给模型的工具集同源（`cloudAgentToolAllowed` → `cloudAgentToolScope` → `agenttool.Policy.Allowed`），「不可用」= 「模型这一轮拿不到这个工具」。收口放在建 run 链路里 `DramaLinked` 等服务端推导值齐备之后；幂等指纹沿用早期推导值，既有重放语义不变。
  - **具名测试**：`TestCloudAgentActionContractClearedWhenRequiredToolUnavailable`（含反例前置：同一提示词在可写 run 上契约必须保留）。
- **[R4 - 判据口径变更] S13 判据由单次改为连跑 3 次**（commit `cec0e0a9`，主上下文要求）。末行改为 `S13_OK pass=3/3` / `S13_FAIL pass=N/3`；每轮各起一次全新团队 run；runtime 切换分支同样连跑 3 次。提示词**未改**（仍含「短剧」），不靠改提示词藏 bug。
- **[R2 - missing] 团队成员数安全上限 + 成员工作空间白名单校验**（`cloud_agent_run_config.go`，files_modified 内）。成员 workspace 沿用任务级白名单校验；成员数上限 8 是防止一次请求起无界个执行的安全边界，产品侧成员数决策仍在 CONTEXT deferred。
- **[R4 - 文档引用错位]** PLAN 的 T1/T3 把研究依据写成「`.planning/01-RESEARCH.md` §摘要 7（Orca MessageWake 共享 batch + 三值结果）」，实际 §摘要 7 是 Orca 进程治理；MessageWake 形态的依据在 `mailbox.go` 顶部注释与 `01-CONTEXT.md` specifics。实现按 `mailbox.go` 既有形态走，未重做调研。
- **[R1 - bug]** 我自己的用例 `TestCloudAgentTeamCoordinatorRoutesTeamRun` 复用了固定幂等键撞键，改为独立幂等键（`cloud_agent_team_test.go`）。
- **成员执行走平台级（无画布）run**（既定路线内的实现选择）：画布上的 `cloud_agent` run 互斥（`repository.requireExclusiveCanvasAgent`），成员 run 与父 run 并存会被 `CanvasAgentBusyError` 拒绝；因此成员请求 `CanvasID=""`、`ContextScope` / `FocusNodeIDs` / `PageContext` 清空，仍复用既有 run 链路与既有唤醒信号（D-17）。

## Known Stubs

（只报事实；阻碍与否的判定归 mm-gsd-verify）

- `backend/internal/app/cloud_agent_team.go` — 成员执行固定为平台级无画布 run：第一版团队成员不能读写画布（范围，不是空值占位）。
- `backend/internal/agent/dramagon/team_run.go` — manager 只向登记顺序里的第一个 worker 派发一条任务；其余 worker / peer 只观察任务板广播。
- `backend/internal/app/cloud_agent_team.go` — 宿主在 manager 执行返回后代它调用 `Team.Assign`（成员之间仍只经 mailbox）；第一版没有给 agent 暴露「派发/回报」工具；`cloudAgentTeamMemberRunner` 是包级变量（测试注入点），生产指向真实 run 链路；成员模型步数上限 4、整轮上限 15 分钟。
- `backend/internal/app/cloud_agent_team.go` — 进程重启后已启动过团队编排的 run 不重跑，直接写失败终态（避免重复执行与重复计费）。

## Deferred Issues

- **「同一任务可切换 runtime」子判据 blocked**：注册表（`backend/internal/agent/runtime/runtime.go` 的 `runtimeRegistry`）只有 `dramagon` 一个可解析 key。前置是登记第二个可解析 runtime key；脚本已备好切换分支（登记后自动连跑 3 次并打印 `S13_RUNTIME_SWITCH_OK`）。
- **修复前已创建的 run 不追溯**：契约收口发生在建 run 链路，修复前落库、仍在飞的 run 仍带着不可满足的契约，会在收尾闸被判失败。收尾闸（`cloud_agent_pi_coordinator.go:561-567` / `cloud_agent_runtime_scheduler.go:370-375`）本轮未加同款可用性兜底——超出本次授权的两个文件范围，需要时另开票。
- **团队模式 UI / 多 worker 并行派发 / 进程重启后续跑 / 成员读写画布**：CONTEXT deferred 已挂团队模式 UI 与「第一版 Agent 数量上限与角色配置」；续跑需要团队编排状态落盘；成员读写画布需要专门的画布并发模型。
- **其它子代理的 in-flight 改动**：验证期间 `internal/auth/host.go`、`internal/app/storage_adapters.go`、`internal/app/resource_test.go` 短暂让 `internal/app` 测试无法编译（非本票文件，本票未触碰），随后自行恢复。

## Threat Flags

- 未新增端点 / 认证路径 / 信任边界：`runConfig.team` 走既有 `POST /api/agent/runs`（handler `DisallowUnknownFields` 下的请求体扩展）。
- **新的资源放大面**：一次用户请求现在可以起多个真实模型执行。已有护栏：成员数上限 8、成员模型步数上限 4、整轮 15 分钟收敛上限、既有任务创建限流与积分预算（成员 run 沿用父 run 的 `budget`）。
- **契约收口缩小了失败面**：必需工具不可用时不再留契约，等于把「模型调不到工具 → 整轮判失败」改成「模型按现有工具集正常收尾」。工具可用时的必需工具治理不变。

## Issues Encountered

- 独立复验失败（随机失败）→ 根因见 Deviations 第二条；修后连跑 3 轮全过。
- 环境修复（admin API，非代码）：受管渠道 `CHANNEL_000001` 原本只有 `glm-5`，S13 要求两成员不同模型 → 启用并配置 `MODEL_000005`（`Qwen3.6-35B`，text / chat-completion / fixed_request 1000），停用上游 500 的 `MODEL_000012`（`qwen3.5-35b-a3b-uncensored`）。数据目录 `.local/verify-fresh-data`。
- 重启后端时 `pkill -f` 模式两次误杀了执行它的 shell（命令行里含同名字符串），随后改用先 `mv` 再 `docker exec -d` 启动；后端当前运行的是含本票全部改动的二进制。

## Next Phase Readiness

- **01-14 会接手 `cloud_agent_pi_coordinator.go`**：本票只在该文件 `startCloudAgentPi` 顶部加了 6 行团队分叉，未整理其它内容。
- **必需工具契约的新口径**：`cloudAgentActionContractForRun` 按 `cloudAgentToolAllowed` 判定可用性；后续任何新增契约推导都必须走这个收口，否则会重新引入随机失败。
- 父 run 上的团队事件类型：`team_started` / `team_member_started` / `team_member_finished` / `team_message` / `team_completed`（前端尚未消费）。
- S13 判据命令：`TEAM_E2E=1 node scripts/verify-team-mailbox-e2e.mjs`（前置：受管渠道上至少两个可用模型；可用 `TEAM_E2E_MANAGER_MODEL` / `TEAM_E2E_WORKER_MODEL` 指定；单轮超时 `TEAM_E2E_TIMEOUT_MS`）。
- 上下文占用（子代理自报）：约 72%。

## Self-Check: PASSED
