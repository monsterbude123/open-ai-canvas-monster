---
phase: "02"
plan: "02-10"
status: complete
commits: 1
duration: "89m"
requirements-completed: [REQ-02, REQ-15]
batch: "02-10"
batch-check-rounds: 3
---

## One-liner

团队组的核心静态依赖清偿完毕：15 条 teams 边按 D-23「归属重划 → 接口化」逐条处置——团队域原先寄居在 `lib/team-query-keys.ts` 的共享契约（查询键、积分格式化、金额解析）整体迁到核心新建的 `web/src/lib/space-contract.ts`，纯路径解析器 `teamIdFromPath` 按票面迁进核心 `web/src/lib/workspace-routes.ts`，域内的 HTTP 客户端与界面组件改经核心新建的档位闸 `web/src/lib/space-domain.ts`（`__M_TEAMS__ ? () => import(...) : null`）动态触达；三个跨组共享文件里的 traffic（2 条）与 ark（3 条）边同票一并处置；判据 `--scope teams` 输出 `DEPLOY_CHUNKS_OK scope=teams 真FAIL=0 … CORE_DEPS=0`（personal 档位下团队域源码不再从核心源码静态回流）。

## Accomplishments

- **共享契约迁核心（新 `web/src/lib/space-contract.ts`）**：原 `web/src/lib/team-query-keys.ts` 整体迁出——`teamKeys`（查询键）、`teamCredits`（积分格式化）、`parseTeamCreditAmount`（金额解析）三个纯函数/常量落进核心契约文件；原域文件删除（不留兼容层），12 个引用点改指新路径（核心 3 处 + 域内 8 处 + 测试 harness 1 处）。文件名不带域名 token：部署档位仪器按「文件名 / 目录名前缀」判域，带 token 会被当成团队域源码，核心再 import 它就又变成一条核心依赖边。
- **路径解析器按票面归属重划（`web/src/lib/workspace-routes.ts`）**：`teamIdFromPath`（`/^\/teams\/([^/]+)(?:\/|$)/` 纯路径解析）从域内文件挪进核心工作区路由面；核心三处（`router.tsx`、`workspace-top-bar.tsx`、`workspace-sidebar-nav.tsx`）与域两处（`team-space-directory.tsx`、`team-space-switcher.tsx`）统一从 `@/lib/workspace-routes` 取，方向是「域 → 核心」；`team-query-keys.ts` 不反向 import `workspace-routes.ts`（不成环）。
- **档位闸（新 `web/src/lib/space-domain.ts`）**：核心触达团队域的唯一入口——域内 HTTP 客户端（`services/api/teams.ts`）与四个域内界面组件（`team-invitation-center`、`team-space-directory`、`team-space-switcher`、`team-asset-share-modal`）全部走 `__M_TEAMS__ ? () => import(...) : null` 的条件展开；档位关闭时整条省略为 null（不置成空函数），摇树连同 chunk 一起删掉，调用点据此抛可读错误。DTO 类型契约由域内客户端推导（`Awaited<ReturnType<TeamsApi["getSpaceCreditOverview"]>>`），核心不复制团队结构、不静态 import 域内类型边。
- **档位常量只留在网关文件**：侧栏与顶栏按既有契约（D-27 / `deploy-profile-single-source.test.ts`）不得自带 `declare const __M_` 第二套开关来源，因此动态 import 全部集中在带档位常量的 `space-domain.ts`；侧栏与顶栏的显隐仍读 `@/lib/deploy-modules` 的派生（`deployModuleEnabled("teams")`）。这一条是本票踩到并修掉的回归（见 Deviations D3）。
- **流量域的埋点入口（新 `web/src/lib/workspace-traffic.ts`）**：`trackSiteTrafficAction` 的静态 import 改经 `__M_TRAFFIC__ ? () => import("@/services/site-traffic") : null` 的档位闸；动作类型由域内客户端签名推导（`Parameters<SiteTrafficModule["trackSiteTrafficAction"]>[0]`），核心不静态依赖域内类型边；档位关闭时静默跳过（该域根本没装），不留会抛错的悬空调用。网关在模块级预热域内模块并缓存引用——采集器按「当前页面」归因，异步补报会落到跳转之后的页面上，所以调用点必须走同步路径。
- **方舟域在素材库里的三条边**：`ark-certify-modal` / `ark-portraits` / `ark-assets` 三条静态 import 改走 `__M_ARK__` 档位闸（动态 import + 组件 lazy）；方舟概览的查询键取自域内模块本身（域模块没装载前查询也是关着的，用一个不会撞号的占位键兜底），核心不复制域内的键字面量。
- **灵感域可摘半（B4 裁决落地）**：`pages/create/index.tsx:105` 的 `lazy(() => import("@/pages/inspirations"))` 改成按 inspiration 编译期常量条件展开（`__M_INSPIRATION__ ? inspirationHall() : null`）；core 半（`web/src/lib/inspirations/`）任何档位都装、没挂开关；域关闭时整个可摘半不进产物，入口随域一起消失，不留点不动的死链。仪器侧的域路径登记归 02-11。
- **源形态守卫**：`web/test/deploy-profile-core-deps.test.ts` 加了一条 teams 域规则（gate 常量 `__M_TEAMS__`、dirs 空、namePrefixes `["team"]`、无排除项），并把本票点名的核心文件与两个新建核心模块加进 `OWNED_FILES`；断言口径与仪器 `importForms()` 同口径（静态值 import、`import type` 类型边、动态 import 三种形态都算边），用例数 17 → 53。

