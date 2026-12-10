---
phase: "02"
plan: "02-03"
status: complete
commits: 1
duration: "80m"
requirements-completed: [REQ-02, REQ-15]
batch: "02-03"
batch-check-rounds: 3
---

## One-liner

短剧组的核心静态依赖清偿完毕：画布核心对短剧域的 23 条 import 边按 D-23「归属重划 → 接口化」逐条处置——共享契约（查询键、标签、错误原因、跳转参数、画布侧节点读数、设定查询 hook）迁到核心新建的 `web/src/lib/canvas/canvas-short-drama-{api,contract,nodes,cast}.ts`，域内 HTTP 客户端与投送排布改经 `__M_DRAMA__ ? () => import(...) : null` 的档位闸动态触达；判据 `--scope drama` 的判定行为 `DEPLOY_CHUNKS_OK … CORE_DEPS=0 … 真FAIL=0`（personal 档位下短剧域源码不再从核心源码静态回流）。

## Accomplishments

- **核心 ↔ 短剧域的接口（新 `web/src/lib/canvas/canvas-short-drama-api.ts`）**：域内 HTTP 客户端的唯一入口 `loadDramaApi()`，内部是 `__M_DRAMA__ ? () => import("@/services/api/drama") : null`（沿用 `use-canvas-previs.ts:31` 的既有闸位形态：档位关闭时整条省略为 null，不置空函数）；短剧 DTO 的类型契约由该模块的类型推导给出（`Awaited<ReturnType<DramaApi["getDrama"]>>` 这一类），核心因此**不再重复声明也不静态 import** 短剧结构。
- **共享契约（新 `web/src/lib/canvas/canvas-short-drama-contract.ts`）**：查询键 `dramaKeys`、标签与数字格式、错误原因 `DRAMA_ERROR_REASON`、短剧↔画布的跳转参数与定位对象（`DRAMA_CANVAS_*`、`parseDramaCanvasFocus`、`parseDramaCanvasEditor`、`encodeDramaCanvasFocus`）、素材条目类型、预演请求 `DramaPrevisRequest` 迁到这里；原域文件 `web/src/lib/drama/drama-format.ts`、`drama-query-keys.ts`、`use-drama-cast.ts` 删除（不留兼容层），17 个域内调用点改指核心路径。
- **画布侧读数（新 `web/src/lib/canvas/canvas-short-drama-nodes.ts`）**：只读节点 metadata 的纯函数（`dramaRefOf`、`dramaSettingNodes`、`isDramaNodeStale`、`defaultDramaAdoptTarget`、`canvasStoryboardToDramaSource`）与四个视图类型（`DramaProjectionMedia`、`DramaCanvasPresence`、`DramaCurrentMedia`、`DramaAdoptTarget`）从域内投影模块拆出——这些函数不认识短剧数据，核心要同步用（render 期的 useMemo 与弹窗默认值），不能等域模块装载。
- **设定查询（新 `web/src/lib/canvas/canvas-short-drama-cast.ts`）**：`useDramaCast` / `dramaIsWorking` 迁到核心，取数改走 `loadDramaApi()`；域内 `lib/drama/use-drama-cast.ts` 删除，制作台改从核心路径引入同一份实现（同一份 React Query 缓存键，两侧仍共享同一份缓存）。
- **域内能力仍留在域内**：`services/api/drama.ts`（HTTP 客户端与全部 DTO）、`lib/canvas/drama-canvas-projection.ts`（把短剧对象排成节点与连线）、`lib/canvas/drama-previs.ts`、`services/drama-canvas.ts`（副作用）、`pages/projects/**`（制作台）全部留在短剧域，personal 档位下不进产物；核心只在 async 上下文里经档位闸动态 import 它们（`loadDramaProjection()` / `loadDramaCanvas()`），没有把域模块整体改归属成 core。
- **主题皮肤随域装载**：`themes/longying-ink/index.ts` 不再 import `drama.css`；该皮肤由短剧域的共享模块 `pages/projects/drama-shared.tsx` 引入（制作台/新建/详情/工作室页都经它）。
- **路由工厂**：`router.tsx` 的 Suspense fallback 换成核心侧通用 loader（`deferred(<ProjectDetailPage />)`，缺省即 `<WorkspaceRouteLoader />`），顶层 `StudioOpening` 静态 import 整条消失；品牌屏仍在 `pages/projects/detail.tsx:467`。teams 边按票面留给 02-10，未动。
- **源形态守卫（新 `web/test/deploy-profile-core-deps.test.ts`）**：与判据仪器 `importForms()` 同口径扫全量核心源码——静态值 import、`import type` 类型边、动态 import 三种形态都算边；断言「核心对短剧域只有被档位常量 gate 的动态 import」，静态值与类型边一律红；逐个点名文件单独断言（13 个文件各一条用例），并断言扫描确实跑起来了（用例数 0 = 红）。域规则与点名文件清单集中在 `DOMAINS` / `OWNED_FILES` 两个常量里，02-04 / 02-10 直接追加。

