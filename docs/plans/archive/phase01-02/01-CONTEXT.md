**Gathered:** 2026-12-02
**Status:** Ready for planning

> 修订记录：2026-12-02 第二轮自审（按 mm-gsd-discuss「需求全量落盘 + 深挖来源前缀 + D-NN 可逆性」重审全量诉求）。补落 REQ-11/12/13，补 D-14~D-17，修订 D-02/D-05 与 deferred 的事件流口径。2026-12-03 补 D-18（单 phase 全覆盖，S0 为第一批票）与 `<sequencing>` 节（阶段顺序推导，依据编号 F1–F13）；同日向 monsterbude123/mm-gsd-core 提交 issue #37（缺「阶段顺序推导」层）。**确认门已过（用户 2026-12-03 确认）。** 2026-12-05 第二波：S13 行加 01-13，新增 S14–S18 五行点名 01-14~01-18（判据原文照抄 S3/S13 与 01-VERIFICATION 人工项 H1/H2/H3，不 rewrite）。

<domain>
本 phase 的领域边界：**影策的重构 —— 核心能力收敛 + 切面化 + Agent 运行时重构**。

做：
- 核心能力边界划定（任务管理 + 资产管理为 core，其余为可插拔面）
- 计费从「横跨所有域的底座」降级为可插拔 AOP 切面，并确立切面作为全局统一的模块化手段
- 用户/账号/认证降级为可插拔插件
- 积分等横切能力做可插拔挂件
- 自研 Dramagon Agent Runtime（统一契约 + 操作台 + 多厂商 CLI 聚合 + 团队模式 + 容器执行），以 DSH 为初始核心运行时
- Deploy 选项（部署档位）机制：决定「有什么」
- 前端沿用现有画布体系，自研运行时在底层接入，支持按项目切换

不做（见 deferred）：前端路由裁剪与画布重构、CLI 间直接通信协议、影策对外 SSE 的完整 Journal 语义、团队模式 UI、自研 Agent 的具体形态。
</domain>