## Task Commits

- 526d1189 feat(02-10): 团队组核心依赖清零 - 核心不再静态依赖团队域（22 文件，+322/-66）
  —— 3 新核心模块 + 1 删（`team-query-keys.ts` → `space-contract.ts`）+ 18 改

## Files

- created: `web/src/lib/space-contract.ts`（团队空间共享契约：查询键 / 积分格式化 / 金额解析）、`web/src/lib/space-domain.ts`（核心触达团队域的唯一入口：HTTP 客户端 + 四个域内界面组件的档位闸）、`web/src/lib/workspace-traffic.ts`（核心侧埋点入口 + 动作类型推导）
- deleted: `web/src/lib/team-query-keys.ts`（内容整体迁到 `space-contract.ts` 与 `workspace-routes.ts`；不留兼容层，12 个引用点改指新路径）
- modified（票面 11 个 owned 文件）: `web/src/components/layout/workspace-top-bar.tsx`、`web/src/components/layout/workspace-sidebar-nav.tsx`、`web/src/hooks/use-space-credit-overview.ts`、`web/src/hooks/use-wallet-balance.ts`、`web/src/layouts/user-layout.tsx`、`web/src/lib/workspace-routes.ts`、`web/src/pages/assets/index.tsx`、`web/src/pages/create/index.tsx`、`web/src/pages/settings/profile-pane.tsx`、`web/src/router.tsx`、`web/test/deploy-profile-core-deps.test.ts`
- modified（票外，见 Deviations D2）: `web/src/components/assets/team-asset-share-modal.tsx`、`web/src/components/layout/team-invitation-center.tsx`、`web/src/components/layout/team-space-directory.tsx`、`web/src/components/layout/team-space-switcher.tsx`、`web/src/pages/teams/index.tsx`、`web/src/pages/teams/members.tsx`、`web/src/pages/teams/wallet.tsx`、`web/test/teams-api.test.ts`
- 未改（按票面约束）: `backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts`（两个生成物保持 `// 部署档位：full` 不变）、`web/vite.config.ts`（`__M_*` 注入点原样保留）、`scripts/verify-deploy-profile-chunks.mjs`（判据口径未动）、`web/src/router.tsx` 的 drama 边（归 02-03，本票只动 teams 边）

## 逐文件处置记录（哪条边 → D-23 哪一档 → 具体改法 → full 档位行为如何保持不变）