## Task Commits

- 72c879d5 feat(02-03): 短剧域核心依赖清零 - 画布核心不再静态依赖短剧域（40 文件，+602/-302）
  —— 4 新核心模块 + 1 新守卫 + 3 删 + 32 改（含主上下文补的 4 个测试 harness）

## Files

- created: `web/src/lib/canvas/canvas-short-drama-api.ts`（档位闸 + HTTP 客户端入口 + DTO 类型契约）、`web/src/lib/canvas/canvas-short-drama-contract.ts`（共享常量与纯函数）、`web/src/lib/canvas/canvas-short-drama-nodes.ts`（画布侧节点读数）、`web/src/lib/canvas/canvas-short-drama-cast.ts`（设定查询 hook）、`web/test/deploy-profile-core-deps.test.ts`（node:test 17 条）
- deleted: `web/src/lib/drama/drama-format.ts`、`web/src/lib/drama/drama-query-keys.ts`、`web/src/lib/drama/use-drama-cast.ts`（内容迁到核心契约；不留兼容层，域内调用点改指新路径）
- modified（票面 9 个 owned 文件）: `web/src/components/canvas/canvas-cloud-agent-panel.tsx`、`web/src/components/canvas/canvas-drama-adopt-modal.tsx`、`web/src/components/canvas/canvas-drama-sidebar.tsx`、`web/src/hooks/use-workspace-document-title.ts`、`web/src/pages/canvas/project.tsx`、`web/src/pages/canvas/use-canvas-drama.ts`、`web/src/pages/canvas/use-canvas-previs.ts`、`web/src/router.tsx`、`web/src/themes/longying-ink/index.ts`
- modified（票外，见 Deviations D2）: `web/src/lib/canvas/drama-canvas-projection.ts`、`web/src/lib/canvas/drama-previs.ts`、`web/src/services/api/drama.ts`、`web/src/services/drama-canvas.ts`、`web/src/lib/drama/asset-usage.ts`、`web/src/lib/drama/drama-summary-query.ts`、`web/src/pages/projects/drama-shared.tsx`、`web/src/pages/projects/studio/`（asset-transfer、chapter-picker、chapter-rename-button、episode-delete-modal、episode-rename-modal、episode-rewrite-modal、panels、project-asset-audit、queue-bar、segment-project-images、studio-model-menu、take-list、use-studio）
- 未改（按票面约束）: `backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts`（两个生成物保持 `// 部署档位：full` 不变）、`web/vite.config.ts`（`__M_*` 注入点原样保留）、`scripts/verify-deploy-profile-chunks.mjs`（判据口径未动，沿用 D-29 的 i18n 排除项）、`web/src/i18n/areas.ts`（D-29 明确不许动）、`web/src/router.tsx` 的 teams 边（归 02-10）

## 处置记录（逐个 owned 文件：哪条 drama 边 → D-23 哪一档 → 具体改法 → full 档位行为怎么保住）

