# 影策业务域归属登记表（S0 / 01-01）

本表登记每个业务域的归属五类之一（core / aspect / pluggable / leaf / interface-first）与判定依据。

## 判定口径

- **事实来源**：`.planning/01-CONTEXT.md`（D-07 / D-09 / D-11 / D-13 / D-14 / D-15 / D-16、F1–F13）、`.planning/01-RESEARCH.md`、`.planning/codebase-map.md`，以及 `backend/` 的一次全量 import 图实测。
- **机器可查副本**：`backend/internal/agent/architecture/baseline.json` 的 `domains` 段（包级登记，含 domain / package / kind / evidence）。**以 baseline.json 为准（SSOT）**；本文件是面向人的可读版本，改归属时两处同步。
- **判定规则**：core = 不可裁的核心能力；aspect = 横切切面（接口 + Noop 默认实现 + 宿主装配点）；pluggable = 可插拔插件/适配实现；leaf = 可整域摘除的叶子域；interface-first = 非叶子但跨域耦合强，需先抽接口。
- **实测叶子域**（CONTEXT 明确）：访问统计 / 姿势库 / 灵感 / 站点流量。
- **实测需接口化**（CONTEXT 明确）：短剧 / 电商 / 团队 / 方舟。
- **不可裁域**（F8）：技能库、插件中心 → core（不得写成 pluggable）。
- **状态列口径**：每条条目末尾的 `状态:` 是 phase 01 结束时的实测状态，只加不改——kind 与依据保持 S0 原判，状态变化不回写归属。

## core（核心能力，不可裁）