| owned 文件 | 域边 | D-23 档位 | 具体改法 | full 档位行为不变的理由 |
| --- | --- | --- | --- | --- |
| `components/layout/workspace-top-bar.tsx` | 3 条 teams：`@/lib/team-query-keys`（`teamCredits` + `teamIdFromPath`）、`./team-invitation-center`（`openTeamInvitations`）、`./team-space-directory`（`openSpaceDirectory`） | 归属重划（纯契约）+ 接口化（域内组件入口） | `teamCredits` → `@/lib/space-contract`；`teamIdFromPath` → `@/lib/workspace-routes`；两个入口函数改经 `@/lib/space-domain` 的 `loadTeamInvitationCenter()` / `loadTeamSpaceDirectory()` 动态取得 | 顶栏的团队入口仍由 `deployModuleEnabled("teams") && teamsEnabled` 两道闸串联控制（编译期 AND 运行期，运行期 flag 语义未改）；按钮位置、文案、积分显示逻辑逐字不变；点击改为「先取模块再派发事件」，事件名与派发方式不变（域内模块的 `openTeamInvitations` / `openSpaceDirectory` 原样保留） |
| `components/layout/workspace-sidebar-nav.tsx` | 2 条 teams：`@/lib/team-query-keys`（`teamIdFromPath`）、`./team-space-switcher`（`TeamSpaceSwitcher`）；1 条 traffic：`@/services/site-traffic`（`trackSiteTrafficAction`） | 归属重划（路径解析器）+ 接口化（域内组件、埋点入口） | `teamIdFromPath` → `@/lib/workspace-routes`；切换器改 `lazy(() => loadTeamSpaceSwitcher()...)`，加载期用原品牌链接兜底；埋点改走 `@/lib/workspace-traffic` 的同名网关（`trackSiteTrafficAction`），调用点逐字保持原样 | 侧栏「公司与团队」条目、三闸判定（`sidebarEntryVisible`）与团队空间视图逐字不变；切换器仍只在 `user && teamsAvailable` 时出现；埋点调用点逐字不变（动作字面量、同步顺序都照旧，采集器按「当前页面」归因不受影响），只有 import 路径从域内模块换成核心网关 |
| `hooks/use-space-credit-overview.ts` | 2 条 teams：`@/lib/team-query-keys`（`teamKeys`）、`@/services/api/teams`（`getSpaceCreditOverview`） | 归属重划（查询键契约）+ 接口化（HTTP 客户端） | `teamKeys` → `@/lib/space-contract`（键值逐字不变，与团队页共享同一份 React Query 缓存）；取数改 `await loadTeamsApi()`；`enabled` 补上 `deployModuleEnabled("teams")` | 查询键、staleTime、refetch 间隔、retry 语义不变；团队域没装载时不再发一次必然失败的请求（档位闸与运行期开关串联，运行期 flag 仍在） |
| `hooks/use-wallet-balance.ts` | 1 条 teams：`@/services/api/teams`（`getTeamWallet`） | 接口化（HTTP 客户端） | `getTeamWallet` → `(await loadTeamsApi()).getTeamWallet(...)` | 只有在团队空间路径（`workspaceTeamId`）下才走团队接口，判定条件不变；个人钱包路径逐字不变；团队域没装载时这里抛的是可读错误（原来是不存在的端点报错） |
| `layouts/user-layout.tsx` | 2 条 teams：`@/components/layout/team-invitation-center`（`TeamInvitationCenter`）、`@/components/layout/team-space-directory`（`TeamSpaceDirectoryHost`） | 接口化（域内组件入口） | 两个宿主组件改 `lazy(() => loadTeamInvitationCenter()/loadTeamSpaceDirectory()...)`，包在 `<Suspense fallback={null}>` 里；渲染条件补上 `deployModuleEnabled("teams")` | 宿主仍在 `!adminWorkspace && userId && teamsEnabled` 时挂载，key（按 userId 重挂）不变；两个宿主本身是模态 / 浮标，加载期无可见内容；域关闭时这两个宿主随域一起消失（原行为是个人档位下仍会挂载） |
| `lib/workspace-routes.ts` | 1 条 teams：`./team-query-keys`（`teamIdFromPath`） | 归属重划（纯路径解析器） | 函数体整体搬进本文件，语义逐字不变；本文件不再 import 域内模块 | `workspaceTeamId` 的取值时机与算法不变（仍是模块加载时读 `window.location.pathname`）；`workspacePath` / `workspacePagePath` / `workspaceApiPath` / `isSpatialWorkbenchPath` 未动 |
| `lib/team-query-keys.ts` | 文件整体（teams 域命名空间里的纯契约） | 归属重划（域文件整体改归核心，移出域命名空间） | 文件删除；`teamKeys` / `teamCredits` / `parseTeamCreditAmount` → `@/lib/space-contract`，`teamIdFromPath` → `@/lib/workspace-routes`；12 个引用点（核心 3 + 域内 8 + 测试 1）改指新路径 | 三个函数体逐字搬迁，未改一行逻辑；查询键字面量（`["teams", userId, …]`）与缓存语义不变——团队页与核心 hook 仍共享同一份 React Query 缓存；不留兼容层（仓库 AGENTS.md：不为旧接口加兼容层） |
| `pages/assets/index.tsx` | 1 条 teams：`@/components/assets/team-asset-share-modal`；3 条 ark：`lib/ark-assets`、`api/ark-portraits`、`./ark-certify-modal` | 接口化（域内组件与 HTTP 客户端入口） | 团队共享弹窗改 `lazy(() => loadTeamAssetShareModal()...)`；方舟两个模块改 `__M_ARK__ ? () => import(...) : null` 的档位闸，认证弹窗改 gated lazy；方舟概览的查询键取自域内模块（模块没装载前查询是关着的，用不会撞号的占位键兜底）；`teamsEnabled` 补上 `deployModuleEnabled("teams")` | 素材库的团队共享入口仍在批量工具条（`onShareTeam` 传参不变）；方舟认证角标与「方舟认证」按钮仍由服务端 `enabled` 决定（`arkEnabled` 来源不变）；两个域关闭后素材库里不留团队共享弹窗与方舟认证区块的空壳入口 |
| `pages/create/index.tsx` | 1 条 teams：`@/components/layout/team-space-directory`（`PersonalSpaceCreditOverview`）；1 条 traffic：`@/services/site-traffic`；1 条 inspiration（B4 可摘半）：`@/pages/inspirations` | 接口化（域内组件、埋点入口）+ 归属重划（灵感域可摘半按 B4 裁决 gate） | 「我的空间积分」改 `lazy(() => loadTeamSpaceDirectory()...)`；埋点改走 `@/lib/workspace-traffic` 的同名网关，调用点逐字保持原样；灵感大厅改 `__M_INSPIRATION__ ? inspirationHall() : null`（条件展开，域关闭时该 import 语句不产生） | 创作页布局与空态不变；core 半的 `lib/inspirations/`（catalog / daily-order / resolve）任何档位都装、没挂开关；inspiration 域关闭时大厅入口随域一起消失，不留死链；提交动作的埋点仍在提交前触发 |
| `pages/settings/profile-pane.tsx` | 1 条 teams：`@/components/layout/team-space-directory`（`PersonalSpaceCreditOverview`） | 接口化（域内组件入口） | 改 `lazy(() => loadTeamSpaceDirectory()...)`，渲染条件补上 `deployModuleEnabled("teams")` | 「我的空间积分」区块的位置与内部显隐判定（`features.teamsEnabled && creditsEnabled`）不变；域关闭时该区块随域一起消失 |
| `router.tsx` | 1 条 teams：`@/lib/team-query-keys`（`teamIdFromPath`） | 归属重划（随 T2 的路径解析器迁移消失） | 改从 `@/lib/workspace-routes` 取 | root 路由的 loader / shouldRevalidate 判定逐字不变（仍是 `teamIdFromPath(pathname) !== workspaceTeamId`）；02-03 已在本文件处理过的 drama 边（Suspense fallback 换核心侧 `WorkspaceRouteLoader`）本票未动 |
| `test/deploy-profile-core-deps.test.ts` | 守卫：teams 域规则 + 本票点名文件 | — | `DOMAINS` 加一条 teams 规则（gate `__M_TEAMS__`、dirs 空、namePrefixes `["team"]`、无排除项）；`OWNED_FILES` 加本票 9 个核心文件 + 2 个新建核心模块（`lib/space-contract.ts`、`lib/space-domain.ts`） | 断言逻辑与仪器 `importForms()` 同口径：静态值 import、`import type` 类型边、动态 import 三种形态都算边；「被计数的边一条都不剩」；用例数 17 → 53 |

