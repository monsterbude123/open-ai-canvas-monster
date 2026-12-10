---
phase: "02"
plan: "02-04"
status: complete
commits: 1
duration: "46m"
requirements-completed: [REQ-02, REQ-15]
batch: "02-04"
batch-check-rounds: 2
---

## One-liner

traffic / ark / ecommerce 三组的核心静态依赖清偿完毕：12 条边（traffic 5 + ark 7）按 D-23「归属重划 → 接口化」逐条处置——流量域的采集器安装与埋点上报全部改经 02-10 建的档位闸 `web/src/lib/workspace-traffic.ts`（本票补上 `installSiteTrafficCollector`）；方舟域新建档位闸 `web/src/lib/workspace-ark.ts`（域内 HTTP 客户端 + 设置页分栏走 `__M_ARK__ ? () => import(...) : null`），认证角标的五条纯派生规则按 D-23 第一档归属重划到核心新建的 `web/src/lib/asset-certification.ts`（输入只有核心的素材记录类型，域内实现仍留域内）；判据全量输出 `DEPLOY_CHUNKS_OK scope=all 真FAIL=0 … CORE_DEPS=0`（**12 → 0**，S2 的代码侧清偿到此收口）。

## Accomplishments

- **流量组 5 条边（接口化，闸门复用）**：核心不再静态 import `@/services/site-traffic`。`application.tsx` 与 `welcome-application.tsx` 的采集器安装、`pages/canvas/index.tsx` / `pages/canvas/use-canvas-project-lifecycle.ts` / `pages/create/creation-recent-canvases.tsx` 的埋点上报，改从 02-10 建的 `@/lib/workspace-traffic` 网关取同名入口（`installSiteTrafficCollector` / `trackSiteTrafficAction`），**调用点逐字保持原样**（动作字面量、同步顺序都不变）——`site-traffic.test.ts` 对「`pages/create/index.tsx` 里恰好一处 `trackSiteTrafficAction(`」的断言照旧成立。网关本票扩了采集器安装：域内模块就位后补装采集器并记住路由订阅源，保证「先装后报」（否则域内 `collector?.trackAction` 会把动作吞掉）。
- **方舟组 7 条边（接口化 + 归属重划）**：新建核心档位闸 `web/src/lib/workspace-ark.ts`——域内 HTTP 客户端（`@/services/api/ark-portraits`）与设置页分栏（`@/pages/settings/ark-assets-pane`）走 `__M_ARK__ ? () => import(...) : null`；域内类型契约全部**从域推导**（`ArkPortraitOverview = Awaited<ReturnType<ArkPortraitsModule["getArkPortraitOverview"]>>`、`ArkLibraryProgress` 由域内 `arkLibraryProgressMap` 的返回类型经 `infer` 推出），核心不复制域内结构。
- **认证角标的五条纯规则归属重划到核心**（新 `web/src/lib/asset-certification.ts`）：`arkAssetMatchesImage` / `arkCertificationExpired` / `arkCertificationBadgeKey` / `arkAssetStatusTone` / `formatArkDate` 的输入只有核心的素材记录类型（`Asset` / `ArkCertification` 来自 `@/stores/use-asset-store`），**不依赖方舟域的类型与实现**。画布节点与素材库卡片要在渲染时同步算出角标，走域内动态 import 会让角标晚一帧才出现——这是归属重划（而不是接口化）的判据。域内 `lib/ark-assets.ts` 保留费用 / 额度 / 进度映射 / 提交拦截等实现，并原样 re-export 这五条，域内调用点（`ark-assets-pane`、`ark-group-detail`、`ark-group-create`、`ark-certify-modal`）零改动。**`lib/ark-assets.ts` 本身没有整体改归属 core**（票面明令禁止）。
- **域关闭时界面不留空壳入口**：`canvas-node.tsx` 的节点认证角标、`asset-library-cards.tsx` 的封面认证角标都补上 `__M_ARK__` 编译期闸（域关闭时整块不渲染）；设置页的方舟分栏改成 `__M_ARK__ ? lazy(...) : null` + 独立 `<Suspense>`，域关闭时这个位置整个不存在，且**不发概览请求**（`enabled: Boolean(arkPortraits) && Boolean(userId)`，域客户端没装载时查询是关着的）。
- **源形态守卫**：`web/test/deploy-profile-core-deps.test.ts` 加了 traffic 与 ark 两条域规则（gate 常量 `__M_TRAFFIC__` / `__M_ARK__`、dirs 空、namePrefixes 与仪器同口径、无排除项），`OWNED_FILES` 加本票 11 个点名文件 + 3 个核心网关/契约文件；断言口径与仪器 `importForms()` 同口径（静态值 import、`import type` 类型边、动态 import 三种形态都算边）。用例数 53 → **159**。
- **ecommerce 组实测 0 条**：本票开工前实跑 `--scope ecommerce` 确认该组无 CORE_DEPS（唯一那条 `src/i18n/areas.ts → src/i18n/messages/areas/ecommerce/index.ts` 已按 D-29 归核心 i18n 设施、仪器 EXCLUSIONS 显式排除并在输出里公开打印）。本票**没有**为这组新建任何边，也没改判定口径。