<decisions>
- [D-01] reversible — 后端保持 Go；「桥」= Node 侧独立进程内的 Dramagon runtime，复用现有 `StartBridge`/`Bridge`/`ProcessRequest`/`ReadOutput` 合同作为语言无关契约投影。协议层 5 个符号（`backend/internal/agent/runtime/`）重写，治理层 3 个符号（`app/cloud_agent_pi_{model,bridge,event}.go`）零改动
- [D-02] reversible — Dramagon runtime 以 DSH 为初始核心运行时，**不自研 agent loop**。内部四层：`adapters/`（厂商差异全在这层：ACP / TUI-终端字节流 / 原生 SDK / 自研）/ `contract/`（自研：事件流、工具、会话 handle、fence）/ `console/`（自研：进程治理、工作空间、并发、路由、预算、团队编排）/ `policy/`（自研：上下文装配、验收、恢复）。复用 DSH 的 `ctx.agents`/`ctx.agentLoop`/`ctx.sessions`/`ctx.tools`/`ctx.agentTeams`/`ctx.subagents`/`ctx.llm`；pi 降级为后续 adapter
- [D-03] reversible — DSH 的模型流量走影策系统渠道代理（`/api/ai/system/:channelId/*path` 原样转发，对 OpenAI 兼容端点透明），DSH 用 `dsh-llm-pi-ai` 的 `api: openai-completions` provider 指向它，**不写 DSH provider 插件**。需给系统渠道代理补一条 API Key 鉴权通道（现仅认 session cookie）
- [D-04] reversible — 影策自有工具走 MCP（把工具执行面包成 MCP server），保留 DSH 自带的 bash/文件等原生工具。工具审批/权限/计费/画布写入在影策 MCP server 侧统一治理，与现有 `executeCloudAgentRuntimeTool` 同一套执行面
- [D-05] reversible — 团队模式由**宿主编排**，Agent 之间不直接互调：一个场景（影策项目/画布/任务）内的多个 Agent 经 Dramagon 的 mailbox 消息总线协作，角色分 manager/worker/peer，每个 worker 独立 worktree + 独立容器 + 独立 CLI + 独立模型。共享任务板复用 DSH 的 `ctx.agentTeams`；mailbox 消息总线取 Orca 的共享 batch + 三值结果形态（`MessageWake` + `kept|gone|unknown`）；影策自研 Agent 将来以 in-process subagent 形式挂入（照 DSH `subagent-spawn-in-process` 模式）
- [D-06] reversible — 容器化执行第一版就支持。接口照搬 Orca 的 `EnvironmentProviderDriver`（create/resume/suspend/destroy/status + capability 标志位 + 封闭错误码 + 不透明 driverState），实现 docker driver：create=`docker run -d`、resume=`docker start`、suspend=`docker stop`、destroy=`docker rm -f`（幂等）、status=`docker inspect`。必须同时 `--init` 或 Go 侧 `prctl(PR_SET_CHILD_SUBREAPER,1)`，否则容器内进程变僵尸
- [D-07] reversible — 计费是可插拔 AOP 切面，不是横跨所有域的底座。已有 seam 直接复用：`taskBillingLifecycle`（`app/task_terminal.go:32`）提升到独立包（如 `internal/billing`），Noop 实现为默认。计费调用点只有 3 处（`taskBillingOrder` ×2、`ReserveProxyBillingWithBody` ×1），`MaxCharge` 校验在 Noop 下自动跳过，调用点零改动
- [D-08] reversible — 计费切面里「必须保留」的部分：模型定价倍率（`CreditPolicy.DefaultMultiplierBPS`/`ModelMultiplierBPS`）、注册赠金与邀请返利（`ensureSignupBonus`/`bindReferral`/`grantReferralCommission`）、单位常量 `CreditScale`。理由：这些是「发钱」与「定价」，与「是否扣费」正交，用既有 `FeatureCredits` 开关独立门控，不进切面
- [D-09] reversible — core 能力边界 = 任务管理（`CreateTask`/`taskWorkerCoordinator`/`processClaimedTask`/`taskRouteExecutor.execute`/`taskTerminalCoordinator`/`taskLifecycleCoordinator`/`repo.ClaimNextTask`/`RenewTaskLease`/`ReleaseTaskLease`/`model.RouteAttempt`）+ 资产管理（`assets.ResolveAccess`/`CollectDocumentResourceReferences`/`deleteUserAssetWithResources`/三个资源 worker/`storage.PutOSSObject`）。用户/认证通过既有 `auth.Host` interface（`auth/host.go:17`，含 `nopHost`）降级为可插拔，但 `model.User`/`AuthSession`/`UserGroup`、`app.Service.RequireAdmin`、`skills.Service.RequireSkillAccess`、`handler.currentUser` 留在 core
- [D-10] reversible — Deploy 选项分两层：部署期 profile（决定「有什么」，构建/部署时定）+ 运行期 `feature_availability`（决定「给不给用」，admin 运行时可临时关）。现有 14 个 feature flag 一个不删，降级为运行期第二道闸。**前端显隐与后端装配读同一份 profile 标记，不另设第二套开关来源**
- [D-11] reversible — 新边界规则写成机器门禁，不写进提示词：加进 `backend/internal/agent/architecture/ast.go` + `baseline.json`（该基线已为 7 个 `untyped_protocol_map` 字段开了 allowance，注释明写 "migrate ... in the bridge refactor"，正是本次重构的位置）
- [D-12] reversible — 进程治理不自研轮子，用现成件：Go `os/exec` + `syscall.SysProcAttr{Setpgid:true}`（POSIX）/ `golang.org/x/sys/windows` + `taskkill /t /f`（Windows）；容器用 `docker` CLI 或官方 client。**自研的只有「不变量清单」**（不是轮子，是事故清单）：PID 不是身份（必须 pid+startTime+resolution+pgid 四元组）、读失败 ≠ 进程不存在（只有 ESRCH 算死）、重启后旧身份全废（bootId）、杀前先确认身份匹配，宁可 refused 也不误杀
- [D-13] reversible — 前端 UI 沿用现有画布体系不动，自研运行时只在底层接入；按项目切换 Agent 运行实现的能力通过「每任务指定 Agent + 模型 + 工作空间」的配置面提供，不新建画布 UI 机制
- [D-14] reversible — 最小改动是硬约束，不是风格偏好。优先复用仓库已有的 seam、接口与合同（`auth.Host`/`taskBillingLifecycle`/`platform.Host`/`agentruntime.Bridge`/`internal/agent/tool/policy.go`），新抽象只在无既有实现可复用时引入。参考实现（Orca / DSH / 既有探索）取其**不变量与接口形状**，结合本仓代码现状调整，不照搬其 UI、Electron 绑定与目录结构
- [D-15] reversible — 切面是全局统一的模块化手段，不限于计费。计费是第一个切面；存储、鉴权、通知、限流等适配类场景按同一形态接入（接口 + Noop 默认实现 + 宿主装配点），避免为每个场景各造一套机制
- [D-16] reversible — 「核心运行环境切换」= 每任务 / 每项目在配置面指定 runtime 实现（DSH / pi / 后续 CLI adapter），由 Dramagon runtime 的 adapter 注册表解析，不在代码里按 runtime 名字分支。切换粒度与「每任务指定 Agent + 模型 + 工作空间」（REQ-08）共用同一份配置形状
- [D-17] reversible — 唤醒机制分两侧：影策侧由既有任务队列驱动（`taskWorkerCoordinator` 的 2s ticker + 唤醒信号 + 租约；`acquireAgentProcess` 已有 `processGate.wake` 唤醒等待者），不新造调度；CLI 侧沿用 Orca 的 kept 声明与事件驱动语义（未答请求即「有活」，daemon 不 idle-stop 它），落进 Dramagon 的 contract 层
- [D-18] reversible — 本 phase 一次性覆盖 `<sequencing>` 全部 14 个阶段（S0–S13），不拆多 phase；S0（边界登记）作为**第一批票**先于一切改造票交付，用其门禁与归属表充当后续所有票的验收判据。phase 内按 sequencing 的关键路径分波，批次边界由 plan 按「同波零文件重叠」落成票间的 `depends_on`/`wave`
</decisions>