处置方式：不可裁；任何部署档位都完整装配，改动需走独立决策。
- 域名: 任务管理 — 包: internal/repository — kind: core — 依据: D-09 核心能力边界（CreateTask / taskWorkerCoordinator / processClaimedTask）；`backend/internal/repository/repository_tasks.go:60` `ClaimNextTask`；`backend/internal/repository/repository_tasks.go:110` `RenewTaskLease` — 状态: 维持（phase 01 未改动）
- 域名: 资产管理 — 包: internal/assets — kind: core — 依据: D-09 核心能力边界（assets.ResolveAccess / CollectDocumentResourceReferences / deleteUserAssetWithResources / 三个资源 worker / storage.PutOSSObject）；`backend/internal/assets/access.go:115` `ResolveAccess`；`backend/internal/assets/references.go:62` `CollectDocumentResourceReferences`；`backend/internal/app/resource_delete.go:19` `deleteUserAssetWithResources` — 状态: 维持（phase 01 未改动）
- 域名: 画布 — 包: internal/canvas — kind: core — 依据: D-13 前端沿用现有画布体系不动、自研运行时只在底层接入；`backend/internal/canvas/host.go:10` `Host` — 状态: 维持（phase 01 未改动）
- 域名: 画布能力描述 — 包: internal/canvas/capability — kind: core — 依据: D-13 画布协议层随前端沿用；`backend/internal/canvas/capability/descriptor.go:19` `ConnectionPolicy` — 状态: 维持（phase 01 未改动）
- 域名: 画布契约 — 包: internal/canvas/contract — kind: core — 依据: D-13 前端消费 contract（E9 契约层→前端接入）；`backend/internal/canvas/contract/typescript.go:12` `TypeScriptDeclaration` — 状态: 维持（phase 01 未改动）
- 域名: 画布文档 — 包: internal/canvas/document — kind: core — 依据: D-13 画布数据面随前端沿用；`backend/internal/canvas/document/canonical.go:18` `Canonicalize` — 状态: 维持（phase 01 未改动）
- 域名: 画布布局 — 包: internal/canvas/layout — kind: core — 依据: D-13 画布布局算法随前端沿用（与 `web/src/lib/canvas/canvas-layout.ts` 同一套常量）；`backend/internal/canvas/layout/layout.go:26` `Node` — 状态: 维持（phase 01 未改动）
- 域名: 用户与账号模型 — 包: internal/model — kind: core — 依据: D-09 model.User / AuthSession / UserGroup 留在 core（认证本身降级为可插拔，但账号模型不动）；`backend/internal/model/models_identity.go:5` `User`；`backend/internal/model/models_user_group.go:26` `UserGroup` — 状态: 维持（phase 01 未改动）
- 域名: 权限与访问控制 — 包: internal/handler — kind: core — 依据: D-09 app.Service.RequireAdmin / skills.Service.RequireSkillAccess / handler.currentUser 留在 core；D-11 门禁豁免名单把 handler 列为合法消费者；`backend/internal/handler/auth.go:664` `currentUser`；`backend/internal/app/admin_users.go:17` `RequireAdmin`；`backend/internal/skills/authorization.go:33` `RequireSkillAccess` — 状态: 维持（01-06 API Key 通道与 session cookie 并存，默认关闭）
- 域名: 技能库 — 包: internal/skills — kind: core — 依据: F8 技能库不可裁（RequireSkillAccess 被 cloud_agent 文件引用）；`backend/internal/skills/authorization.go:33` `RequireSkillAccess` — 状态: 维持（phase 01 未改动）
- 域名: 插件中心 — 包: internal/app — kind: core — 依据: F8 插件中心即 provider 协议层、不可裁；`backend/internal/app/protocol_plugins.go:79` `pluginRuntime` — 状态: 维持（phase 01 未改动）
- 域名: 模型协议层 — 包: internal/protocol — kind: core — 依据: F8 provider 协议层不可裁；D-14 优先复用仓库已有的协议合同；`backend/internal/protocol/errors.go:5` `UnavailableError` — 状态: 维持（phase 01 未改动）
- 域名: 事件流 — 包: internal/eventstream — kind: core — 依据: D-02 contract 层自研（事件流 / 会话 handle / fence）；D-01 协议层作为语言无关契约投影；CONTEXT SSE 任务流语义（递增事件 id 作游标，后续补 fence/tombstone）；`backend/internal/eventstream/decoder.go:11` `Decoder`；`backend/internal/handler/routes.go:159` `/tasks/:id/text-events` — 状态: 维持（phase 01 未改动）
- 域名: Agent 运行时契约 — 包: internal/agent/runtime — kind: core — 依据: D-01 协议层作为语言无关契约投影（协议层 5 个符号重写、治理层零改动）；F10 StartBridge blast radius 仅 2 个调用者；`backend/internal/agent/runtime/runtime.go:29` `Bridge`；`backend/internal/agent/runtime/runtime.go:163` `StartBridge` — 状态: 01-06 起按 `runtimeRegistry`（`pi` / `dramagon`，默认 `pi`）解析 runtime，无按名字 if 分支；未知标识是明确错误不静默回退；01-09 起任务级覆盖经 `dramagon.RunConfig` 校验后进入
- 域名: Agent 工具治理 — 包: internal/agent/tool — kind: core — 依据: D-04 工具审批 / 权限 / 计费 / 画布写入在影策 MCP server 侧统一治理；D-14 复用既有 `internal/agent/tool/policy.go`；`backend/internal/agent/tool/policy.go:14` `Kind` — 状态: 维持；01-07 MCP 白名单从本包既有注册表派生（56 工具暴露 29，无硬编码工具名清单），执行面仍是既有 `executeCloudAgentRuntimeTool`
- 域名: Agent 上下文检查点 — 包: internal/agentcontext — kind: core — 依据: D-02 policy 层自研（上下文装配、验收、恢复）；D-01 provider 中立的记忆合同投影；`backend/internal/agentcontext/checkpoint.go:31` `Checkpoint` — 状态: 维持（phase 01 未改动）
- 域名: 提示词与风格 — 包: internal/prompts — kind: core — 依据: D-14 优先复用仓库已有的 seam 与合同（prompts.AdminGate 由组合根注入，避免 prompts→service 回环）；提示词模板与风格画像是产品核心资产、不可裁；`backend/internal/prompts/service.go:9` `AdminGate`；`backend/internal/prompts/style_profile.go:15` `StyleProfileRequest` — 状态: 维持（phase 01 未改动）
- 域名: 组合根 — 包: internal/app — kind: core — 依据: D-09 app.Service.RequireAdmin 留在 core；D-01 治理层 3 个符号零改动（app 是唯一装配点）；AGENTS.md 调用链 HTTP → handler → service → app → 业务域包；`backend/internal/app/service.go:165` `newService` — 状态: 01-03 新增 `authProvider` 认证切面装配点（`SetAuthProvider` / `authProviderFor()` 惰性回退）；01-05 新增 `modules_generated.go` 档位装配；01-04 新增 `domain_hook_adapters.go` 钩子装配；01-06 新增 `apikey_auth.go`
- 域名: 稳定门面 — 包: internal/service — kind: core — 依据: F7 internal/app 是 876 文件单包、CreditAccount 被包外 71 文件引用（Go 侧裁「类型」不可行）→ 稳定门面必须保留；D-14 只再导出既有类型与常量；`backend/internal/service/aliases_channel_websites.go:5` `ChannelWebsiteRequest` — 状态: 维持；01-10 随两叶子域移出删除 `aliases_pose_library.go` / `aliases_inspiration_feed.go`
- 域名: HTTP 边界 — 包: internal/handler — kind: core — 依据: D-09 handler.currentUser 留在 core；D-11 门禁豁免名单把 handler 列为合法消费者（入参 / 鉴权上下文 / 统一响应）；`backend/internal/handler/auth.go:664` `currentUser` — 状态: 01-06 新增 API Key 鉴权通道（与 cookie 并存，两级开关默认关闭）；01-10 删除 `pose_library.go` / `inspiration_feed.go` 两个 handler
- 域名: 通用内核 — 包: internal/kernel — kind: core — 依据: D-11 门禁豁免名单把 kernel 列为核心层（域包不得反向 import service/app）；D-14 复用既有错误码与通用工具；`backend/internal/kernel/token_billing.go:13` `TokenBillingTerm`；`backend/internal/kernel/error_codes.go:6` `CodeOK` — 状态: 维持（phase 01 未改动）
- 域名: 持久化与迁移 — 包: internal/database — kind: core — 依据: codebase-map 禁区清单：迁移链（migrations.go 账本条目禁删）；D-11 / F9 边界登记与门禁基线已为本次重构预留位置；`backend/internal/database/migrations.go:16` `CurrentSchemaVersion`；`backend/internal/database/migrations.go:350` `site_traffic_events` v99 — 状态: 维持（迁移链未改，01-10 两叶子域无表结构变更）
- 域名: 仓储 — 包: internal/repository — kind: core — 依据: D-09 repo.ClaimNextTask / RenewTaskLease / ReleaseTaskLease 属核心能力；`backend/internal/repository/repository_tasks.go:60` `ClaimNextTask`；`backend/internal/repository/repository.go:86` `ReleaseTaskLease` — 状态: 维持（phase 01 未改动）
- 域名: Dramagon 策略层 — 包: internal/agent/dramagon/policy — kind: core — 依据: D-02 Dramagon runtime 内部四层的第四层（上下文装配 / 验收 / 恢复）；本 phase 只立接口边界，既有装配与恢复逻辑仍在 internal/app 的 cloud_agent_pi_* 文件，迁移留后续票；`backend/internal/agent/dramagon/policy/policy.go:31` `ContextAssembler` | 状态: 01-09 补边界（实现迁移待后续票）