## Task Commits

- a5fe4a29 feat(02-04): 核心依赖全清 - 流量组与方舟组归零，全量 CORE_DEPS=0（16 文件，+220/-60）
  —— 2 新核心文件（`workspace-ark.ts`、`asset-certification.ts`）+ 14 改

## Files

- created: `web/src/lib/workspace-ark.ts`（核心触达方舟域的唯一入口：域内 HTTP 客户端 + 设置页分栏的档位闸 + 从域推导的类型契约）、`web/src/lib/asset-certification.ts`（认证角标的五条纯派生规则，归属重划到核心）
- modified（票面 11 个 owned 文件）: `web/src/application.tsx`、`web/src/pages/canvas/index.tsx`、`web/src/pages/canvas/use-canvas-project-lifecycle.ts`、`web/src/pages/create/creation-recent-canvases.tsx`、`web/src/welcome-application.tsx`、`web/src/components/canvas/canvas-node-generation.ts`、`web/src/components/canvas/canvas-node.tsx`、`web/src/pages/assets/asset-library-cards.tsx`、`web/src/pages/assets/asset-library-panels.tsx`、`web/src/pages/settings/index.tsx`、`web/src/hooks/use-ark-library-reconcile.ts`、`web/test/deploy-profile-core-deps.test.ts`
- modified（票外，见 Deviations D1 / D2）: `web/src/lib/workspace-traffic.ts`（02-10 建的流量闸，本票按票面要求扩展出 `installSiteTrafficCollector`）、`web/src/lib/ark-assets.ts`（域内文件：删掉迁出的五条纯规则，改为 re-export 核心的 `@/lib/asset-certification`）
- 未改（按票面约束）: `backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts`（两个生成物保持 `// 部署档位：full` 不变）、`web/vite.config.ts`（`__M_*` 注入点原样保留）、`scripts/verify-deploy-profile-chunks.mjs`（判据口径未动）、`web/src/pages/assets/index.tsx` / `web/src/router.tsx` / `web/src/pages/create/index.tsx` / `web/src/components/layout/workspace-sidebar-nav.tsx`（02-03 / 02-10 独占的跨组共享文件，本票未触碰）、域内 `web/src/services/site-traffic.ts` 与 `web/src/services/api/ark-portraits.ts`（域内 API 契约一字未改）

## 逐文件处置记录（哪条边 → D-23 哪一档 → 具体改法 → full 档位行为如何保持不变）