<specifics>
- **参考实现（本地已就位）**：
  - DSH 源码 + 代码知识库：`<workspace>/GitHub/deepseek-ai/deepseek-harness` @ `841f76d3c5`；知识库 `<workspace>/github-kownledge-helper/manifest.json`（`deepseek-ai/deepseek-harness`）；本机 `dsh` CLI 0.2.2-rc.1 已装；`dsh --profile headless --json` 可输出 NDJSON 运行事件
  - Orca 源码 + CodeGraph 索引：`<workspace>/GitHub/stablyai/orca`（35,206 文件 / 602K 节点 / 1.19M 边；索引自中断构建续成，部分 caller 边缺失，结论以源码为准）
  - 既有探索：`<workspace>/ai-collaborate/ai-short-studio-monster-2`（`src/lib/agents/runtime/` 的 contract/events/registry/policy + `mcp/` 多进程托管）
- **用户提供的调研文档**：`C:\Users\<user>\.minimax\sessions\mvs_433d5c7a71ce4c529a3b9e3414c8ef75\workspace\agent-scaffold-blueprint.md`（四层模型：接入层 MCP / 能力层 SKILL.md / 编排层 Harness·Runtime「不要自研 loop」/ 策略层 上下文装配·验收·恢复 ← 护城河）
- **DSH 关键事实**：`packages/core/` 8 包（ctx.sessions / ctx.systemPrompt / ctx.tools / ctx.agents / ctx.agentLoop / ctx.agentDefaultModel / scope）；`packages/bundle/` 6 个 profile（`dsh --profile <name>`，`--patch` 可叠加，`--dump-config` 可预览）；`packages/preset/` 能力修订；`packages/team/agent-team`（`ctx.agentTeams` 共享任务板）；`packages/subagent/`（含 `subagent-claude-code`/`subagent-codex`/`subagent-dsh-sdk`/`subagent-spawn-in-process`）；`dsh-llm-pi-ai` 支持 `api: openai-completions`；`packages/boot/app-boot` 的 fail-loud 语义与全局必需清单（`agent-loop`/`tool-registry-native`/`webserver`/`connection`/`acp`/`sdk-jsonrpc-server`）
- **Orca 关键事实**：`src/packages/process-host/`（零运行时依赖，26 模块）；`POSIX_PROVIDER_SUPERVISOR_SCRIPT`（owner 死亡检测 + 优雅阶梯四常量 + spawn 失败结构化 stderr 标记）；PID 复用四层防线；`PhysicalExitTracker`（物理退出 ≠ 发了 kill ≠ stdout EOF）；`SessionTerminationController`（同步抢占 + in-flight 单例 + gaveUp 态）；`src/main/daemon/AGENTS.md` 七条陷阱（尤其 #1 不确定≠死、#3 rename 不 unlink+link）；`AcpDialect` 全可选钩子 + `GENERIC_ACP_DIALECT` 兜底；`AcpLaunchSpec`；`StructuredAgentRegistry` 声明↔实现一致性校验；Journal（cursor + fence + tombstone + 有界负载三态）；`ACP_RELAY_KEEP` kept 声明表；`MessageWake` 共享 batch + 三值结果；`EnvironmentProviderDriver`；`ProviderRelayRunLiveness` 三值 kept/gone/unknown；`TUI_AGENT_CONFIG_SOURCE`（厂商怪癖=配置表，45 家）
- **影策现状关键事实**：`internal/agent/runtime/runtime.go:29-52`（`Bridge` 3 handler / `ProcessRequest` 17 字段）；`:163` `StartBridge`（`/model` `/tool` `/event` 三端点 + 32 字节随机 token）；`:204` `ReadOutput`（只认 `runtime_error`/`bridge_error`/`settled`）；`:345` `acquireAgentProcess`（已有 `processGate.wake` 唤醒信号 + `YINGCE_AGENT_MAX_QUEUE` 队列上限）；`app/cloud_agent_pi_runtime.go:35` `runCloudAgentPi`（唯一 runtime 分叉点）；`app/cloud_agent_pi_bridge.go:566` `cloudAgentPiEvent`（8 类事件）；`app/finance.go:495` `taskBillingOrder`（已有 `FeatureEnabled` Noop 模板）；`app/finance.go:1089-1106` 五个薄委托；`auth/host.go:17` `auth.Host` + `:31` `nopHost`；`platform/host.go:14` `platform.Host`；`internal/agent/architecture/baseline.json:4-10` 已为 bridge refactor 预留 allowance；`handler/auth.go:270` 系统渠道代理（path 与 body 原样转发，仅认 session cookie）
- **本 phase 的事实基线**（用户 2026-12-02 明确要求「这个项目的实际情况是怎样的，你也要告诉我」）。下列编号 F1–F13 是 `<sequencing>` 节的顺序依据引用源：
  - **F1** 影策已有 3 个可复用的 Go interface seam：`auth.Host`（`auth/host.go:17`，11 方法 + `nopHost` at `:31`）、`taskBillingLifecycle`（`app/task_terminal.go:32`，4 方法）、`platform.Host`（`platform/host.go:14`）
  - **F2** `feature_availability` 14 个开关已实现，含 `FeatureCredits` 的 Noop 模板（`app/finance.go:496-501`）
  - **F3** 计费调用点只有 3 处（`taskBillingOrder` ×2、`ReserveProxyBillingWithBody` ×1）；`MaxCharge` 校验在 `billingOrder == nil` 时自动跳过（`task_creation.go:235`）
  - **F4** `RequireFeature` **不减任何构建产物** —— 只挡渲染，动态 `import()` 已在构建期登记为 chunk
  - **F5** 前端真摇树**必须 gate import 站点**（`workspace-route-modules.ts`）；只 gate `router.tsx` 无效（实测 tasks chunk 仍在）
  - **F6** Go linker 已裁不可达代码 → 编译期裁剪省不了体积（实测裁掉整域仅省 86 KB）
  - **F7** `internal/app` 是 876 文件单包；`CreditAccount` 被包外 71 文件引用、`DramaProduction` 38 处 → Go 侧裁「类型」不可行
  - **F8** 技能库 `RequireSkillAccess` 被 10 个 cloud_agent 文件用；插件中心 `pluginRuntime` 即 provider 协议层 → 两者**不可裁**
  - **F9** `internal/agent/architecture/baseline.json:4-10` 已为 7 个字段开 `untyped_protocol_map` allowance，注释明写 "migrate ... in the bridge refactor" → 门禁基线**已为本次重构预留位置**
  - **F10** `StartBridge` blast radius 仅 2 个调用者；`ReadOutput` 只认 3 个 stdout 事件 → 协议层重写成本低
  - **F11** DSH 已装本机（`dsh` 0.2.2-rc.1）；`dsh --profile headless --json` 输出 NDJSON 运行事件；`dsh-llm-pi-ai` 支持 `api: openai-completions`
  - **F12** 影策系统渠道代理原样转发 path 与 body（对 OpenAI 兼容端点透明），但**只认 session cookie**，无 API Key 通道
  - **F13** 影策任务队列已有唤醒信号（`acquireAgentProcess` 的 `processGate.wake`）+ 租约 + worker → 影策侧不需新造调度
  - 域归属实测结论（core / 切面 / 可插拔 / 叶子 / 需接口化 五类）见 D-09 与 REQ-02：`traffic`/`pose_library`/`inspiration_feed`/`site_traffic` 为叶子；短剧/电商/团队/方舟为非叶子需接口化
  - 影策无分片上传（单次 multipart 直传，幂等靠 `uploadKey`）—— 此前按文件名推断有误，已更正
  - 后端 SSE 任务流目前只做到「递增事件 id 作游标」，缺 fence / tombstone / 方向游标
  - 本机无 gcc → 后端 SQLite 驱动需 cgo，宿主机跑不起后端，走 `.devcontainer/`；Windows `core.autocrlf=true` 使 `gofmt -l` 全仓误报