## aspect（横切切面：接口 + Noop 默认实现 + 宿主装配点）

处置方式：按 D-15 切面形态接入——接口 + Noop 默认实现 + 宿主装配点；有场景触发切面逻辑，无场景走正常业务流程。
- 域名: 平台运行时策略 — 包: internal/platform — kind: aspect — 依据: F1 platform.Host 是仓库已有 3 个可复用 Go interface seam 之一；D-15 限流按切面接入（接口 + Noop 默认实现 + 宿主装配点）；`backend/internal/platform/host.go:14` `Host` — 状态: 维持；01-03 四个挂件显隐由本包 `FeatureAvailability` 投影（`ProjectWidgets`），不再另立开关
- 域名: 计费与积分 — 包: internal/imagebilling — kind: aspect — 依据: D-07 计费是可插拔 AOP 切面、Noop 实现为默认；F2 FeatureCredits 的 Noop 模板已存在；F3 计费调用点仅 3 处、MaxCharge 校验在 Noop 下自动跳过；D-08 定价倍率与赠金返利用既有开关独立门控、不进切面；`backend/internal/app/finance.go:495` `taskBillingOrder`；`backend/internal/app/task_terminal.go:32` `taskBillingLifecycle`；`backend/internal/imagebilling/pricing.go:13` `Validate` — 状态: 维持（定价与校验留在本包；任务计费生命周期已由 01-02 提升到 `internal/billing`）
- 域名: 存储适配 — 包: internal/storage — kind: aspect — 依据: D-15 存储按切面接入（接口 + Noop 默认实现 + 宿主装配点）；D-09 storage.PutOSSObject 属资产链，但适配实现本身可切；`backend/internal/storage/delivery.go:12` `DeliverySettings`；`backend/internal/storage/objects.go:53` `PutOSSObject` — 状态: 维持（phase 01 未改动）
- 域名: 通知通道 — 包: internal/sms — kind: aspect — 依据: D-15 通知按切面接入（接口 + Noop 默认实现 + 宿主装配点）；`backend/internal/sms/service.go:22` `Aliyun`；`backend/internal/emailtpl/code.go:10` `CodeEmail`；`backend/internal/emailidentity/email.go:8` `Canonical` — 状态: 维持（phase 01 未改动）
- 域名: 出站防护 — 包: internal/outbound — kind: aspect — 依据: D-15 适配类场景按同一形态接入；F12 系统渠道代理原样转发 path 与 body，出站校验不可放宽（AGENTS.md 默认拒绝本机、私网与链路本地上游）；`backend/internal/outbound/errors.go:5` `BadRequestError`；`backend/internal/outbound/outbound.go:54` `ValidateOutboundURL` — 状态: 维持；01-06 API Key 通道的限流与 SSRF 无绕过
- 域名: 架构守卫 — 包: internal/agent/architecture — kind: aspect — 依据: D-11 新边界规则写成机器门禁（ast.go + baseline.json，豁免名单外为 0 条存量违规）；`backend/internal/agent/architecture/check.go:77` `Check`；`backend/internal/agent/architecture/ast.go:286` `CheckDomainImports` — 状态: 01-10 同步删除 `baseline.json` 两条叶子域登记（domains 62→60），并让门禁跳过 `_` / `.` 开头目录（`_detached` 不参与编译树校验）
- 域名: 日志与可观测 — 包: internal/logging — kind: aspect — 依据: D-15 切面是全局统一的模块化手段（日志为通用横切能力，后端唯一日志出口）；`backend/internal/logging/gorm.go:15` `GormLogger`；`backend/internal/logging/logging.go:108` `Setup` — 状态: 维持（phase 01 未改动）
- 域名: 构建信息 — 包: internal/buildinfo — kind: aspect — 依据: D-10 部署期 profile 在构建 / 部署时定（构建元信息是所有服务共用的部署期事实供给）；D-15 横切事实供给按同一形态接入；`backend/internal/buildinfo/buildinfo.go:15` `Info`；`backend/internal/buildinfo/buildinfo.go:22` `Current` — 状态: 维持（phase 01 未改动）
- 域名: 邮件模板 — 包: internal/emailtpl — kind: aspect — 依据: D-15 通知等适配类场景按同一形态接入（接口 + Noop 默认实现 + 宿主装配点）；D-14 复用既有邮件模板包；`backend/internal/emailtpl/code.go:10` CodeEmail；`backend/internal/emailtpl/report.go:11` ConsumptionReport — 状态: 维持（phase 01 未改动）
- 域名: 邮件身份 — 包: internal/emailidentity — kind: aspect — 依据: D-15 通知等适配类场景按同一形态接入，邮件身份归一化随通知通道切面装配；D-14 复用既有邮件身份包；`backend/internal/emailidentity/email.go:8` Canonical — 状态: 维持（phase 01 未改动）
- 域名: 计费切面 — 包: internal/billing — kind: aspect — 依据: D-07 计费降级为可插拔 AOP 切面、Noop 实现为默认（taskBillingLifecycle 提升到独立包）；D-15 切面是全局统一的模块化手段（接口 + Noop 默认实现 + 宿主装配点）；F1 taskBillingLifecycle 是仓库已有 3 个可复用 Go interface seam 之一；F3 计费调用点仅 3 处、调用点零改动；`backend/internal/app/task_terminal.go:32` `taskBillingLifecycle`；`backend/internal/app/task_billing.go:16` `taskBillingCoordinator` — 状态: 01-02 已落地为本包：`billing.Aspect` 接口 + `Noop{}` 默认实现 + `Credit` 真实实现 + `Select(credit, order)` 宿主装配点（`order.ID` 为空走 Noop）