| owned 文件 | drama 边 | D-23 档位 | 具体改法 | full 档位行为不变的理由 |
| --- | --- | --- | --- | --- |
| `components/canvas/canvas-cloud-agent-panel.tsx` | 1 条：`@/lib/drama/drama-query-keys` | 归属重划 | `dramaKeys` 迁核心契约 `canvas-short-drama-contract.ts`，本文件改从核心路径 import | 查询键字面量与失效语义逐字不变（同一份 `["drama", projectId, …]`），失效调用点不动 |
| `components/canvas/canvas-drama-adopt-modal.tsx` | 4 条：projection（`defaultDramaAdoptTarget`+类型）、drama-format（标签）、drama-query-keys、api/drama（4 个写接口 + 3 个类型） | 归属重划（读数/标签/键/类型）+ 接口化（HTTP 客户端） | 读数与类型 → `canvas-short-drama-nodes.ts`/`canvas-short-drama-api.ts`；标签/键/错误原因 → `canvas-short-drama-contract.ts`；`getDramaEpisode`/`getDramaCastImpact`/`setDramaCastImage`/`adoptDramaSegmentVideo` → `const api = await loadDramaApi()` 后调用（`submit` 的 try 内先取模块再调接口） | 调用顺序、入参、成功/失败分支与提示文案逐字不变；模块取得方式从静态 import 变成同路径动态 import，`DRAMA_ERROR_REASON.segmentChanged` 的判等逻辑不变 |
| `components/canvas/canvas-drama-sidebar.tsx` | 4 条：同上四组 | 归属重划 + 接口化 | 同上；`getDramaEpisode` 走 `loadDramaApi()` | 侧栏渲染、排序、投送按钮与提示不变；查询键与 staleTime/refetchInterval 不动 |
| `hooks/use-workspace-document-title.ts` | 2 条：drama-query-keys、api/drama 的 `DramaSummary` 类型边 | 归属重划 | `dramaKeys` 迁核心；`DramaSummary` 改从核心契约 `canvas-short-drama-api.ts` 的推导别名取（不复制结构、不静态 import 域文件） | 标题取值路径不变（仍是 `queryClient.getQueryData(dramaKeys.summary(id))?.project?.name`） |
| `pages/canvas/project.tsx` | 1 条：projection 的 `canvasStoryboardToDramaSource` | 归属重划（只读画布节点 metadata 的纯函数） | 函数迁到 `canvas-short-drama-nodes.ts`，域内投影模块保留其余函数 | 输出的 `{"shots":[…]}` JSON 与段数逐字不变（函数体整体搬迁，未改逻辑） |
| `pages/canvas/use-canvas-drama.ts` | 7 条：projection、drama-format、drama-query-keys、use-drama-cast、api/drama、services/drama-canvas、drama-previs 类型边 | 归属重划（键/标签/画布侧读数/设定查询 hook）+ 接口化（HTTP 客户端、投送排布、素材登记） | 键与标签 → 核心契约；`dramaSettingNodes`/`isDramaNodeStale` 与 4 个视图类型 → `canvas-short-drama-nodes.ts`；`useDramaCast`/`dramaIsWorking` → `canvas-short-drama-cast.ts`；`getDrama`/`getDramaEpisode`/`listDramaCast`/`listDramaTakes` → `loadDramaApi()`；`buildDramaCastNode`/`placeDramaCastGroups`/`buildDramaSegmentGroup`/`appendSegmentImages`/`buildDramaFinalNode`/`dramaPlacement` 等投送排布 → `await loadDramaProjection()`；`ensureDramaCanvasAssets` → `await loadDramaCanvas()`；`DramaPrevisRequest` 类型 → 核心契约 | 投送流程、并发上限（8 张一批）、缓存键、提示文案与调用时序不变；域内模块改为按需加载（同一模块、同一路径），`useMemo` 里的同步读数（设定节点/过期判定）仍同步可用 |
| `pages/canvas/use-canvas-previs.ts` | 3 条：drama-previs 类型边、drama-canvas-projection、services/drama-canvas | 接口化 | `DramaPrevisRequest` 类型 → 核心契约；`dramaSegmentPrompt`/`dramaCastAssetCategory` → `await loadDramaProjectionModule()`；`ensureDramaCanvasAssets` → `await loadDramaCanvas()`；既有 `loadDramaPrevisModule` 闸位原样保留 | 既有 01-19 的 4 条断言（唯一动态 import 站点、闸位形态、关闭态报错文案、账号切换校验之前发起）全部仍绿；投送顺序不变 |
| `router.tsx` | 1 条：`@/pages/projects/studio/studio-opening` 的顶层静态 import | 归属重划（Suspense fallback 换成核心侧通用 loader） | 按票面 T3：`deferred(<ProjectDetailPage />, <StudioOpening />)` → `deferred(<ProjectDetailPage />)`（缺省即核心侧 `<WorkspaceRouteLoader />`），删掉顶层 import；**不改 lazy** | 品牌屏仍在 `pages/projects/detail.tsx:467`（域内文件，personal 档位整体不进产物）；只换掉「路由尚未解析时的那一帧」；teams 边未动 |
| `themes/longying-ink/index.ts` | 1 条：`themes/longying-ink/drama.css` | 归属重划（短剧皮肤随短剧页面装载） | 主题索引不再 import；改由短剧域共享模块 `pages/projects/drama-shared.tsx` 引入 | 选择器仍带 `:root[data-skin="longying-ink"]` 前缀（特异性高于域内 `pages/projects/drama.css`），加载顺序变化不改变覆盖结果；核心侧没有任何文件用这批类名（`canvas-cloud-agent-panel.tsx` 用的 `drama-topbar-icon/-command` 由域内 `pages/projects/drama.css` 定义） |