</specifics>

<deferred>
以下为**真延后**项(不阻塞本 phase 任何票;与被票认领的工作有依赖关系的条目已搬回票面或 CONTEXT 正文,不在此列):

- 前端路由裁剪与画布重构(与本次 Agent 运行时重构正交,另立 phase)
- CLI 之间的直接通信协议(当前设计里 CLI 不直接通信,一律经宿主编排)
- 影策自研 Agent 的具体形态(用户 2026-12-02 提出「后面可以自己开发自己的 Agent」,先以 DSH in-process subagent 形式预留接口,具体形态独立 phase)
- 影策对外 SSE 的方向游标 / tombstone / 有界负载三态增量补齐(Fence 已在 01-06 T1 契约层实现;剩余三项是 Journal 完整语义的收尾)
- 团队模式的 UI(Team mode 的画布呈现;mailbox 编排能力在 01-09 交付,生产接线由 01-13 认领)
- 第一版接入的 CLI 清单(DSH 之外,claude-code / codex 走 ACP 放第二期)
- 团队模式第一版的 Agent 数量上限与角色配置(第一版只验证两 Agent 协作)

**原挂账已搬回票面的条目**(勿重复挂账):系统渠道代理 API Key 鉴权通道 → 已由 01-06 T3 认领实现(本 phase 内交付);Journal 的 Fence 语义 → 已由 01-06 T1 认领。
</deferred>