## pluggable（可插拔插件 / 适配实现）

处置方式：可插拔；展示与入口可摘除，装配与否由部署档位决定。
- 域名: 鉴权宿主 — 包: internal/auth — kind: pluggable — 依据: D-09 用户/认证通过既有 `auth.Host` interface 降级为可插拔；F1 `auth.Host` 含 `nopHost` 默认实现；`backend/internal/auth/host.go:17` Host — 状态: 01-03 认证三入口（`Register` / `Login` / `CurrentUser`）经 `authProvider` 接口化，组合根可整体替换注入；01-06 新增 API Key 通道与之并存
- 域名: 支付 — 包: internal/payment — kind: pluggable — 依据: D-09 核心能力边界之外其余为可插拔面；D-14 优先复用仓库已有 seam，注册表驱动多渠道；`backend/internal/payment/registry.go:9` Registry — 状态: 维持（phase 01 未改动）
- 域名: 模型供应商 — 包: internal/provider — kind: pluggable — 依据: D-14 优先复用仓库已有 seam（provider 插件接口）；`backend/internal/provider/interface.go:5` ModelCatalogPlugin；`backend/internal/provider/bailian/discovery.go:11` Discovery — 状态: 维持（phase 01 未改动）
- 域名: 模型目录 — 包: internal/providercatalog — kind: pluggable — 依据: D-10 部署期 profile 决定「有什么」，渠道目录随部署档位装配；D-14 复用既有目录包；`backend/internal/providercatalog/catalog.go:36` Catalog — 状态: 维持（phase 01 未改动）
- 域名: 生成编排 — 包: internal/generation — kind: pluggable — 依据: D-16 生成按渠道插件注册，由 adapter 注册表解析而非按名字分支；`backend/internal/generation/registry.go:149` LoadOfficialFallbackRegistry；`backend/internal/generation/engine.go:8` Engine — 状态: 维持（phase 01 未改动）
- 域名: 远程 Agent 运行时 — 包: internal/agent/yingceagent — kind: pluggable — 依据: D-16 runtime 实现可按任务/项目切换；D-03 模型流量走系统渠道代理；`backend/internal/agent/yingceagent/client.go:17` Status — 状态: 01-07 记录：本客户端仍固定拉起 `pi`，未接任务级 runtime 选择（生产 Compose 的远端 Agent 路径）
- 域名: Agent 记忆 — 包: internal/agent/memory — kind: pluggable — 依据: D-09 核心边界之外其余为可插拔面；D-14 复用既有独立记忆包，不新造；`backend/internal/agent/memory/candidate.go:10` Evidence；`backend/internal/agent/memory/candidate.go:18` Candidate — 状态: 维持（phase 01 未改动）
- 域名: 外部集成 — 包: internal/integrations/mcp — kind: pluggable — 依据: D-04 影策自有工具走 MCP，把工具执行面包成 MCP server，工具审批/权限/计费/画布写入在 MCP server 侧统一治理；`backend/internal/integrations/mcp/access.go:16` authorizeConnection；`backend/internal/integrations/feishu/digest.go:13` SummaryItem — 状态: 维持（phase 01 未改动）
- 域名: 宿主更新 — 包: internal/hostupdate — kind: pluggable — 依据: D-09 核心边界之外其余为可插拔面；D-14 复用既有 Host Updater 实现；`backend/internal/hostupdate/manager_ops.go:24` githubRelease；`backend/internal/hostupdate/manager.go:64` Manager — 状态: 维持（phase 01 未改动）
- 域名: 更新器客户端 — 包: internal/updaterclient — kind: pluggable — 依据: D-14 优先复用仓库已有 seam（宿主更新器客户端已从 hostupdate 独立成包，不另造）；D-15 适配类场景按统一形态接入，不为每个场景各造一套机制；`backend/internal/updaterclient/client.go:17` Client — 状态: 维持（phase 01 未改动）
- 域名: 剪映导出 — 包: internal/jianying — kind: pluggable — 依据: D-09 核心边界之外其余为可插拔面；D-14 复用既有导出适配实现；`backend/internal/jianying/draft.go:20` MaterialsDir — 状态: 维持（phase 01 未改动）
- 域名: 创建台 — 包: internal/workbench — kind: pluggable — 依据: D-10 部署期 profile 决定「有什么」，创建台是可装配工作面；D-09 核心边界之外其余为可插拔面；`backend/internal/workbench/catalog.go:11` InputContract；`backend/internal/workbench/service.go:21` AdminGate — 状态: 维持（phase 01 未改动）
- 域名: 工具集 — 包: internal/tools — kind: pluggable — 依据: D-04 工具集合按运行时装配，治理在影策侧统一执行面；`backend/internal/tools/tools.go:114` Service；`backend/internal/tools/tools_legacy.go:4` LegacyBuiltinTool — 状态: 维持（phase 01 未改动）
- 域名: 契约代码生成 — 包: internal/canvas/contract/generate — kind: pluggable — 依据: D-13 前端消费 contract，画布协议层随前端沿用；D-14 契约类型由代码生成器产出，生成器本身可替换；`backend/internal/canvas/contract/generate/main.go:10` main — 状态: 维持（phase 01 未改动）
- 域名: 官方素材库 — 包: internal/app — kind: pluggable — 依据: D-10 部署期 profile 决定「有什么」，官方素材按档位装配；D-09 核心边界之外其余为可插拔面；`backend/internal/app/official_assets.go:148` officialAssetTransitionAllowed；`backend/internal/app/official_assets.go:47` OfficialAssetPage — 状态: 维持（phase 01 未改动）