## Verification

| 验收项 | 退出码 | 末行 / 实测 |
| --- | --- | --- |
| `DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs --scope teams` | 0 | `DEPLOY_CHUNKS_OK scope=teams 真FAIL=0（域专属入口全部缺席 8 个） CORE_DEPS=0（无核心依赖残留） 产物字节 full=184705166 personal=182724854（差 -1980312）` |
| `node --test --test-reporter=tap web/test/deploy-profile-core-deps.test.ts` | 0 | `# pass 53` / `# fail 0`（宿主 node v22 需 `--experimental-strip-types`） |
| `bun test web/test/deploy-profile-core-deps.test.ts` | 0 | `53 pass` / `0 fail` |
| `cd web && bun run typecheck` | 0 | `$ tsc --noEmit`（无其它输出） |
| `cd web && bun run lint` | 0 | `$ eslint src test`（无其它输出） |
| 受影响既有用例复跑（7 个文件） | 0 | `102 pass` / `0 fail`：`deploy-profile-single-source`、`agent-runtime-console`、`deploy-profile-core-deps`、`teams-api`、`deploy-profile-drama-previs`、`workspace-route-loading`、`workspace-sidebar-storage` |
| 全量 `web/test`（555 个测试文件） | 1 | 约 3790 条通过 / 24 条失败；把失败文件逐个单跑复验后，**22 条稳定复现**（分布在 14 个文件），另 3 条单跑通过（CPU 争用下的 flaky）。逐条归因见下——**全部落在本票没碰过的文件上** |
| `node scripts/verify-deploy-profile-generated.mjs` | 0 | `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8` |
| `git status --short` | 0 | 两个生成物（`backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts`）都不出现；首行仍是 `// 部署档位：full` |