<sequencing>
阶段顺序推导。**这是 plan 拆票的输入**：票的 `depends_on` / `wave` 必须派生自本节，不得按实现直觉填。
依据来自本 phase 已核实的事实（F 编号见 specifics「本 phase 的事实基线」），不是偏好。

### 依赖边（谁必须先于谁）

- E1 边界登记门禁 → 所有改造（否则无法判定某次改动是否越界）
- E2 切面机制成型 → 模块化改造（积分挂件、用户插件化都用切面形态；先改模块再定切面会返工）
- E3 **模块化改造 → Deploy 选项**（档位要「让未选模块不被装配」，前提是模块已可装配；否则「关掉」只是 403，代码照旧在二进制里）
- E4 Deploy 选项 → Agent 运行时（runtime 本身也是可装配模块，契约层能力键要与档位对齐）
- E5 契约层 → 所有 adapter
- E6 DSH 最小链路 → 进程治理（先用现有 spawn 路径跑通最小链路再加固，反了要同时调试两层）
- E7 进程治理 → 容器化（容器化依赖进程组/僵尸/init 知识，反了容器里重踩 S9 要解决的坑）
- E8 容器化 → 团队模式（worker 各自跑容器）
- E9 契约层 → 前端接入（前端消费 contract）
- E10 系统渠道代理 API Key 鉴权通道 → 只依赖 F12，与上述各阶段无耦合，可全程并行

### 阶段表