## leaf（可整域摘除的叶子域）

处置方式：可整域摘除（实测零外部跨域依赖或纯支撑包）；摘除时整体移出即可，不需先抽接口。
- 域名: 访问统计 — 包: internal/app — kind: leaf — 依据: D-09 域归属实测结论，`traffic` 为零外部依赖叶子域，可整域摘除；`backend/internal/app/analytics.go:11` AnalyticsQuery — 状态: 维持（仍在编译树，未随 01-10 移出）
- 域名: 站点流量 — 包: internal/app — kind: leaf — 依据: D-09 域归属实测结论，`site_traffic` 为零外部依赖叶子域；`backend/internal/app/site_traffic.go:159` siteTrafficUUID；`backend/internal/database/migrations.go:350` site_traffic_events v99 — 状态: 01-04 `startSiteTrafficCleanup` 改经 `internal/hooks` 的第五个钩子 `SiteTrafficCleaner`（Noop 默认）；域本身仍在编译树
- 域名: 姿势库 — 包: internal/poselibrary — kind: leaf — 依据: D-09 域归属实测结论，`pose_library` 为零外部依赖叶子域；`backend/internal/poselibrary/admin.go:17` Stats；`backend/internal/poselibrary/service.go:56` Service — 状态: **已移出（01-10）**——包目录已不在编译树（物理 `git rm` 6 文件，连同 bridge / service 别名 / handler 共 16 文件）；`baseline.json` 域登记同步删除；来源与回滚方式见 `backend/internal/_detached/README.md`（`git revert` 票 01-10 的提交）
- 域名: 灵感 — 包: internal/inspirations — kind: leaf — 依据: D-09 域归属实测结论，`inspiration_feed` 为零外部依赖叶子域；`backend/internal/inspirations/feed.go:11` FeedEntry — 状态: **已移出（01-10）**——包目录已不在编译树（物理 `git rm` 4 文件，连同 bridge / service 别名 / handler）；`baseline.json` 域登记同步删除；回滚见 `backend/internal/_detached/README.md`
- 域名: 出站测试支架 — 包: internal/outbound/outboundtest — kind: leaf — 依据: D-15 出站防护按切面形态接入，其测试支架为纯支撑包、无业务消费者，可整域摘除；D-14 最小改动是硬约束；`backend/internal/outbound/outboundtest/resolver.go:19` PublicDNS — 状态: 维持（phase 01 未改动）