- **票面 batch_verify（原文照跑）**：`DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs --scope teams > /tmp/vt-02-10-batch.out 2>&1 && grep -qE "^DEPLOY_CHUNKS_OK" … && grep -qE "^DEPLOY_CHUNKS_OK.*CORE_DEPS=0" … && node --test --test-reporter=tap web/test/deploy-profile-core-deps.test.ts > … && grep -q "^# fail 0" …` → 退出码 0（判据行与守卫末行均命中）。
- **判据跑了 3 轮 teams 口径 + 2 轮三域交叉口径**：① 开工前基线（`--scope teams,traffic,ark`：teams 15 条 + traffic 2 条 + ark 3 条 = 20 条落在本票的三个共享文件里，合计 32 条）；② 改完第一版（`--scope teams` → CORE_DEPS=0）；③ 修完 D-27 契约回归后复跑（`--scope teams` → CORE_DEPS=0）；④ 修完 D-27 后补一轮三域交叉（`--scope teams,traffic,ark` → 剩 12 条，全部落在 02-04 的文件里）；⑤ 修完 D-4 埋点契约后终轮（`--scope teams` → CORE_DEPS=0）。每轮跑完都用 `git status --short` 自查两个生成物已还原（终态：两个生成物都不出现在 `git status` 里，首行仍是 `// 部署档位：full`）。
- **全量测试失败集合（22 条稳定复现 + 3 条 flaky，逐条归因）**——宿主 Windows 上 Bun 1.3.14 跑全量会段错误崩掉（`panic(main thread): Segmentation fault`，Bun 自身的 bug），所以分 4 批 + 补跑完成 555 个测试文件：
  - **宿主 CRLF 检出的源码文本断言（断言写 `\n`，工作树是 `\r\n`）**——共 11 条，分布在 `agent-panel-layout`、`canvas-keyboard`、`canvas-media-performance`（2）、`canvas-resource-mention-editor`、`canvas-workspace-sidebar`、`director-template-mode-wiring`、`settings-preference-spacing`、`workspace-menu-density`（2）、`workspace-sidebar-checkin`。这些用例读的是画布 / 导演 / 设置 / 侧栏卡片的源码与 CSS，**没有一个读本票改过的文件**。
  - **Windows 路径分隔符（2 条）**：`http-ownership.test.ts` 用 `relative()` 得到 `services\api\request.ts`（反斜杠），与白名单里的正斜杠路径比不上 → 误判 `services/api/*` 越权。断言的源文件本票没碰。
  - **5s 超时（3 条，单跑也超时）**：`drama-create-platform-preset.test.ts`（5290ms）、`provider-neutral-generation-effects.test.ts`（2 条，各 5010ms）。与本票无关。
  - **行为性失败（5 条）**：`canvas-sync-progress.test.ts` 的双端输入租约用例（断言「拒绝端保持可编辑」，实跑拿到 resolved）。该文件只 import `services/canvas-edit-leases` / `services/api/user-data` / `lib/canvas/canvas-task-mutation`，本票没碰。
  - **Docker 引导（1 条）**：`inspiration-content-package.test.ts` 的「source bootstrap installs offline and repacks byte-for-byte」，与本票无关。
  - **flaky（3 条，单跑通过）**：`logical-image-size.test.tsx`、`thinking-level-drag.test.tsx`、`skills-user-access.test.tsx`（后者只 import `@/services/api/drama` 与 `@/services/api/skills`）。
  - 本票引入过的 2 条回归（`deploy-profile-single-source.test.ts` 的「档位标记只有一份来源」、`agent-runtime-console.test.ts` 的「侧栏条目按档位常量」）与 2 条埋点接线回归（`site-traffic.test.ts`）在过程中出现过，已在同批修掉（见 Deviations D3 / D4），复跑后不再出现。