| 阶段 | 内容 | 顺序依据 | 完成判据（可检验） | 可并行 | 对应票 |
| --- | --- | --- | --- | --- | --- |
| S0 | 边界登记：每域归入 core/切面/可插拔/叶子/需接口化；在 `architecture/ast.go` 加「域包不得 import service/app」；`baseline.json` 逐条列豁免 | E1；F7 单包不可裁类型、F8 两域不可裁、F9 基线已预留位置 | 门禁能拒绝「新代码从域包 import app/service」；baseline 每域有归属条目 | — | 01-01 |
| S1 | 切面机制成型：`taskBillingLifecycle` 提升到 `internal/billing`；Noop 默认实现；`Service::` 5 个薄委托改走切面 | E2；F1 复用 seam、F2 已有 Noop 模板、F3 调用点仅 3 处 | `FeatureCredits=false` 时创建任务 / Agent 模型步 / 系统代理三条路径跑通无报错；`CreditPolicy` 定价倍率与赠金返利仍生效（有断言） | — | 01-02 |
| S3 | 覆盖 S2+S3。用户/认证插件化（authProvider 接口）＋积分等横切能力做挂件（widget registry） | E2；F1 `auth.Host` 已就位；四处挂件实测已是条件渲染片段 | `auth.Host` 有第二个实现；挂件摘掉后 UI 无入口、后端生成路径不受影响 | ∥ | 01-03 |
| S5 | 覆盖 S4+S5。叶子域摘除准备＋非叶子域接口化（四类钩子接口） | E2；实测零外部依赖叶子 4 个；F7/F8 四域有跨域耦合 | 关闭对应 feature 后核心测试全绿；`go build ./...` 过 | ∥ | 01-04 |
| S6 | Deploy 选项：profile 清单 + 生成器 → Go 常量表（装配条件）+ 前端 define（gate import 站点） | E3；F4 `RequireFeature` 不减产物、F5 只 gate router 无效 | 两个 profile 的产物中未选域 chunk 不存在且路由不注册；后端对应 handler 不注册 | — | 01-05、01-10、01-19 |
| S7 | Agent 契约层＋API Key 鉴权通道（E10 并行前置收口）：语言无关 contract + Go 投影 + Dramagon 骨架 | E4/E5/E10；F10 协议层重写成本低、F11/F12 | contract 有独立 Go 类型 + 共享契约测试；Key 通道默认关闭且 cookie 路径不变 | — | 01-06 |
| S8 | DSH adapter 最小链路：DSH 跑起来、模型走影策渠道代理、工具走 MCP server、事件回灌 Go | E5/E6；F11 DSH 已装且支持 openai-completions | 用真实影策渠道跑通一次任务，计费切面记录到该任务 | — | 01-07、01-11 |
| S10 | 覆盖 S9+S10。进程治理层＋容器化 driver（supervisor 四常量/四元组身份/物理退出＋EnvironmentProviderDriver docker 映射） | E6/E7；F13 唤醒沿用既有队列 | kill 后无孤儿；PID 复用不误杀；容器退出无僵尸；destroy 幂等 | — | 01-08 |
| S13 | 覆盖 S11–S13。团队模式（mailbox）＋每任务指定 Agent/模型/工作空间＋前端底层接入＋REQ-01 收口 | E8/E9；mailbox 取 Orca 共享 batch 形态 | 两 Agent 经 mailbox 协作完成任务；同一任务可切换 runtime；画布可选 runtime 发起 | — | 01-09、01-13 |
| S19 | 判据诚实化与收尾闸兜底：未达成子项不得被 OK 掩盖；必需工具不可用不得随机判失败；新 env 开关与人工核对缺口进文档 | 01-13/01-15 复验暴露的仪器与兜底缺口 | 脚本在子项未达成时打印 PARTIAL 并点名；收尾闸不再因不可用工具判失败；两个 env 开关有文档 | — | 01-20 |
| S14 | Dramagon 操作台（console 层）与 policy 三接口实现（REQ-09 收口） | E5；D-02 四层结构里 console 与 policy 是最后两层 | policy 三个接口（ContextAssembler / Acceptance / Recovery）各至少一个实现，且被宿主真实消费（run 收尾走 Acceptance 判定并写回 verdict 事件）；console 层按 D-02 职责（进程治理、工作空间、并发、路由、预算、团队编排）落目录与装配 | ∥ | 01-14 |
| S15 | 切面化收口：存储、鉴权、通知、限流按同一形态接入 + auth.Host 第二个实现 | E2；F1 已有 seam 可复用、F3 调用点少 | `auth.Host` 有第二个实现；挂件摘掉后 UI 无入口、后端生成路径不受影响（S3 判据原文）；存储、鉴权、通知、限流等其余适配类场景复用同一模式（REQ-03 原文）；每新增一个切面各有一条「关掉它主流程仍跑通」的命令 | ∥ | 01-15 |
| S16 | Deploy 档位收口：剩余前端 flag 接线 + personal 档位真实构建与运行判据 | E3；F4 `RequireFeature` 不减产物、F5 只 gate router 无效 | personal 档位构建后被关 8 域 chunk 数为 0；`full` 档位 chunk 数与改动前一致（H2 原文）；启动 personal 后端日志无被关域钩子执行痕迹（H3 原文） | ∥ | 01-16 |
| S17 | pi 能力补齐：会话续跑、上下文压缩、插话、审批后恢复 | E5/E6；F10 协议层可重写、治理层零改动 | 四个能力各一条可执行判据：审批后恢复续跑、压缩触发、插话生效、续跑接上历史；缺一不算替代 | ∥ | 01-17 |
| S18 | DSH 真实链路：容器内 dsh + 系统渠道代理 + MCP 工具 | E6；F11 DSH 支持 openai-completions、F12 渠道代理只认 cookie（API Key 通道已由 01-06 交付） | 收到 DSH assistant 消息事件 **且** 计费切面产生订单 **且** 工具调用有执行回执，并逐条核对 `TRANSLATORS` 九类事件的真实字段名与取值（H1 原文）；前置 dsh ≥0.2.2-rc.5 + Node ≥24，不具备时票面标 blocked | ∥ | 01-18 |
| S20 | MCP stdio 生产入口与 DSH 工具调用的声明路径：补 H1 第三条判据 | 01-18 实测：①② 成立、③ 结构不可达（`ServeCloudAgentMCPStdio` 零调用者 + 已声明调用闸） | DSH 影策工具调用经 MCP server 执行并有回执（`DSH_E2E_OK pass=3/3`）；三道安全闸逐字未放宽 | — | 01-21 |
| S21 | G-01-13 收口：console budget/routing/facade 生产接线（守卫测试证明行为性） | 01-14 验收 gap G-01-13（用户拍板 A：接线） | budget/routing 判定迁入 console 且行为不变；路由真实拒绝非法组合；守卫测试移除调用点即红 | — | 01-22 |

### 关键路径

`S0(01-01) → S1(01-02) → S3(01-03) → S5(01-04) → S6(01-05) → S7(01-06) → S8(01-07) → S10(01-08) → S13(01-09)`(票粒度;S3 覆盖原 S2+S3,S5 覆盖 S4+S5,S10 覆盖 S9+S10,S13 覆盖 S11–S13)

### 第二波收口阶段（S14–S18）