| owned 文件 | 域边 | D-23 档位 | 具体改法 | full 档位行为不变的理由 |
| --- | --- | --- | --- | --- |
| `application.tsx` | 1 条 traffic：`@/services/site-traffic`（`installSiteTrafficCollector`） | 接口化（核心网关） | import 改指 `@/lib/workspace-traffic` 的同名导出；调用点与 `import.meta.hot.dispose(disposeTraffic)` 一行不动 | 采集器仍在 React 生命周期外安装（游客与 StrictMode 共用一次路由订阅）；网关在模块级预热域内模块，域模块就位后补装采集器并记住传入的 router，页面展示归因仍按「当前页面」判定；档位关闭时返回的释放函数是空操作（域没装，没有采集器可释放），不会抛错 |
| `welcome-application.tsx` | 1 条 traffic：`@/services/site-traffic`（`installSiteTrafficCollector`） | 接口化（核心网关） | import 改指 `@/lib/workspace-traffic`；`disposeTraffic = installSiteTrafficCollector();` 一行不动 | 欢迎页仍在渲染成功后安装采集器（不传 router 的形态与原来一致）；HMR 的 `disposeTraffic?.()` 仍能释放 |
| `pages/canvas/index.tsx` | 1 条 traffic：`@/services/site-traffic`（`trackSiteTrafficAction`） | 接口化（核心网关） | import 改指 `@/lib/workspace-traffic`；`trackSiteTrafficAction("new_canvas")` 仍在 `createAndEnter` 的第一行 | 动作字面量、触发时机、调用顺序逐字不变；`site-traffic.test.ts` 对该文件「恰好一处 `trackSiteTrafficAction(`」的断言照旧成立 |
| `pages/canvas/use-canvas-project-lifecycle.ts` | 1 条 traffic：`@/services/site-traffic`（`trackSiteTrafficAction`） | 接口化（核心网关） | 同上，import 改指 `@/lib/workspace-traffic` | 同上：`createAndOpenProject` 里的上报仍在建项目之前触发 |
| `pages/create/creation-recent-canvases.tsx` | 1 条 traffic：`@/services/site-traffic`（`trackSiteTrafficAction`） | 接口化（核心网关） | 同上，import 改指 `@/lib/workspace-traffic` | 同上：`createCanvas` 里的上报仍在建项目之前触发 |
| `components/canvas/canvas-node-generation.ts` | 1 条 ark：`@/lib/ark-assets`（`arkAssetMatchesImage`） | 归属重划（纯派生规则） | import 改指 `@/lib/asset-certification` | 函数体逐字搬迁（`arkAssetMatchesImage` 一行逻辑未改）；`withArkAssetReferenceInputs` 的判定顺序与返回值不变 |
| `components/canvas/canvas-node.tsx` | 1 条 ark：`@/lib/ark-assets`（`arkAssetMatchesImage` / `arkCertificationBadgeKey` / `arkCertificationExpired`） | 归属重划（纯派生规则）+ 域关闭时不渲染 | 三个函数改从 `@/lib/asset-certification` 取；渲染点补 `__M_ARK__` 编译期闸（新增 `declare const __M_ARK__`，与 `router.tsx` / `pages/assets/index.tsx` 同一形态） | 角标的判定、图标（过期 `ShieldAlert` / 正常 `ShieldCheck`）、文案与 title 逐字不变；full 档位 `__M_ARK__` 为真，渲染条件与原来完全等价（`true && 原条件`）；域关闭时角标整块消失（不留空壳入口） |
| `pages/assets/asset-library-cards.tsx` | 1 条 ark：`@/lib/ark-assets`（`arkCertificationBadgeKey` / `arkCertificationExpired` / `type ArkLibraryProgress`） | 归属重划（纯派生规则 + 类型从域推导） | 两个函数改从 `@/lib/asset-certification` 取；`ArkLibraryProgress` 改从 `@/lib/workspace-ark` 取（域内 `arkLibraryProgressMap` 的返回类型 `infer` 推出，与域内类型同一份）；渲染点补 `__M_ARK__` 闸 | 角标的判定、tone（`warning` / `success`）、进度分支（`processing` / `pending_review` / 其他）逐字不变；full 档位 `__M_ARK__` 为真，渲染条件与原来等价；`pages/assets/index.tsx` 传进来的 `arkProgress` 类型与原类型同一份，赋值关系不变 |
| `pages/assets/asset-library-panels.tsx` | 1 条 ark：`@/lib/ark-assets`（`arkAssetStatusTone` / `arkCertificationBadgeKey` / `arkCertificationExpired` / `formatArkDate` / `type ArkLibraryProgress`） | 归属重划（纯派生规则 + 类型从域推导） | 四个函数改从 `@/lib/asset-certification` 取；`ArkLibraryProgress` 改从 `@/lib/workspace-ark` 取 | 素材档案里的方舟区块逐字不变：认证状态 tone、角标文案、授权期限日期格式化（`formatArkDate` 函数体逐字搬迁，locale 仍取 `currentLocale()`）；该区块仍由 `pages/assets/index.tsx` 的 `ark` 入参控制（服务端 `enabled` 决定），域关闭时素材库里不留认证区块 |
| `pages/settings/index.tsx` | 2 条 ark：`./ark-assets-pane`（`ArkAssetsPane`）+ `@/services/api/ark-portraits`（`arkPortraitOverviewQueryKey` / `getArkPortraitOverview`） | 接口化（域内组件 + HTTP 客户端 + 查询键） | 分栏改 `__M_ARK__ ? lazy(() => loadArkAssetsPane()...) : null` + 独立 `<Suspense>`；概览查询的键与取数改从域模块取（模块没装载前用 `["ark-portraits","pending","settings"]` 占位键，此时查询是关着的，域模块到位后键切回域内自己的 `arkPortraitOverviewQueryKey`——与 02-10 在素材库页的同一形态）；`arkAssetsVisible` 补 `__M_ARK__` | 分类的显隐判定仍由服务端 `enabled` 决定（`arkOverviewQuery.data.enabled`），直链 `?section=ark-assets` 的兜底形态不变；`staleTime` 60s 不变；与域内分栏共享同一份 React Query 缓存（真实键相同，不会多发一次请求）；full 档位 `__M_ARK__` 为真，分栏照旧渲染（首次进入多一次 chunk 请求，见 Known Stubs） |
| `hooks/use-ark-library-reconcile.ts` | 1 条 ark：`@/services/api/ark-portraits`（**`import type` 类型边**，仪器同样计入） | 接口化（类型从域推导） | `import type { ArkPortraitOverview }` 改从 `@/lib/workspace-ark` 取（该类型由域内客户端的返回类型推导：`Awaited<ReturnType<ArkPortraitsModule["getArkPortraitOverview"]>>`） | 类型与域内 `ArkPortraitOverview` 同一份（推导自同一个域内函数），勾稽逻辑（按 ID 刷新本机副本）一行未改；`ark-assets-pane.tsx` 与 `pages/assets/index.tsx` 传进来的值类型不变 |
| `lib/workspace-traffic.ts`（票外，02-10 建） | 1 条 traffic：`@/services/site-traffic`（本票扩展出的采集器安装） | 接口化（闸门扩展） | 新增 `installSiteTrafficCollector(router?)`：记下订阅源与「已请求安装」，域模块就位后补装采集器；`trackSiteTrafficAction` 在域模块就位后先补装再上报 | 域内 `createSiteTrafficCollector` / `installSiteTrafficCollector` / `trackSiteTrafficAction` 三个导出与语义一字未改（域内文件零改动），域内测试 `site-traffic.test.ts` 照旧直接测域内实现 |
| `lib/ark-assets.ts`（票外，域内） | 域内文件 | 归属重划的迁出侧 | 删掉迁出的五条纯规则（`arkAssetMatchesImage` / `arkCertificationExpired` / `arkCertificationBadgeKey` / `arkAssetStatusTone` / `formatArkDate`），改为 `export { … } from "@/lib/asset-certification"`；费用 / 额度 / 进度映射 / 提交拦截等实现原地保留 | 域内四个调用点（`ark-assets-pane`、`ark-group-detail`、`ark-group-create`、`ark-certify-modal`）**零改动**（import 路径与符号名都没变）；域内 `ArkLibraryProgress` 类型仍留在域内（它依赖域内类型） |
| `test/deploy-profile-core-deps.test.ts` | 守卫：traffic + ark 域规则 + 本票点名文件 | — | `DOMAINS` 加 traffic（gate `__M_TRAFFIC__`、namePrefixes `["traffic","site-traffic"]`）与 ark（gate `__M_ARK__`、namePrefixes `["ark"]`）两条规则；`OWNED_FILES` 加本票 11 个点名文件 + `lib/workspace-traffic.ts` / `lib/workspace-ark.ts` / `lib/asset-certification.ts` | 断言口径与仪器 `importForms()` 同口径；用例数 53 → 159 |

