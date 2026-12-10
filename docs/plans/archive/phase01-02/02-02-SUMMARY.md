---
phase: "02"
plan: "02-02"
status: complete
commits: 1
duration: "25m"
requirements-completed: [REQ-11, REQ-15]
batch: "02-02"
batch-check-rounds: 1
---

## One-liner

「本档位存在的域」收进一份来源：新增 `web/src/lib/deploy-modules.ts` 从生成物 `deploy-modules.generated.ts` 派生 `deployModuleEnabled(key)` / `deployEnabledModules()`，侧栏与顶栏的域入口改走「编译期档位 AND 运行期 flag（AND 执行 Agent 配置）」串联闸，管理台功能开放卡片对未装载的域显示「本档位未装载」且不可点、不计入已开放。

## Accomplishments

- **单一来源（新增 `web/src/lib/deploy-modules.ts`）**：从生成物 `web/src/lib/deploy-modules.generated.ts` 派生——`deployModuleMap`（就是生成物本身）、`deployModuleEnabled(key)`（本档位是否装载该域）、`deployEnabledModules()`（生成物里取值为 true 的 key 集合）、`moduleEnabledIn(map, key)`（纯函数，判据与测试可对 personal 等其它档位求值）。文件里没有 8 个 key 的字面量，没有第二份清单；相对导入写全 `.ts` 后缀 + `@ts-expect-error`，与 `src/lib/asset-storage-revision.test.ts` 等既有测试模块同形态（node 原生跑 TS 要显式后缀）。
- **侧栏（`workspace-sidebar-nav.tsx`）**：删掉自己写死的 4 key 映射（`declare const __M_TEAMS__/__M_DRAMA__/__M_ECOMMERCE__/__M_WORKBENCH__` + 本地 `deployModuleEnabled` 表），改读 lib 派生的那一份；第三闸（执行 Agent 配置）与运行期 flag 闸原样保留，`sidebarEntryVisible({ moduleEnabled, featureEnabled, agentKey, runtimes })` 仍是三闸串联。团队空间切换器（`WorkspaceSwitcher`）与团队空间视图判定（`teamId`）也补上编译期闸——personal 档位下不再渲染会跳未注册 `/teams` 的入口。
- **顶栏（`workspace-top-bar.tsx`）**：团队入口走同一道串联闸（`teamsAvailable = deployModuleEnabled("teams") && features.teamsEnabled`），团队邀请按钮、空间额度胶囊、团队额度链接与个人钱包回退都按它显隐；档位没装团队域时顶栏退回个人积分。
- **管理台功能开放卡片（`feature-availability-panel.tsx`）**：`FeatureRow` 增可选 `module` 字段并建立映射（团队空间→teams、短剧创作→drama、图片生成/视频生成→workbench、电商 Agent 与其子项商品视频→ecommerce）；`rowState()` 在 on/off/partial/blocked 之外增一态 `notLoaded`——该行对应的域不在本档位时取此态，徽标显示「本档位未装载」（neutral 色调，不显示「已开放」），行内补一句「本档位未装载该模块，需换部署档位才能开放」，开关按关闭显示且不可点，该行不计入总计数与分组计数的「已开放」。
- **管理台菜单（`admin-shell.tsx`）**：`requireModule` 的类型从 `keyof typeof deployModuleEnabled`（本地表）改成 `DeployModuleKey`，判定改走 lib 派生的同一份；被关域的入口在 personal 档位下不出现（不留死链）。
- **跨端一致性判据（`web/test/deploy-profile-single-source.test.ts`，node:test 形态）**：① 档案 JSON（`deploy/profiles/full.json`）× 前端生成物 × 后端生成物（`backend/internal/app/modules_generated.go`）逐 key 逐取值一致（期望值现场从档案 JSON 读，测试里不复制清单）；② `deployEnabledModules()` 恰等于生成物真值子集、`deployModuleEnabled` 逐 key 与生成物一致（证明是派生不是另立）；③ 侧栏/顶栏/管理台/面板都不再自带 `__M_` 声明或写死的 key→开关映射，统一读 `@/lib/deploy-modules`；④ personal 档位下被闸住的域一个都不装载（闸住的 key 从源码接线处取，不手抄清单）；⑤ full 档位下闸住的域全部装载——档位这一闸不改变今天的显示；⑥ 卡片未装载态的文案/计数/开关形态。

## Task Commits

- 8e5178f0 feat(02-02): 部署档位单一标记源 - 前端显隐与管理台未装载态（8 文件，+244/-43）

## Files