S14–S18 是复盘（`.planning/01-RETRO.md` R1「判据分层错位」）之后补的收口阶段：每张票的 `verify` 必须能证明它认领的阶段判据，判据若需真实环境则落成环境门脚本（缺环境打印 SKIP，有环境必须打印 XXX_OK / XXX_FAIL）并进 `batch_verify`。波次仍从 `depends_on` 推导：01-15 依赖 01-02/01-03（wave 4），01-16 依赖 01-05/01-10（wave 7），01-17 与 01-18 依赖 01-11（wave 9），01-13 依赖 01-09/01-11（wave 10），01-14 依赖 01-13（wave 11）。

### 独立前置（可全程并行开工）

- 系统渠道代理的 **API Key 鉴权通道**（D-03 的实现前置）：只依赖 F12，与阶段序无耦合；但属安全边界改动，须独立设计与测试，不得顺手加在其它票里。对应票 01-06（T3）

### 顺序为何不是盲目的（三条硬依据）

1. **E3**：Deploy 选项若排在模块化之前，「关掉」只会是 403 而非不装配 —— 用户会误判成已关
2. **E6**：先跑通最小链路再加固进程治理，反了要同时调试两层
3. **E7**：容器化依赖进程组/僵尸/init 知识，反了容器里重踩 S9 要解决的坑

### 一个反直觉的排法

**S0 排最前，尽管它不产出任何用户可见功能** —— 它是后续所有改动的判据。没有它，S1–S6 的每张票都要重新争论「这个域能不能动」。成本最低（只改 2 个文件），回报最高。
</sequencing>

<mining>
### REQ-01 DSH 本地源码 + 代码知识库
- **真实需求**: 需要一个可查证的 DSH 参考基准来定 core 边界，而不是凭印象
- **谁消费**: 本 phase 的所有架构决策；后续每次动 core 边界时
- **什么时候会废**: DSH 停止演进且影策已完成迁移后
- **做完长什么样**: `<workspace>/GitHub/deepseek-ai/deepseek-harness` 已克隆并进知识库 manifest，`codegraph` / `query` 可查
- **来源**: 用户原话「把那个 DSH 的源码放到我们本地来，做一个代码知识库的学习」

### REQ-02 核心收敛为任务管理 + 资产管理
- **真实需求**: 业务模块要能按部署需要开关，核心能力不被模块拖累
- **谁消费**: 部署者（选档位）；开发者（改代码时知道哪些不能动）
- **什么时候会废**: 影策变成纯多租户 SaaS 且不再需要裁剪时
- **做完长什么样**: 每个业务域有明确归属：core / 切面 / 可插拔 / 叶子 / 需接口化 五类之一，且归属有 CodeGraph 实测依据
- **来源**: 用户原话「把任务管理（项目运行核心）、资产管理（项目 IO 核心）定为系统核心基础能力；用户相关功能全部轻量化处理，作为可插拔非必需插件」

### REQ-03 全局 AOP 切面 + 计费降级为可插拔切面
- **真实需求**: 计费不该是所有域都得依赖的底座；适配类场景要能用同一个切面模型
- **谁消费**: 每个域的开发者（决定要不要接切面）；部署者（关掉计费后系统仍完整可用）
- **什么时候会废**: 计费模型彻底重构时
- **做完长什么样**: 切面接口 + Noop 默认实现；关掉计费时端点/worker/画布生成全正常，只是免费；其余适配类场景按同一形态接入
- **来源**: 用户原话「整体模块统一采用 AOP 切面思想，摒弃计费额度泛化扩展……所有适配类场景均复用该方案」

### REQ-04 Go backend + 单一桥
- **真实需求**: 多个 Agent 要能被统一连接和管理，但不要多套桥
- **谁消费**: 运行时团队；Go 侧开发者（只有一处契约）
- **什么时候会废**: 出现第二种必须独立部署的桥形态时
- **做完长什么样**: 只有一个桥契约（`Bridge` + `ProcessRequest` + stdout 事件词表），Go 侧与具体 runtime 解耦
- **来源**: 用户原话「后台还是要用 Go 语言做 backend，然后我想的就是做一个桥，可以直接和各个 Agent 连接。然后这个桥只做一套」

### REQ-05 进程机制用现成方案不自研
- **真实需求**: 进程处理不好会带来长期维护量，必须踩现成的坑
- **谁消费**: 运行时维护者
- **什么时候会废**: Go 生态出现成熟的 agent 进程管理库时
- **做完长什么样**: 进程 spawn/kill/输出截断/物理退出/唤醒用已验证的成熟实现模式 + 自研的只有一份不变量清单
- **来源**: 用户原话「这块尽量不要自己搓轮子。去找别人已经实现过的方案。因为进程这块，只要处理不好，可能就会有很大的维护量」