## Verification

| 验收项 | 退出码 | 末行 / 实测 |
| --- | --- | --- |
| **开工前基线** `--scope traffic,ark` | 1 | `DEPLOY_CHUNKS_BLOCKED_CORE_DEPS scope=traffic,ark 真FAIL=0（域专属入口全部缺席 4 个） CORE_DEPS=12（核心依赖被关域模块…）`（traffic 5 + ark 7，逐条列在仪器输出里） |
| `DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs --scope traffic` | 0 | `DEPLOY_CHUNKS_OK scope=traffic 真FAIL=0（域专属入口全部缺席 2 个） CORE_DEPS=0（无核心依赖残留） 产物字节 full=184709020 personal=182673626（差 -2035394）` |
| `… --scope ark` | 0 | `DEPLOY_CHUNKS_OK scope=ark 真FAIL=0（域专属入口全部缺席 5 个） CORE_DEPS=0（无核心依赖残留） 产物字节 full=184709020 personal=182673626（差 -2035394）` |
| `… --scope ecommerce` | 0 | `DEPLOY_CHUNKS_OK scope=ecommerce 真FAIL=0（域专属入口全部缺席 6 个） CORE_DEPS=0（无核心依赖残留）` —— 该组 **0 条边**（唯一那条 i18n 边已按 D-29 归核心，仪器 EXCLUSIONS 段公开打印） |
| `… --scope traffic,ark`（合读） | 0 | `DEPLOY_CHUNKS_OK scope=traffic,ark 真FAIL=0（域专属入口全部缺席 7 个） CORE_DEPS=0` —— 10 条 gate 站点动态 import 全部落在「不计入 CORE_DEPS」段（新增：`workspace-ark.ts` → `ark-portraits.ts` / `ark-assets-pane.tsx` / `ark-assets.ts`） |
| **全量** `… `（不带 `--scope`） | 0 | `DEPLOY_CHUNKS_OK scope=all 真FAIL=0（域专属入口全部缺席 35 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=0（无核心依赖残留）` —— **S2 的代码侧清偿收口** |
| `node --test --test-reporter=tap web/test/deploy-profile-core-deps.test.ts` | 0 | 容器（Node 24）：`# pass 159` / `# fail 0`；宿主（Node 22.14）需加 `--experimental-strip-types`，同样 159 pass / 0 fail |
| `bun test web/test/deploy-profile-core-deps.test.ts` | 0 | `159 pass` / `0 fail` |
| `cd web && bun run typecheck` | 0 | `$ tsc --noEmit`（无其它输出） |
| `cd web && bun run lint` | 0 | `$ eslint src test`（无其它输出） |
| **全量 `bun test`**（容器 LF 检出 + 本票改动） | 0 | `4009 pass` / `0 fail`（Ran 4009 tests across 577 files，241s） |
| `node scripts/verify-deploy-profile-generated.mjs` | 0 | `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8` |
| `git status --short` | 0 | 两个生成物都不出现；`web/src/lib/deploy-modules.generated.ts` 首行仍是 `// 部署档位：full` |