- created: `web/src/lib/deploy-modules.ts`（档位域清单的唯一派生 + 查询函数）、`web/test/deploy-profile-single-source.test.ts`（node:test 6 条）
- modified: `web/src/components/layout/workspace-sidebar-nav.tsx`（删本地映射、改读 lib、团队空间入口加编译期闸）、`web/src/components/layout/workspace-top-bar.tsx`（团队入口串联闸）、`web/src/pages/admin/components/admin-shell.tsx`（requireModule 改读 lib）、`web/src/pages/admin/components/feature-availability-panel.tsx`（notLoaded 态）
- 票外但必须改（见 Deviations D1/D2）：`web/test/agent-runtime-console.test.ts`、`web/test/admin-ui-regressions.test.ts`
- 未改（按票面约束）：`web/src/lib/deploy-modules.generated.ts`、`backend/internal/app/modules_generated.go`（两个生成物保持 full 不变）、`web/vite.config.ts`（`__M_*` 注入点原样保留）、`web/src/router.tsx`、`web/src/lib/workspace-route-modules.ts`（摇树闸点未动）

## Verification（票面 verify 的实测结果）

| 票面 verify | 退出码 | 末行 |
| --- | --- | --- |
| `node --test --test-reporter=tap web/test/deploy-profile-single-source.test.ts`（容器 yingce-dev，Node v24.22.0） | 0 | `# pass 6` / `# fail 0` |
| 同上（宿主 node v22.14.0，需加 `--experimental-strip-types`：该版本默认不剥离 TS 类型） | 0 | `# pass 6` / `# fail 0` |
| `bun test web/test/deploy-profile-single-source.test.ts` | 0 | ` 6 pass` / ` 0 fail` |
| `cd web && bun run typecheck` | 0 | `$ tsc --noEmit`（无其它输出） |
| `cd web && bun run lint` | 0 | `$ eslint src test`（无其它输出） |
| `cd web && bun run build`（`tsc --noEmit && vite build`，确认 `.ts` 后缀导入在打包器里能解析） | 0 | `✓ built in 48.40s` |

- 受影响的既有用例复跑：`bun test web/test/admin-navigation-search.test.ts web/test/workspace-route-loading.test.ts web/test/workspace-sidebar-storage.test.ts web/test/agent-runtime-console.test.ts web/test/deploy-profile-single-source.test.ts web/test/auth-entry.test.ts web/test/site-traffic.test.ts web/test/site-traffic-admin.test.tsx web/test/create-library-button.test.ts web/test/channel-model-editor-form.test.ts web/test/workspace-credit-gift.test.ts` → 退出码 0，` 124 pass` / ` 0 fail`（11 个文件）。
- `web/test/admin-ui-regressions.test.ts` 单独跑 → 退出码 0，` 19 pass` / ` 0 fail`；但其中「请求日志按记录时间展示，在排障视图直接显示作品尺寸、执行和结果」用例在多文件同跑时偶发 5s 超时（同一份代码连跑三次：3.3s 通过 / 3.3s 通过 / 7.1s 超时）——该用例只 import `src/pages/admin/logs/log-columns`（antd + file-saver 的加载耗时），不碰本票任何文件，属既有 flaky（02-14 SUMMARY 记过同款「请求日志按记录时间展示」5s 超时）。
- **批级检查（PLAN 的 `batch_verify`）本票没跑**：其中 `bun scripts/verify-before-push.mjs --only web` 按编排层指示不在宿主跑（宿主 CRLF 检出，格式类检查会满屏假失败），由主上下文在容器内 LF 检出统一跑。本票跑了票面 verify + 受影响用例复跑（1 轮）。
- **未验到的**：personal 档位下的真实浏览器渲染（本票签入的是 full 档位生成物，personal 产物要由 `cmd/deploy-profile` 生成后重新构建才能看）——归 02-09 / 02-11 的判据仪器与产物判据。

## Deviations from Plan