## interface-first（非叶子，跨域耦合强，需先抽接口）

处置方式：先抽接口，接口稳定后再整域摘除；不得直接裁剪导致编译失败。
- 域名: 短剧 — 包: internal/production — kind: interface-first — 依据: D-09 域归属实测结论，短剧为非叶子需接口化（非叶子但跨域耦合强）；`backend/internal/app/drama_orchestrator.go:2309` submitDramaTask；`backend/internal/production/assets.go:27` AssetImageRatio — 状态: 维持；01-04 核心不再硬引用短剧实现，改经 `internal/hooks` 的 `AfterTaskHook`（`dramaAfterTaskHook` 在组合根装配）
- 域名: 电商 — 包: internal/ecommerceagent — kind: interface-first — 依据: D-09 域归属实测结论，电商为非叶子需接口化；子域 电商目录 / 电商知识 / 电商技能 单独登记；`backend/internal/ecommerceagent/charge.go:10` Charge — 状态: 维持；01-04 经 `internal/hooks` 钩子解耦
- 域名: 电商目录 — 包: internal/ecommercecatalog — kind: interface-first — 依据: D-09 电商为实测非叶子需接口化，目录层随电商域一起接口化；D-14 复用既有 ecommercecatalog 包；`backend/internal/ecommercecatalog/catalog.go:19` Node；`backend/internal/ecommercecatalog/playbooks.go:4` Playbook — 状态: 维持（phase 01 未改动）
- 域名: 电商知识 — 包: internal/ecommerceknowledge — kind: interface-first — 依据: D-09 电商为实测非叶子需接口化，知识层随电商域一起接口化；D-14 复用既有 ecommerceknowledge 包；`backend/internal/ecommerceknowledge/bundle.go:24` Snapshot — 状态: 维持（phase 01 未改动）
- 域名: 电商技能 — 包: internal/ecommerceskills — kind: interface-first — 依据: D-09 电商为实测非叶子需接口化，技能层随电商域一起接口化；D-14 复用既有 ecommerceskills 包；`backend/internal/ecommerceskills/catalog.go:58` ManagedCatalog；`backend/internal/ecommerceskills/source.go:11` methodDigest — 状态: 维持（phase 01 未改动）
- 域名: 团队协作 — 包: internal/app — kind: interface-first — 依据: D-09 域归属实测结论，团队为非叶子需接口化；D-05 团队模式由宿主编排，Agent 之间不直接互调；`backend/internal/app/team_task.go:15` TeamWorkspaceTask — 状态: 01-04 授权改经 `internal/hooks` 的 `TeamAuthorizer`（Noop 默认）；01-09 新增 `internal/agent/dramagon/{mailbox.go,team.go}` 宿主消息总线与 manager/worker 编排（Agent 间不直连，一切经宿主）
- 域名: 方舟资产 — 包: internal/app — kind: interface-first — 依据: D-09 域归属实测结论，方舟为非叶子需接口化（Ark 私有素材与肖像资产组跨素材库/计费/生成，耦合在 app 单包内，先抽接口再摘除）；`backend/internal/app/provider_ark_private_assets.go:371` callArkPrivateAssetAPI；`backend/internal/app/ark_portraits.go:89` ArkPortraitOverview — 状态: 维持；01-04 肖像引用校验改经 `internal/hooks` 的 `PortraitReferenceValidator`
- 域名: 反向钩子契约 — 包: internal/hooks — kind: interface-first — 依据: 票 01-04 T1：核心（task/provider/creation）不再硬引用短剧/方舟/电商/团队四个非叶子域，改为经本包接口调用；本包不 import app/service（CheckDomainImports 门禁覆盖），域实现由 app 组合根装配；`backend/internal/hooks/domain_hooks.go:39` Registry；`backend/internal/app/domain_hook_adapters.go:11` dramaAfterTaskHook — 状态: 01-04 新建并落地——四接口（`AfterTaskHook` / `PortraitReferenceValidator` / `WorkbenchTaskPreparer` / `TeamAuthorizer`）+ 第五钩子 `SiteTrafficCleaner`，`Registry` 的 nil 字段即该域关闭走 Noop；四处硬调用改经钩子且参数返回值逐字未变