## Verification（票面 verify 的实测结果）

| 票面 verify | 退出码 | 末行 |
| --- | --- | --- |
| `DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs --scope drama` | 0 | `DEPLOY_CHUNKS_OK scope=drama 真FAIL=0（域专属入口全部缺席 10 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=0（无核心依赖残留） 产物字节 full=184686614 personal=182801079（差 -1885535）` |
| `node --test --test-reporter=tap web/test/deploy-profile-core-deps.test.ts`（Node v24.9.0） | 0 | `# pass 17` / `# fail 0` |
| 同上（宿主默认 node v22.14.0 需加 `--experimental-strip-types`：该版本默认不剥离 TS 类型） | 0 | `# pass 17` / `# fail 0` |
| `bun test web/test/deploy-profile-core-deps.test.ts` | 0 | ` 17 pass` / ` 0 fail` |
| `cd web && bun run typecheck` | 0 | `$ tsc --noEmit`（无其它输出） |
| `cd web && bun run lint` | 0 | `$ eslint src test`（无其它输出） |
| `node scripts/verify-deploy-profile-generated.mjs` | 0 | `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8` |
| `git status --short` | 0 | 两个生成物（`backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts`）都不出现 |

- 判据跑了 3 轮（改动完成后、prettier 格式化后、行尾恢复 CRLF 后各一轮），三轮判定行逐字相同，退出码都是 0；后两轮只改排版与行尾，不改语义。
- 受影响的既有用例复跑：`bun test test/deploy-profile-drama-previs.test.ts test/deploy-profile-single-source.test.ts test/agent-runtime-console.test.ts test/admin-ui-regressions.test.ts test/workspace-route-loading.test.ts` → 退出码 0，` 54 pass` / ` 0 fail`；连同本票守卫一起跑 6 个文件 → ` 71 pass` / ` 0 fail`。
- 已知噪声（非本票回归）：`admin-ui-regressions.test.ts` 的「请求日志按记录时间展示，在排障视图直接显示作品尺寸、执行和结果」用例在本机偶发 5s 超时（单跑 3.1s 通过；整组 6 文件同跑时视机器负载在 5s–11s 之间抖动，空载重跑即 `71 pass` / `0 fail`）——该用例只 import `src/pages/admin/logs/log-columns`，不碰本票任何文件，与 02-02 SUMMARY 记的是同款 flaky。
- **批级检查（PLAN 的 `batch_verify`）本票没按批跑**：其中 `bun scripts/verify-before-push.mjs --only web` 按编排层指示不在宿主跑（宿主 CRLF 检出，格式类检查会满屏假失败），由主上下文在容器内 LF 检出统一跑；本票跑了票面 verify + 受影响用例复跑。
- **未验到的**：personal 档位下的真实浏览器渲染（本票签入的是 full 档位生成物，personal 产物要由 `cmd/deploy-profile` 生成后重新构建才能看）——归 02-09 / 02-11 的产物判据；本票只验到「源码形态 + 产物清单」这一层。

