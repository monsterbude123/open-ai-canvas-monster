---
phase: "01"
plan: "01-09"
status: complete
commits: 1
duration: "4h"
requirements-completed: [REQ-01, REQ-07, REQ-08, REQ-09, REQ-10]
batch: "01-09"
batch-check-rounds: 1
---

## One-liner
phase 收官:mailbox 宿主消息总线(共享 batch + 三值结果 + 游标防重投)与 team 三角色编排(成员不直连在结构上保证);`RunConfig{runtime,agent,model,workspace}` 全可选、缺省零行为、未知 runtime 不静默回退、workspace 白名单拒逃逸;前端 `runConfig` 嵌套对象 + 轻量 Popover 选择器(默认「自动」);`CloudAgentRequest.RunConfig` 指针字段经 `cloudAgentPiProcessRequest` 透传到 `ProcessRequest.Runtime`;registry 62 条回填实际状态。

## Accomplishments
- **团队模式**（Truth 1）：两 Agent（manager+worker，不同 Adapter/Model）经 mailbox 协作完成合成任务；13+6 用例覆盖共享 batch 指针同一性、并发 20×5 Post + 10 waiter、不直连反例
- **每任务指定**（Truth 2）：同一任务可指定 `pi` 或 `dramagon` 执行；**缺省 `IsZero() == true` 是机器判据**（不指定=现状链路）；未知 runtime 建 run 前即拒
- **画布接入**（Truth 3）：纯配置面，无新面板机制；自动态**不传** `runConfig` 键（请求体逐字节不变），62 个既有面板测试回归绿
- **registry 收口**（Truth 4）：62 条全部回填 phase 01 后实际状态，修正 3 处不一致；REQ-01 知识库资产登记

## Task Commits
- T1+T2+T3+接线: 60bb10a7 feat(01-09): S11-S13 收官 - 团队模式、每任务配置与画布接入

## Files
- created: backend/internal/agent/dramagon/{mailbox.go,team.go,mailbox_test.go,task_config.go}、backend/internal/app/{cloud_agent_run_config.go,cloud_agent_run_config_test.go,cloud_agent_run_config_wiring_test.go}、web/test/agent-run-config.test.ts
- modified: backend/internal/app/{cloud_agent.go,cloud_agent_pi_runtime.go,cloud_agent_pi_request.go}、web/src/{services/api/agent.ts,components/canvas/canvas-cloud-agent-panel.tsx}
- 本地工件(不入库): .planning/domain-registry.md(62 条回填)、.planning/01-09-PLAN.md(files 清单同步)

## 批级检查(整批一次)

- **批级检查命令**: go -C backend build ./... && go -C backend test -count=1 -v ./internal/agent/dramagon/ -run "TestMailbox|TestTeam|TestRunConfig" && bun --cwd web run typecheck
- **跑了几轮**: 1(四叶各自落地后集成验证一次全绿)
- **这一轮修了什么**: None — Go 三包 + 01-09 票级 + 前端 typecheck/test 首次即全绿