- **未验到的**：personal 档位下的真实浏览器渲染（本票签入的是 full 档位生成物，personal 产物要由 `cmd/deploy-profile` 生成后重新构建才能看）——本票只验到「源码形态 + 产物清单」这一层；域关闭时团队宿主组件的懒加载时序（首次点击的补挂机制）只有源码级论证，没有浏览器实测。

## Deviations from Plan

- **[R4 - 票外新建文件] 新建 3 个核心模块**（`web/src/lib/space-contract.ts`、`web/src/lib/space-domain.ts`、`web/src/lib/workspace-traffic.ts`）：票面 files_modified 只列了 11 个既有核心文件 + 守卫测试。归属重划必须要有落点，而这三个文件是「只含通用常量 / 纯函数」的域内容迁出后的新家，以及动态 import 必须待着的档位闸网关。三个文件都不含第二套开关来源：`__M_TEAMS__` / `__M_TRAFFIC__` 仍由 vite define 注入，UI 显隐仍读 `@/lib/deploy-modules` 的派生。
- **[R4 - 票外删除/改动] 删掉 `web/src/lib/team-query-keys.ts`、改 8 个域文件与 1 个测试 harness 的 import 路径**：`team-query-keys.ts` 的内容整体迁到核心契约，域内调用点（`team-space-directory`、`team-space-switcher`、`team-invitation-center`、`team-asset-share-modal`、`pages/teams/{index,members,wallet}`）与测试 harness（`web/test/teams-api.test.ts`）改指新路径。**不留兼容层**（仓库 AGENTS.md）。域内调用点除 import 路径外零改动。
- **[R4 - 票外改动] 两个域内宿主组件加了「待打开请求」补偿**：核心侧的入口函数改异步取模块后，宿主组件可能比触发方晚挂载（`team-space-directory.tsx`、`team-invitation-center.tsx` 各自在模块级记一次 `pendingOpen`，宿主挂载时补上）。不加这一条，域关闭时第一次点击会落空——这属于「full 档位行为逐字不变」的必要补偿，不是新功能。
- **[R4 - 判据口径] 守卫的 teams 域规则按仪器同口径登记**：`DOMAINS` 里加的 teams 规则用 `namePrefixes: ["team"]`（与仪器 `DOMAIN_RULES.teams` 一致），因此 `lib/space-contract.ts` / `lib/space-domain.ts` / `lib/workspace-traffic.ts` 这三个核心文件因为文件名不带 token 才不会被误判成域内——这一点写进了文件头注释，免得后人「顺手」给它们改名。
- **[R4 - 既有契约] 侧栏与顶栏不得自带 `declare const __M_`**：第一版把档位闸直接写在侧栏与顶栏里，被 `deploy-profile-single-source.test.ts`（D-27 的「档位标记只有一份来源」）与 `agent-runtime-console.test.ts` 判红。改为：动态 import 集中在带档位常量的 `space-domain.ts`，侧栏与顶栏只读 `@/lib/deploy-modules` 的派生。两道闸（编译期档位 AND 运行期 flag）的串联关系未变。
- **[R4 - 既有契约] 埋点接线必须保持原有调用形态**：`site-traffic.test.ts` 断言 `pages/create/index.tsx` 里恰好一处 `trackSiteTrafficAction(`、侧栏里两行字面量 `if (item.to === …) trackSiteTrafficAction("open_create")`。第一版把核心侧入口改名成 `trackWorkspaceTraffic` 并加了 `await`，被判红。改为：核心网关沿用域内同一个公开名 `trackSiteTrafficAction`，调用点逐字保持原样（只换 import 路径），归因顺序因此不变。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）