## Deviations from Plan

- **[R4 - 票外新增文件] 新建 4 个核心模块**（`web/src/lib/canvas/canvas-short-drama-{api,contract,nodes,cast}.ts`）：票面 files_modified 只列了 9 个既有核心文件 + 守卫测试。归属重划必须要有落点，而这四个文件是「只含通用常量或纯函数」的域文件迁出后的新家（沿用仓库既有的 `canvas-short-drama.ts` 命名口径：文件名不以 `drama` 开头，判据的 `namePrefixes` 规则不会把它们误判成域）。四个文件都不含第二套开关来源：`__M_DRAMA__` 仍由 vite define 注入。
- **[R4 - 票外删除/改动] 删掉 3 个域文件、改了 17 个域文件的 import 路径**：`lib/drama/drama-format.ts`、`drama-query-keys.ts`、`use-drama-cast.ts` 的内容整体迁到核心契约，域内调用点（制作台 12 个文件 + `lib/drama/asset-usage.ts` + `lib/drama/drama-summary-query.ts`）改指新路径。**不留兼容层**（仓库 AGENTS.md：除非任务明确要求，不为旧接口增加兼容层）。域内调用点除 import 路径外零改动。
- **[R4 - 票外改动] 域文件跟着改了 4 个**：`lib/canvas/drama-canvas-projection.ts`（拆出画布侧读数与 4 个视图类型，其余函数原样留在域内）、`lib/canvas/drama-previs.ts`（`DramaPrevisRequest` 类型改从核心契约取并原样转出）、`services/api/drama.ts`（`DRAMA_ERROR_REASON` 迁到核心契约，因为核心的采用弹窗要读它）、`services/drama-canvas.ts`（跳转参数/定位对象/素材条目类型迁到核心契约，副作用函数留在域内并转出同名符号）。
- **[R4 - 实现替换] 短剧 DTO 的类型契约改由域内客户端推导，不搬 DTO 定义**：`DramaSummary`/`DramaCast`/`DramaSegment` 等类型没有从 `services/api/drama.ts` 搬到核心文件，而是由核心的档位闸模块用 `Awaited<ReturnType<DramaApi["getDrama"]>>` 这一类推导别名给出。理由：① 域的 DTO 定义留在域内，D-29 登记的域面（`services/api/drama.ts` 属短剧域）保持原样，不必改那份登记；② 核心不复制结构，改域的字段不会让核心的类型悄悄漂移；③ 类型边随动态 import 一起被 gate 保护，不需要 `import type` 的静态边。代价：核心的类型是推导出来的，读起来不如具名类型直白（类型别名集中在 `canvas-short-drama-api.ts` 一个文件里）。
- **[R4 - 签名变更] `use-canvas-drama.ts` 的模块级纯函数 `segmentAssetItems()` 加了投影模块参数**：它要用的 `dramaSegmentReferences`/`dramaSegmentResourceIds` 留在域内投影模块，核心只能在 async 上下文里动态取得该模块，因此把已加载的模块作为第一个参数传进去（该函数不是 React API，改签名无外部影响）。
- **[R4 - 判据口径] 守卫的判定与仪器同口径，但比仪器更严一处**：仪器把「gate 站点 + 纯动态形态」的边算作受保护（不计 CORE_DEPS），守卫因此允许这一形态；但守卫额外要求**不得同时存在静态值 import 或 `import type` 类型边**（仪器对类型边是保守计入），并要求动态 import 站点必须带 `__M_DRAMA__`。票面 T1 的措辞「三种形态都算边」若按字面读会与 T1/T2 允许的「条件展开动态 import」处置方式冲突（`use-canvas-previs.ts` 既有闸位也是票面要求保留的），故按「被计数的边一条都不剩」落守卫，并在测试头部写明扩展方式。
- **[R4 - 未动判据] D-29 的 i18n 排除项沿用**：判据仪器未改（`EXCLUSIONS` 里的两条 i18n 区域文案目录是 02-11 已提交的 D-29 成果），本票 `--scope drama` 输出里多出的两行排除说明是预期输出。目标数从 24 降到 23 后本票按 23 条边施工。