### REQ-06 统一契约 + DSH 作初始核心
- **真实需求**: 运行时实现要能换，但不能为每个实现写一套宿主代码
- **谁消费**: 每个新 runtime/CLI adapter 的作者
- **什么时候会废**: 契约被证明无法表达某种 CLI 时
- **做完长什么样**: 一份语言无关契约；DSH 与 pi 都是它的 adapter 实现
- **来源**: 用户原话「统一契约，然后使用 DSH 做初始核心」

### REQ-07 多厂商 CLI 聚合 + 场景内多 Agent 团队模式
- **真实需求**: 一个场景里多个 Agent（多模型）能协作，各自独立工作空间
- **谁消费**: 项目导演/编排者；Agent 运行时
- **什么时候会废**: 出现比 CLI 更强的执行单元（如纯进程沙箱）时
- **做完长什么样**: CLI 注册表 + adapter 协议；场景内 Agent 经宿主 mailbox 协作，角色分 manager/worker/peer，各 worker 独立 worktree + 容器 + CLI + 模型
- **来源**: 用户原话「其实就是多Agent可以在一个场景里面通信就行，说白了就是一个团队模式。只是我们这个团队模式不是单Agent，而是多Agent、多模型的那种」

### REQ-08 每任务指定 Agent + 模型 + 工作空间
- **真实需求**: 不同任务要用不同的 Agent 和模型，且工作空间要隔离
- **谁消费**: 发起任务的人；调度器
- **什么时候会废**: 团队模式下改为整团队共享配置时
- **做完长什么样**: 任务配置里有 `agent`/`model`/`workspace` 三项；配置面沿用 DSH 的 `agents: [{id, provider, model, cwd}]` 形状
- **来源**: 用户原话「支持为每一项任务指定专属执行 Agent，并可单独配置对应模型、工作空间等执行参数」

### REQ-09 Dramagon Agent Runtime = 统一运行规范 + 操作台
- **真实需求**: 自研的运行时要能作为接入方被别的系统用，将来也能接入别人的运行时
- **谁消费**: 第三方 runtime 作者；影策自己
- **什么时候会废**: 生态收敛到某个标准运行时时
- **做完长什么样**: 有公开的运行规范（契约层）与操作台；第三方 runtime 适配后即可接入；内部四层结构明确
- **来源**: 用户原话「自研 Dramagon Agent runtime。定义统一上层运行规范与操作台，原生支持多CLI运行、核心运行环境切换，第三方Agent运行时只需完成适配，即可快速接入系统」

### REQ-10 画布沿用 + 底层接入 + 按项目切换
- **真实需求**: 前端不重做，但不同项目要用不同的 Agent 运行实现
- **谁消费**: 画布用户；项目配置者
- **什么时候会废**: 画布体系被替换时
- **做完长什么样**: 画布不变；项目级配置决定用哪个 runtime 与哪套 Agent
- **来源**: 用户原话「前端UI沿用现有成熟画布体系，将自研的通用Agent运行时做底层适配，支持项目灵活切换不同的Agent运行实现，完成整体功能闭环」

### REQ-11 Deploy 选项作为统一模块开关
- **真实需求**: 一份部署期声明决定装什么、装什么、显不显示，避免出现第二套开关来源
- **谁消费**: 部署者；开发者（看哪些模块可关）；前端（显隐判定）
- **什么时候会废**: 部署形态不再需要裁剪时
- **做完长什么样**: 一份 profile 声明；未选模块不装配不加载；前端显隐与后端装配读同一份标记
- **来源**: 用户原话「我觉得就可以做成一种 Deploy 选项，就是他如果没有选这些东西，那在运行时就不要去构建和加载这些模块，然后显隐也可以通过这个标记去控制」

### REQ-12 积分等横切能力做成可插拔挂件
- **真实需求**: 积分这类横切能力应当能整体摘掉，而不影响系统其余部分正常运行
- **谁消费**: 部署者（决定要不要积分）；用户（看不到积分入口时系统仍完整）
- **什么时候会废**: 积分成为不可摘除的核心能力时
- **做完长什么样**: 积分的展示与入口可摘；底层计费与资金账本不随之消失
- **来源**: 用户原话「像积分这些东西我都觉得是插件、挂件啊」

### REQ-13 最小改动 + 结合本仓现状
- **真实需求**: 重构不能变成大改写；参考实现要落到本仓的真实依赖上，不能照搬
- **谁消费**: 实施者；上游同步者（改动越小越不冲突）
- **什么时候会废**: 仓库大改版后
- **做完长什么样**: 复用已有 seam（`auth.Host`/`taskBillingLifecycle`/`platform.Host`/`agentruntime.Bridge`/`internal/agent/tool/policy.go`），中央文件改动可控，Orca 的 UI/Electron 绑定不引入
- **来源**: 用户原话「而且我要的是最小改动方案」＋「我们尽量就是抄他的，然后但是要结合我们自己代码的现状来做方案」
</mining>