- full 档位下，团队域的 HTTP 客户端与四个界面组件变成按需 chunk：首次「打开空间目录 / 打开团队邀请 / 切换空间 / 团队共享」会多一次 chunk 请求；宿主组件的挂载也从同步变成懒加载（加载期用原品牌链接兜底，模态类宿主加载期无可见内容）。行为与顺序不变，但加载时机变了（这是档位闸机制的固有代价，01-19 的 `drama-previs` 闸位已是同一形态）。
- 团队域的宿主组件与切换器现在是 lazy 组件：React.lazy 的身份在模块顶层固定，行为与同步 import 一致；但「首次点击落在 chunk 加载完成之前」这一窗口由域内模块的 `pendingOpen` 补偿机制兜底（只报事实，未做浏览器实测）。
- 方舟概览的查询键在域模块装载前用一个占位键（`["ark-portraits", "pending"]`）兜底：那段时间查询是关着的，不会产生缓存条目；域模块到位后键切回域内自己的值。
- 侧栏的埋点上报改成了「核心网关同步转发」：网关在模块级预热域内模块并缓存引用，调用点因此仍走同步路径，采集器按「当前页面」归因的顺序与今天一致；personal 档位下不再上报（该域没装）。
- personal 档位下的真实渲染没验（要先生成 personal 产物再构建），本票只验到「源码形态 + 产物清单」这一层。
- 守卫只覆盖前端 teams 域；后端 teams 实现、后端生成物与档位档案本票没碰。

## Threat Flags

- 没有新增端点、认证路径或信任边界：本票只改前端「核心 → 域」的依赖边与入口装载方式，未新增任何请求面。
- 端点行为变化：无。团队域与方舟域的 HTTP 接口路径、入参、返回结构一字未改（DTO 定义全部留在域内 `services/api/teams.ts` / `services/api/ark-portraits.ts`）。
- 缓存契约变化：`teamKeys` 的键值逐字不变，只是定义位置从域内文件挪到核心契约文件——团队页与核心的空间积分 hook 仍共享同一份 React Query 缓存。
- 依赖方向变化：域内文件现在 import 核心契约（`@/lib/space-contract`、`@/lib/workspace-routes`），方向是「域 → 核心」，与仓库的依赖方向约定一致；核心不再反向 import 域内实现文件。

## Self-Check: PASSED

（23 个文件全部在盘：3 个新核心模块 + 1 个删除 + 19 个修改；两个生成物未被改动（`git status` 里不出现，首行仍是 `// 部署档位：full`）；按指令未 `git add` / `git commit` / `git stash`，本文件按纪律不 commit。）

## 主上下文独立复验（2026-12-07，施工方回报之外另跑一遍）

| 复验项 | 落点 | 结果 |
| --- | --- | --- |
| **判据（宿主 Windows 实跑）** | `DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs --scope teams` | 判定行 `DEPLOY_CHUNKS_OK scope=teams 真FAIL=0（域专属入口全部缺席 8 个） CORE_DEPS=0（无核心依赖残留） 产物字节 full=184705253 personal=182724753（差 -1980500）`，退出码 0；跑完两个入库生成物仍是 full |
| **全量判据（容器 LF 检出）** | 同脚本不带 `--scope` | `DEPLOY_CHUNKS_BLOCKED_CORE_DEPS scope=all 真FAIL=0（域专属入口全部缺席 32 个） CORE_DEPS=12` —— **57 → 12**，剩下的 12 条正是 02-04 的范围（ark 7 + traffic 5），与票面拆分完全吻合 |
| **洗白自查（核心侧留了什么）** | 逐个读 3 个新核心文件 | `space-contract.ts` 只有查询键 / 积分格式化 / 金额解析三个纯函数与常量；`space-domain.ts` 只有档位闸 + 条件展开加载器 + **从域推导**的类型（`Awaited<ReturnType<TeamsApi["getSpaceCreditOverview"]>>`）；`workspace-traffic.ts` 只有闸门 + 缓存 + 推导出的动作类型。域的实现（`services/api/teams.ts`、`pages/teams/**`、`team-space-*`、`team-invitation-center`、`team-asset-share-modal`）全部留在域内 |
| **全量 web:test（施工方在宿主跑出 22 条红）** | 容器 LF 检出跑 `bun test` | **3903 pass / 0 fail**（退出码 0）。宿主那 22 条（CRLF 源码文本断言 11、Windows 路径分隔符 2、5s 超时 3、canvas 租约 5、Docker 引导 1）全部落在本票没碰过的文件上，且在 LF 检出下不复现 —— 属宿主检出噪音，不是回归 |
| **失败集合差分的两个基线** | 对比 | 容器 LF 检出：02-03 提交 3867/0 → 02-10 提交 3903/0（+36 = 守卫 17→53）；宿主 CRLF 检出：22 条既存噪音（与 02-03 同源） |