- **[R4 - 票外文件逐个登记] 制作台域文件的 import 路径改写（13 个）**：web/src/pages/projects/studio/asset-transfer.tsx、web/src/pages/projects/studio/chapter-picker.tsx、web/src/pages/projects/studio/chapter-rename-button.tsx、web/src/pages/projects/studio/episode-delete-modal.tsx、web/src/pages/projects/studio/episode-rename-modal.tsx、web/src/pages/projects/studio/episode-rewrite-modal.tsx、web/src/pages/projects/studio/panels.tsx、web/src/pages/projects/studio/project-asset-audit.tsx、web/src/pages/projects/studio/queue-bar.tsx、web/src/pages/projects/studio/segment-project-images.tsx、web/src/pages/projects/studio/studio-model-menu.tsx、web/src/pages/projects/studio/take-list.tsx、web/src/pages/projects/studio/use-studio.tsx —— 每个只改一处 import 路径（`@/lib/drama/drama-query-keys` → `@/lib/canvas/canvas-short-drama-contract`、`@/lib/drama/use-drama-cast` → `@/lib/canvas/canvas-short-drama-cast`），**除 import 外零改动**。它们是短剧域内的文件，随域进出产物。
- **[R4 - 票外文件逐个登记] 测试 harness 的 import 路径改写（4 个）**：web/test/fixtures/drama-cast-controls.harness.tsx、web/test/fixtures/drama-chapter-rename.harness.tsx、web/test/fixtures/drama-episode-rename.harness.tsx、web/test/fixtures/drama-previs-handoff.harness.tsx —— 迁走的符号（`drama-query-keys` 的 `dramaKeys`、`drama-canvas-projection` 的 `defaultDramaAdoptTarget`）在这些 harness 里仍被从旧路径 import，主上下文跑全量 web:test 时报 `TypeError: xxx is not a function`；改为从新的核心路径取（`canvas-short-drama-contract` / `canvas-short-drama-nodes`），用例语义不变。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）

- full 档位下，短剧投送的域内模块（`drama-canvas-projection.ts`、`services/drama-canvas.ts`）变成按需 chunk：首次「投送」动作会多一次 chunk 请求。行为与顺序不变，但加载时机变了（这是档位闸机制的固有代价，01-19 的 `drama-previs` 闸位已是同一形态）。
- `router.tsx` 的 Suspense fallback 现在是核心侧通用 loader，不再是短剧品牌屏；品牌屏在 `pages/projects/detail.tsx:467` 仍在（域内，personal 档位不进产物）。
- 龙影水墨主题的短剧皮肤（`themes/longying-ink/drama.css`）随短剧页面装载，不再是全局加载；选择器特异性不变，覆盖结果不变。
- personal 档位下的真实渲染没验（要先生成 personal 产物再构建），本票只验到「源码形态 + 产物清单」这一层。
- 守卫只覆盖前端短剧域；后端短剧实现、后端生成物与档位档案本票没碰。

## Threat Flags