## 门禁与本表的关系

- 机器门禁在 `backend/internal/agent/architecture/ast.go`：`internal/` 下除 `app / service / kernel / platform / handler / cmd / database` 外的包，不得 import `yingce/backend/internal/app` 与 `yingce/backend/internal/service`；豁免名单内的包是合法消费者（组合根与被依赖方），不是「域包」。
- **本表的写法必须满足门禁的归属校验（`CheckDomainRegistry`）**：
  1. `包:` 指向的目录必须**直接**含 `.go` 文件；`internal/agent`、`internal/integrations` 这类纯容器目录不行，要写其子包（如 `internal/agent/runtime`、`internal/integrations/mcp`）。
  2. `包:` 不得越出 `internal/`。
  3. 覆盖规则：每个 `backend/internal/` 下的一级目录，必须被至少一条条目的 `包:` 认领（相等，或以其 `internal/<一级目录>/` 开头）——例如 `internal/provider` 一条即可覆盖 `internal/provider/bailian`。
  4. 一个包可以被多个域共用（如 `internal/app` 同时承载 组合根 / 插件中心 / 官方素材库 / 访问统计 / 站点流量 / 团队协作 / 方舟资产），门禁按一级目录粒度判定，允许。
- 存量违规登记在 `baseline.json` 的 `allowances` 段（只登记不清算）：**本次实测豁免名单外为 0 条，无需新增**；归属登记在 `domains` 段。`allowances` 里的 `untyped_protocol_map` 豁免属于 agent 树既有规则族，`domain_import` 规则只消费 ID 含 `:domain_import:` 的豁免条目（规则族收窄，见 ast.go）。
- 本表的 kind 决定后续票的处置方式：core 不可裁、aspect 走切面形态、pluggable 可插拔、leaf 可整域摘除、interface-first 先抽接口再摘除。
- **01-10 起门禁跳过 `_` / `.` 开头的目录**：`backend/internal/_detached/` 只放 README、无 `.go`，不参与编译树校验，也不参与一级目录覆盖。

## REQ-01 收口：知识库资产已交付

REQ-01（Agent 运行时与适配实现的源码级依据）以**本地工件**形式交付，不入库、不参与构建：