- **[R4 - 票外文件] 改了 `web/test/agent-runtime-console.test.ts`（1 条用例的源码断言）**：02-14 那条用例断言侧栏文件里有 `declare const __M_DRAMA__: boolean;` 等 4 条声明；本票把档位标记源收进 lib 后侧栏不再自带声明 → 旧断言必红。按 E1（收紧判据前先看有没有既有契约被它判成失败）把判据改写成能区分两者的形式：旧契约（侧栏条目仍受编译期档位约束）用反向孪生断言钉住——逐个域断言 `deployModuleEnabled("<domain>")` 仍在三闸调用里、`sidebarEntryVisible(` 与两个 `agentKey: NAV_AGENT_KEYS.*` 仍在、执行 Agent 配置闸仍在；另补一条「侧栏不得再自带 `__M_` 声明」钉住单一来源。票面 files_modified 没有这个测试文件。
- **[R4 - 票外文件] 改了 `web/test/admin-ui-regressions.test.ts`（1 行断言）**：该用例断言功能开放页的开关表达式是 `disabled={savingKey !== null || state === "blocked"}`；本票给未装载态加了一个不可点条件 → 表达式变成 `... || state === "notLoaded"}`，旧断言必红。改成断言新表达式（保留原意：保存中或被上级挡住时不可点，并多覆盖未装载态）。票面 files_modified 没有这个测试文件。
- **[R4 - 实现替换] lib 直接从生成物派生，没有收编 `__M_*` define**：PLAN T1 写的是「把 `__M_*` 的声明与映射收进这个文件（值由 vite define 注入）」；本票改成直接 `import { DEPLOY_MODULES } from "./deploy-modules.generated.ts"`。理由：① PLAN 自己的 `<auto_decisions>` 与协调者口径都是「前端可从已有的 `DEPLOY_MODULES` 直接算」，D-27 的硬约束是不新增第二套开关来源；② 本票的新判据必须能在裸 `node --test` 下跑，而 vite 的 `define` 在 node 里不存在——`__M_*` 是自由变量，node 加载即 ReferenceError（实测：node v22/v24 都不解析无后缀相对导入，也不做 .js→.ts 映射）；③ 摇树闸点（`router.tsx`、`lib/workspace-route-modules.ts`、`pages/canvas/use-canvas-previs.ts`）的 `__M_*` 注入点原样保留，chunk 层面的域排除不受影响。代价：侧栏/顶栏/管理台这几处的档位闸从「编译期内联字面量」变成「查一张字面量常量表」，分支不再被常量折叠——这几处分支里没有可摇的 import（只有导航项字面量），因此不影响产物裁剪；personal 产物的 chunk 判据由 02-09 / 02-11 的仪器负责，本票没跑。
- **[R4 - 映射补一行] 功能开放卡片里 `商品视频`（`ecommerceVideoEnabled` 子开关）也标了 `module: "ecommerce"`**：PLAN 的映射只列了 4 个父行；子行不标的话，personal 档位下父行显示「本档位未装载」而子行显示「已开放」，自相矛盾。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）

- 功能开放卡片只给 4 个域做了映射（teams / drama / workbench / ecommerce）。其余 4 个模块（traffic / ark / poselib / inspiration）在卡片上没有对应行——traffic / ark 是管理台自己的页面（菜单已按 `requireModule` 门控），poselib / inspiration 按 `vite.config.ts` 的注释在前端没有装配面（灵感大厅读静态目录，不属于 inspiration_feed 域），挂上去等于伪造消费点。
- 「本档位未装载」只在**前端**判定：后端 `feature_availability` 接口仍会返回这些域的运行期值（本票不碰后端）。管理台在 personal 档位下把这些行显示为不可用，但保存请求仍会带上它们的值（开关不可点，用户点不到）。
- 顶栏的 `useSpaceCreditOverview()` 仍是无条件发起（团队域没装载时它拿到的 spaces 为空），没有加编译期闸——它是数据请求不是入口，超出本票范围。
- personal 档位下的真实渲染没验（要先生成 personal 产物再构建），本票只验到「档位闸的判定与接线」这一层。

## Threat Flags

- 没有新增端点、认证路径或信任边界：本票只改前端显隐判定，未新增任何请求面。
- 端点行为变化一处：`GET /api/admin/feature-availability` 的返回值不变，但功能开放页对「本档位未装载」的域不再显示「已开放」，管理员会看到与运行期不同的语义（档位 vs 开关）。

## Self-Check: PASSED

（6 个改动文件全部在盘：`web/src/lib/deploy-modules.ts`、`web/test/deploy-profile-single-source.test.ts`、`web/src/components/layout/workspace-sidebar-nav.tsx`、`web/src/components/layout/workspace-top-bar.tsx`、`web/src/pages/admin/components/admin-shell.tsx`、`web/src/pages/admin/components/feature-availability-panel.tsx` + 2 个票外测试文件；两个生成物未被改动（`git status` 里不出现）；工作区里另有 6 个**非本票**的改动（`.github/workflows/publish-images.yml`、`Dockerfile`、`backend/Dockerfile`、`docker-compose.build.yml`、`scripts/verify-deploy-profile-chunks.mjs`、`yingce-agent/Dockerfile`），是并行票（02-09）的产物，本票没碰、没暂存；按指令未 `git add` / `git commit` / `git stash`，本文件按纪律不 commit。）