- 没有新增端点、认证路径或信任边界：本票只改前端「核心 → 域」的依赖边与样式/入口装载位置，未新增任何请求面。
- 端点行为变化：无。短剧 HTTP 接口的路径、入参、返回结构一字未改（DTO 定义全部留在 `services/api/drama.ts`）。
- 缓存契约变化：`dramaKeys` 的键值逐字不变，只是定义位置从域内文件挪到核心契约文件——制作台与精修画布仍共享同一份 React Query 缓存。
- `DRAMA_ERROR_REASON` 的定义位置变了（`services/api/drama.ts` → 核心契约），值不变；制作台两处调用点已改指新路径。

## Self-Check: PASSED

（37 个文件全部在盘：4 个新核心模块 + 1 个新守卫测试 + 9 个票面 owned 文件 + 23 个域文件（20 改 + 3 删）；两个生成物未被改动（`git status` 里不出现）；按指令未 `git add` / `git commit` / `git stash`，本文件按纪律不 commit。）

## 主上下文独立复验（2026-12-07，施工方回报之外另跑一遍）

| 复验项 | 落点 | 结果 |
| --- | --- | --- |
| **判据（宿主 Windows 实跑）** | `DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs --scope drama` | 判定行 `DEPLOY_CHUNKS_OK scope=drama 真FAIL=0（域专属入口全部缺席 10 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=0（无核心依赖残留） 产物字节 full=184686614 personal=182801079（差 -1885535）`，退出码 0；跑完两个入库生成物仍是 full |
| **洗白自查（核心侧留了什么）** | 逐个读 4 个新核心文件 | `canvas-short-drama-api.ts` 只留闸门 + 动态 import + **从域推导**的类型（`Awaited<ReturnType<DramaApi["getDrama"]>>`），不复制短剧结构；`canvas-short-drama-contract.ts` 只留查询键/常量/纯函数；`canvas-short-drama-cast.ts` 经 `loadDramaApi()` 取数，不静态依赖域；`canvas-short-drama-nodes.ts` 只读节点自身 metadata 与核心类型。域的实现（`services/api/drama.ts`、`lib/canvas/drama-canvas-projection.ts`、`lib/canvas/drama-previs.ts`、`services/drama-canvas.ts`、`pages/projects/**`）全部留在域内 |
| **方向正确性** | 抽查域→核心的 import | `pages/projects/drama-shared.tsx` 改为从 `@/lib/canvas/canvas-short-drama-contract` 取（域 → 核心）；`services/api/drama.ts` 交出 `DRAMA_ERROR_REASON` 给核心。核心不再静态依赖域 |
| **router 的 drama 边** | 读 `router.tsx` 与 `deferred` 定义 | 顶层 `StudioOpening` import 已删，两处 fallback 改为 `deferred(<ProjectDetailPage />)`（缺省即核心侧 `<WorkspaceRouteLoader />`），**没有**改成 lazy；品牌屏仍在 `pages/projects/detail.tsx:467` |
| **样式随域进出** | `grep drama.css` | 核心主题 `themes/longying-ink/index.ts` 不再装载；改由短剧域的 `pages/projects/drama-shared.tsx` 装载（域 → 核心方向正确），域不进产物则样式不进产物 |
| **守卫不是假断言** | 读 `web/test/deploy-profile-core-deps.test.ts` | 自带 `domainOf` / `importForms` / `resolveSpecifier` 三件套，与判据脚本同口径实现（三种形态都算边），不是源码文本匹配 |
| **全量 web:test（施工方只跑了 5 个点名文件）** | 容器 LF 检出跑 `bun test` | **首轮 5 条红**：4 个测试 harness 仍从旧路径 import 被迁走的符号（`drama-query-keys` 的 `dramaKeys`、`drama-canvas-projection` 的 `defaultDramaAdoptTarget`）→ 主上下文改为从新核心路径取（3 个 harness 取 `canvas-short-drama-contract`，1 个拆成两处取），复跑 4 个文件全绿 |