- **票面 batch_verify（原文照跑）**：`DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs --scope traffic > /tmp/vt-02-04-batch.out 2>&1 && grep -qE "^DEPLOY_CHUNKS_OK" … && grep -qE "^DEPLOY_CHUNKS_OK.*CORE_DEPS=0" … && node --test --test-reporter=tap web/test/deploy-profile-core-deps.test.ts > … && grep -q "^# fail 0" …` → **判据段退出码 0**（`DEPLOY_CHUNKS_OK scope=traffic … CORE_DEPS=0`）；**末段在宿主退出码 1**，原因是宿主 node v22.14 不带 `--experimental-strip-types` 跑不了 `.ts`（`ERR_UNKNOWN_FILE_EXTENSION`，票面「十一、环境」已注明）。同一条命令在容器（Node 24）跑通：`# pass 159` / `# fail 0`。
- **判据跑了 2 轮**（≤2 轮的批量纪律）：① 开工前基线（`--scope traffic,ark` → CORE_DEPS=12，逐条列出 12 条边）；② 改完一轮到底（`--scope traffic,ark` → 0；再补 `--scope traffic` / `--scope ark` / `--scope ecommerce` / 全量四轮记录）。每轮跑完都用 `git status --short` 自查两个生成物已还原。
- **全量测试的失败集合（宿主 CRLF 检出 12 条，容器 LF 检出 0 条）**：宿主工作树是 CRLF 检出，跑全量得 **3997 pass / 12 fail**，失败分布在 10 个文件：`agent-panel-layout`（1）、`canvas-keyboard`（1）、`canvas-media-performance`（2）、`canvas-resource-mention-editor`（1）、`canvas-workspace-sidebar`（1）、`director-template-mode-wiring`（1）、`settings-preference-spacing`（1）、`workspace-menu-density`（2）、`workspace-sidebar-checkin`（1）、`inspiration-content-package`（1，Docker 引导）。**归因已用容器内的对照实验证明**：① 用 `git archive HEAD` 在容器里展开一份 **LF 检出的纯净 HEAD**，同样这 9 个文件 **118 pass / 0 fail**；② 把本票的 16 个改动文件（CRLF→LF）覆盖进那份 LF 树后重跑，**仍 118 pass / 0 fail** —— 12 条红全部来自 CRLF 检出（用例断言写 `\n`、工作树是 `\r\n`），**不是本票引入**；③ 在同一棵「LF + 本票改动」的树上跑**全量** `bun test` → **4009 pass / 0 fail**。本票引入的 16 个文件里没有一个被这些失败用例读取。
- **未验到的**：personal 档位下的真实浏览器渲染（签入的是 full 档位生成物，personal 产物要由 `cmd/deploy-profile` 生成后重新构建才能看）——本票只验到「源码形态 + 产物清单」这一层；流量采集器「先装后报」与设置页分栏懒加载的时序只有源码级论证 + 域内既有单测，没有浏览器实测；personal 档位下素材库/设置页的实际界面没有人工点过。