- **DSH 源码仓**：`<workspace>/GitHub/deepseek-ai/deepseek-harness` —— `adapters/dsh.mjs` 的 NDJSON 翻译表基于其 headless bundle（`@deepseek-ai/dsh-headless@0.2.2-rc.5` 的 `lib/json-stream-*.js` / `lib/index.js` / `lib/startup.js`）源码推导。
- **Orca 源码仓**：`<workspace>/GitHub/stablyai/orca` —— `adapters/registry.mjs` 的 capability 声明↔实现一致性校验照其 `StructuredAgentRegistry`；`mailbox.go` 的共享 batch + 三值结果（wake / timed_out / cancelled）照其 `MessageWake`；DSH `agents:[{id,provider,model,cwd}]` 配置形状同源。
- **代码知识库索引**：两仓已建代码知识库索引，供后续票按符号/文件检索（本地工件，随 `.planning/` 走）。

**已知边界（不掩盖）**：`adapters/dsh.mjs` 的翻译表**未实测**——本机 dsh 为 0.1.5-rc.2，headless bundle 无 `--json`（需 ≥0.2.2-rc.5），且 Node 22 下 launcher 静默空转；真实环境首次跑通时需核对事件名与字段。端到端判据（`go test -tags e2e -run TestDSHMinimalLoop`）未执行，只有单元/契约层测试与 Go 编译门禁。

## 前端域归属补充（2026-12-07，phase 02）

后端域归属以上表的 `baseline.json` 为 SSOT；**前端**没有逐文件登记（`web/src` 的归属由判据脚本 `scripts/verify-deploy-profile-chunks.mjs` 的 `DOMAIN_RULES` 按两条启发式归域：`dirs` 路径前缀 + `namePrefixes` 文件名/目录名 token）。因此前端归域**天然带误判可能**，误判项必须显式登记而不是悄悄放过。

- **i18n 区域文案目录 → core i18n 设施（2026-12-07，D-29）**：`src/i18n/messages/areas/drama/` 与 `src/i18n/messages/areas/ecommerce/` 归为核心，不属 drama / ecommerce 域。
  - 依据：同目录下 `create` / `library` / `account` / `canvasPage` / `canvasA` / `canvasB` / `canvasC` 七个区域本就登记为核心，仓库没有「文案随域开关」的机制；后端域名表从未登记前端 i18n 区域目录，按目录 token 归域属启发式误判。
  - 代价（如实记）：personal 档位产物里仍含这两处文案字典，各 7 个文件 / 约 1.2KB 源码。要剔除它们必须把 i18n 初始化从同步改为异步（`web/src/i18n/index.ts` 现为 `initAsync: false`，资源内联），代价远大于收益。
  - 域**能力**本身不受影响：短剧页面/API/库（`src/pages/projects/`、`src/services/api/drama.ts`、`src/lib/drama/`、`src/lib/canvas/drama-*`）与电商资产在 personal 档位下完全不装载。
  - 机器副本：判据脚本 `EXCLUSIONS` 段的两个条目（输出里公开打印，不静默）。

## 维护规则

1. 新增业务域必须同时登记到本表与 `baseline.json` 的 `domains` 段，且给出 kind 与依据（D-NN / F-NN 编号或 file:line）。
2. 不可裁域（F8）一律 core；叶子域以实测零跨域依赖为准；需接口化域以 CONTEXT 实测为准，不得凭印象改写。
3. 归属变更不改变门禁语义；门禁误伤时在 `baseline.json` 的 `allowances` 段加带理由的豁免条目（ID 含 `:domain_import:` 前缀），不改规则本身。
4. 状态列只增不改：phase 落地后在本表追加 `状态:`，不回写 S0 的 kind 与依据；物理移出的包保留条目并标注「已移出（票号）」。

## 覆盖率自检（2026-12-05 回填实测）

- 条目总数 63（core 24 / aspect 11 / pluggable 15 / leaf 5 / interface-first 8）。其中 2 条（姿势库 / 灵感）标注「已移出（01-10）」，有效条目 61，与 `baseline.json` 的 `domains` 段 61 条一致（allowances 已清零——bridge refactor 兑现）。
- `backend/internal/` 实测 43 个一级目录：42 个真实包目录全部被认领 + 1 个 `_detached`（README-only，门禁 01-10 起跳过）。`internal/agent` 经 `internal/agent/runtime` 等子包认领；`internal/integrations` 经 `internal/integrations/mcp` 认领。
- `internal/hooks`（01-04 新建）此前只登记在 `baseline.json`，本次回填补进本表（kind 与依据取自 baseline.json，保持 SSOT 一致）。
- 每条有效 `包:` 目录直接含 `.go` 文件；`CheckDomainRegistry` 对真实仓库 0 findings。
- 本次回填未改任何既有条目的 `kind:` 与依据，只追加 `状态:` 注记并新增 1 条（反向钩子契约）。