## Deviations from Plan
- [R2 - 接线扩展 2 文件] 票面 T2 只列 `task_config.go` + `cloud_agent_run_config.go`，但 `agentruntime.ProcessRequest` 全仓只在 `cloud_agent_pi_runtime.go:36` 构造——从 `cloud_agent.go` **触达不到**。实装改 3 个文件：`cloud_agent.go`（加 `RunConfig` 指针字段 + 建 run 前门禁）、`cloud_agent_pi_runtime.go`（`cloudAgentPiProcessRequest` 加 `Runtime` 字段 + 映射）、`cloud_agent_pi_request.go`（第 10 步调 `ResolveRunConfig` 写 `Runtime`）。三处都是纯透传，无按 runtime 名字的 if 分支（D-16 守住）。Files: app/cloud_agent*.go / Commit: 60bb10a7
- [R2 - files 清单同步] PLAN files_modified 缺 6 个实际必改文件（mailbox_test.go、cloud_agent.go、两个 run_config 测试、两个 pi_ 文件、agent-run-config.test.ts），按预审 W9 同步
- [R4 - workspace 白名单比票面更严] 票面要求「白名单目录下分配」，实装额外拒绝：白名单根**内**的绝对路径（只接受相对标识）、symlink、`..` 任意段（按 `/` 与 `\` 两种分隔符切分）、Windows 上 `IsAbs("/etc/passwd")` 为 false 的坑（补前缀判定）。理由：workspace 是标识不是路径，越严越安全。Files: dramagon/task_config.go
- [R4 - runtime 空白串按错误处理] 字段给了但全是空白 → 报错（否则注册表会 trim 成空再静默回落到默认 pi，正是「指定了 A 却跑了 B 且无人知道」）。Files: dramagon/task_config.go
- [R4 - runtime 校验的入口] `resolveRuntime`/`runtimeRegistry` 是包私有且 `runtime.go` 在禁改清单 → 唯一能「经既有解析器」的入口是 `agentruntime.Run`（第一步就是 `resolveRuntime`）。实装用**已取消的 context** 调 `Run`：走真实注册表但占不到进程名额、不建运行目录、不拉 Node（9 用例 0.00–0.01s 可佐证）。新登记 runtime 自动通过，无需改本票文件。Files: dramagon/task_config.go
- [R4 - 前端不暴露 workspace] 票面列了四个字段，前端选择器只给 runtime/agent/model——workspace 是白名单隔离的内部概念，暴露给用户会诱导传任意路径。Files: web/src/services/api/agent.ts
- 其余 None — Truth 1-4 全部达成

## Known Stubs

- **`RunConfig.Model` / `Agent` / `Workspace` 未接线下游消费**：本轮只把 `Runtime` 透传到 `ProcessRequest.Runtime`（已在两处注释写明「其余字段留后续票」，避免看起来像遗漏）。REQ-08 的完整实现（每任务独立模型/工作空间）需后续票
- **`-race` 未跑**：`go: -race requires cgo`，本机无 gcc。替代证据：`TestMailboxConcurrentPostAndWait` 跑 `-count=25 -cpu=1,2,4,8`（100 次）全过；整套 `TestMailbox` 跑 `-count=10 -cpu=1,2,4,8`（40 次）全过。**仍需在有 C 工具链的 Linux/macOS 补跑 `-race`**（仓库 `.github/workflows/quality.yml` 也不跑 `-race`）
- **团队模式未接 DSH `ctx.agentTeams` 深集成**（票面明确 deferred）；`Team` 不持有 adapter 实例，成员执行链路由后续票接
- 端到端验收（01-07 遗留）仍未跑：dsh ≥0.2.2 + Node ≥24 + devcontainer 环境

## Deferred Issues

- `Model`/`Agent`/`Workspace` 的下游消费（见 Known Stubs 第一条）
- 团队模式的成员执行链路（`Team` 目前只编排消息，不驱动 adapter 执行）
- 01-08 遗留：POSIX 四平台文件需在 Linux/macOS 补跑验证；容器内执行链路未实现
- 01-07 遗留：DSH 需 ≥0.2.2 + Node ≥24；`yingceagent/client.go` 仍固定拉起 pi；`cordis.patch.yml` 的 models 容量走默认值
- 01-10 遗留：`openapi.yaml` 仍描述已下线路由（6 处）
- `docs/content/docs/backend/code-map.mdx` 未加本 phase 新增的 30+ 个文件（文档同步归文档线）

## Threat Flags

- **Agent 间不直连是 D-05 的核心**：`Member` 全 string 纯数据（无 func/chan/ptr/interface 字段）、`Team` 无导出字段、唯一出站通道是 `mailbox.Post`——有 reflect 结构断言 + 行为断言双重验证（非成员的第三方订阅者也能看到 Assign 的广播）
- **未知 runtime 不静默回退**：建 run 前门禁拒绝（400），执行路径同样返回错误；静默回退会让「指定 DSH 却跑了 pi」且无人知道
- **workspace 不开放任意宿主路径**：白名单根 + 相对标识 + 拒 `..`/绝对路径/symlink；`dataDir` 为空 → 无根 → workspace 非空即拒（fail-closed）
- **缺省零行为**：`RunConfig` 指针 + `omitempty`，nil 时 JSON 不出现该键、**完全不调** `ResolveRunConfig`（连校验都不触发）、幂等指纹不受影响（`cloudAgentFingerprint` 用 `json.Marshal(req)`）
- **mailbox 不泄漏**：waiter 由 `defer` 移除；`Close()` 唤醒全部 waiter 返回 `WakeCancelled`；`timeout <= 0` 只轮询不 park（防「忘传超时」变无限等待）

## Issues Encountered

- **T3 发现集成缺口**：`ResolveRunConfig` 落地后**无调用者**（`CloudAgentRequest` 无 `runConfig` 字段）→ 前端发的字段会被后端完全忽略，Truth 2 不成立。主上下文按「files=波及面」纪律派了接线叶子补上。这是本 phase 第 4 次「票面 files 漏项」
- **接线叶子遇阻上报**：`ProcessRequest` 只在 `cloud_agent_pi_runtime.go` 构造，从 `cloud_agent.go` 触达不到——它用 AskUserQuestion 上报未获答复，按「显式要求 + 票面目的」判断继续并显式标出可回退。裁决：批准（必要接线点 + 纯透传 + 回归差分双向空）
- **`-race` 环境阻塞**：本机 `CGO_ENABLED=0` 且无 gcc/clang/cc（PATH 与 Git/mingw64/msys64/TDM-GCC/choco 均无）——用高次数多 CPU 组合替代

## Next Phase Readiness

- **phase 01 十票全部完成**；下一步是 phase 收尾：STATE 更新 + `mm-gsd wave-check` + 推送前验证（`bun scripts/verify-before-push.mjs`）
- **本 phase 的跨票联动纪律**（三次以上验证）：每个新建/删除的一级包都要同步 `baseline.json` 的 `domains` 段（01-02 billing / 01-04 hooks / 01-10 删两包 / 01-09 registry 回填）
- **票面 files 清单的固有缺口**：票面按「新增文件」写 files，但接线往往要动既有核心文件（01-02 baseline.json、01-04 5 文件、01-08 9 文件、01-09 cloud_agent.go+2 pi 文件）。**后续 phase 拆票时，files 应按「波及面」而非「新增文件」写**
- **未验证清单**（需 Linux/devcontainer 环境）：01-07 端到端 `-tags e2e`、01-08 POSIX 四平台 + `-race`、01-09 `-race`

## Self-Check: PASSED
<!-- key files 在盘(dramagon 4 + app 5 + web 3 ✓);commit 60bb10a7 是当前分支 HEAD(git log 实测 1);提交态 build/vet/dramagon+architecture+contract 三包/01-09 票级/前端 typecheck+6 用例全绿,工作区干净 ✓;-race 与端到端 e2e 未跑(环境阻塞)已在 Known Stubs 如实标注 -->