## Deviations from Plan

- **[R4 - 票外新建文件] 新建 2 个核心模块**（`web/src/lib/workspace-ark.ts`、`web/src/lib/asset-certification.ts`）：票面 files_modified 只列了 11 个既有核心文件 + 守卫测试。方舟域必须有一个「核心触达域的唯一入口」才能把域内客户端与域内界面组件的 import 变成受保护的动态 import；认证角标的五条纯规则必须有归属重划的落点。文件名都不带域名 token（仪器按「文件名 / 目录名前缀」判域，带 token 会被当成域源码，核心再 import 它就又变成一条边——与 02-10 的 `space-domain.ts` 同一考量）。
- **[R4 - 票外改动] 改 `web/src/lib/workspace-traffic.ts` 与 `web/src/lib/ark-assets.ts`**：前者是 02-10 建的流量闸，票面点名要求「复用/扩展这个网关」并补 `installSiteTrafficCollector`；后者是域内文件，票面允许改 import 方向，本票按归属重划把五条纯规则迁出并改为 re-export，域内四个调用点零改动。
- **[R4 - 判据口径] 守卫新增两条域规则按仪器同口径登记**：`traffic` 的 namePrefixes 用 `["traffic","site-traffic"]`、`ark` 用 `["ark"]`，与仪器 `DOMAIN_RULES` 完全一致；因此 `workspace-traffic.ts` / `workspace-ark.ts` / `asset-certification.ts` 三个核心文件因为文件名不带 token 才不会被误判成域内。
- **[R4 - 票面口径] `--scope all` 不是合法参数**：仪器的全量视图是「不带 `--scope`」（`--scope` 只接受域 key 列表），故第十二项验收按「不带 `--scope`」实跑，输出行的 scope 标签为 `scope=all`。
- **[R4 - 票面口径] ecommerce 组实测 0 条，未做任何动作**：按票面要求实跑确认（唯一那条 i18n 边已按 D-29 归核心），**没有**为这组新建边、也没有改判定口径。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）

- full 档位下，流量域的采集器与方舟域的客户端/分栏变成按需 chunk：流量域在网关模块级预热（启动即取回），方舟域的设置页分栏首次进入会多一次 chunk 请求（加载期显示「正在加载方舟素材库…」，与同文件里 RunningHub 分栏的既有形态一致）。
- 流量域的采集器安装从「同步」变成「域模块就位后补装」：补装前若用户触发埋点，网关会等模块到位再上报（域内 `collector` 未建立时动作会被丢弃，与改造前「采集器未安装时丢弃」的行为一致）；页面展示归因仍按「当前页面」判定。
- 方舟概览的查询键在域模块装载前用 `["ark-portraits","pending","settings"]` 兜底：那段时间查询是关着的，不产生缓存条目；域模块到位后键切回域内自己的 `arkPortraitOverviewQueryKey`（与素材库页共用同一份缓存，不会多发请求）。
- 方舟域的类型契约（`ArkPortraitOverview` / `ArkLibraryProgress`）由域内模块的函数签名推导而来；核心侧的 `ArkLibraryProgress` 与域内类型是同一份声明，域内改了映射函数的核心侧自动跟随。
- 认证角标的五条纯规则现在住在核心（`@/lib/asset-certification`），域内 `lib/ark-assets.ts` 通过 re-export 保持原导出面不变；域内的费用 / 额度 / 进度映射 / 提交拦截仍在域内。
- personal 档位下的真实渲染没验（要先生成 personal 产物再构建），本票只验到「源码形态 + 产物清单」这一层。
- 守卫只覆盖前端 traffic / ark 两域（连同 02-03 的 drama 与 02-10 的 teams）；后端实现、后端生成物与档位档案本票没碰。

## Threat Flags

- 没有新增端点、认证路径或信任边界：本票只改前端「核心 → 域」的依赖边与入口装载方式，未新增任何请求面。
- 端点行为变化：无。流量域与方舟域的 HTTP 接口路径、入参、返回结构一字未改（`web/src/services/site-traffic.ts` 与 `web/src/services/api/ark-portraits.ts` 零改动）。
- 缓存契约变化：方舟概览的查询键值逐字不变（仍是域内的 `["ark-portraits"]`），只是核心在域模块装载前用一个不会撞号的占位键兜底；设置页与素材库页、域内分栏仍共享同一份 React Query 缓存。
- 依赖方向变化：域内 `lib/ark-assets.ts` 现在 import 核心 `@/lib/asset-certification`，方向是「域 → 核心」，与仓库的依赖方向约定一致；核心不再反向静态 import 域内实现文件（域内文件只在网关的 gated 动态 import 里出现）。
- 显隐判定变化：画布节点与素材库卡片的方舟认证角标新增 `__M_ARK__` 编译期闸，personal 档位下不再渲染（full 档位逐字等价）；设置页的方舟分栏在 personal 档位下整个不存在且不发概览请求。

## Self-Check: PASSED

（16 个文件全部在盘：2 个新建核心模块 + 14 个修改，其中 12 个是票面 owned 文件 + 2 个票外文件已在 Deviations 登记；两个生成物未被改动（`git status` 里不出现，首行仍是 `// 部署档位：full`）；按指令未 `git add` / `git commit` / `git stash`；判据脚本 5 次实跑后生成物均已还原；本文件按纪律不 commit。）

## 主上下文独立复验（2026-12-07，施工方回报之外另跑一遍）

| 复验项 | 落点 | 结果 |
| --- | --- | --- |
| **全量判据（宿主 Windows 实跑）** | `DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs` | `DEPLOY_CHUNKS_OK scope=all 真FAIL=0（域专属入口全部缺席 35 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=0（无核心依赖残留） 产物字节 full=184709020 personal=182673626（差 -2035394）`，退出码 0；跑完两个入库生成物仍是 full |
| **57 → 0 的账** | 对照 02-10 后的基线 | 本票开工前全量 CORE_DEPS=12（traffic 5 + ark 7）；本票后 0。四组全部归零：drama 0（02-03）、teams 0（02-10）、ecommerce 0（D-29 归属更正）、traffic 0 + ark 0（本票） |
| **净减体** | 判定行里的产物体积差 | personal 比 full 少 **2,035,394 字节**（比 02-10 后的 -1,980,650 多减 54,744 字节）—— 真在减体，不只是计数归零 |
| **洗白自查（核心侧留了什么）** | 逐个读 2 个新核心文件 | `asset-certification.ts` 只留五条纯规则，输入只有核心的素材记录类型（`@/stores/use-asset-store`），不依赖方舟域的类型与实现；`workspace-ark.ts` 只留闸门 + 条件展开加载器 + **从域推导**的类型（`Awaited<ReturnType<...>>` / `infer`）。域内 `lib/ark-assets.ts` 保留费用/额度/进度映射/提交拦截并原样 re-export 那五条，域的四个调用点零改动 |
| **方向正确性** | 读 `lib/ark-assets.ts` 的 diff | 域文件从核心取那五条（域 → 核心），核心不再静态依赖域；`lib/ark-assets.ts` 本身仍是域文件（文件名带 ark token），没有整体改归属 core |
