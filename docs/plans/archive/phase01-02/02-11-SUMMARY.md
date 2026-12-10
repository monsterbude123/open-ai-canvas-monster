---
phase: "02"
plan: "02-11"
status: complete
commits: 1
duration: "58m"
requirements-completed: [REQ-02, REQ-15]
batch: "02-11"
batch-check-rounds: 2
---

## One-liner

S2 的判据收口：判据脚本新增「域源码可达数」——personal 档位下核心源码沿 import 图能走到的被关域源文件数（与 CORE_DEPS 同口径：静态值 import / 裸 import / require / 未被档位闸保护的动态 import 算可达，被档位闸条件展开保护的死分支不算），并按 B4 归属裁决把灵感域的可摘半（灵感大厅页面 + 专属 store/service）登记进域规则、删掉那条「归属说不清」的开放项（core 半 `lib/inspirations/` 明确不登记，登记进去会打断创作页）；判定行同时带 CORE_DEPS=0、真FAIL=0、域源码可达数=0 与 full/personal 产物字节数；前端源形态守卫补同口径的可达数断言与灵感域规则（159 → 204 条用例）；pending-test 落三笔账——体积差值（只记录不设阈值）、后端灵感上游孤儿现状（承认不可关 / 记录现状）、核心静态依赖 58 条逐条处置对账（核心静态依赖 55 + i18n 文案 2 + 灵感可摘半 1）。

## Accomplishments

- **仪器新增「域源码可达数」**（`scripts/verify-deploy-profile-chunks.mjs`）：新函数 `domainReachableFiles(personalEntries)` 从全部核心源文件出发沿 import 图 BFS；活边判据与 `coreDepEdges()` 同源——导入方是该域的 gate 站点 + 该 specifier 只有动态形态 + 目标源码路径不在 personal 产物清单里 ⇒ 死分支（不遍历、不计入），否则算可达。可达数算的是**源文件**不是边（同一域文件被多条边指到只算一次）。判定行三个数同时为 0 才出 `DEPLOY_CHUNKS_OK`；`--scope` 分组视图按域组打印该组的可达数。
- **判据口径写进脚本头注释**：新增「四类计数与判定」与「域源码可达数的口径」两节；「判定行的取法」一节保留并补明——判定行是唯一以 `DEPLOY_CHUNKS_` 开头的行但**不是末行**（finally 块在其后还打印两行「已还原生成产物：…」），必须按前缀过滤，不能取末行也不能按行号取。
- **灵感域按 B4 归属登记**：域规则新增第三类规则 `paths`（逐个点名的显式路径清单，最具体、优先于目录前缀与文件名前缀），登记 `src/stores/use-inspiration-store.ts` 与 `src/services/inspiration-catalog.ts`；域目录前缀登记 `src/pages/inspirations/`（含 `inspirations.css`）。**core 半 `src/lib/inspirations/` 明确不登记**——创作页（`pages/create/index.tsx`、`creation-inspirations.ts`、`creation-workspace-empty.tsx`）直接依赖它，登记进去会打断创作页。同时删掉 `src/pages/inspirations/` 那条「开放项」（归属说不清、不 gate 不计入）与整套 `OPEN_ITEMS` 机制（那是最后一条开放项）。
- **域源码可达数的实测口径校验**：新增计数不改变 CORE_DEPS 的判定口径；实测全量 CORE_DEPS 仍为 0，域专属缺席数从 35 升到 36（灵感大厅入口在 personal 档位确实不在产物里——这正是本票要证明的那件事）。
- **前端源形态守卫升级**（`web/test/deploy-profile-core-deps.test.ts`）：域规则加 `paths` 字段 + 灵感域规则（gate `__M_INSPIRATION__`、dirs `pages/inspirations/`、paths 两条显式路径）；图遍历从「只收域目标边」改成「收全部 import 边」，可达数按 BFS 算；新增每域一条「域源码可达数为 0」断言 + 一条全域合计断言。用例数 159 → **204**。
- **pending-test 三笔账**（`docs/content/docs/progress/pending-test.mdx` 新增一节）：① 产物体积差值（完整档位 `dist/assets` 1742 文件 / 184,709,020 字节；个人档位 1637 文件 / 182,673,626 字节；差 -2,035,394 字节 ≈ 1.94 MiB ≈ 1.1%），**明确标注观察项、不作为门禁阈值**（阈值需有产品依据，当前无依据）；② 后端灵感上游孤儿现状与 grep 证据（`InspirationFeedContentHashes` / `SaveInspirationFeedEntries` 零生产调用者；`InspirationFeedEntry` 只剩三处引用），处置口径「承认不可关 / 记录现状」，**迁移 87 是已发布链，不改号不删表**，清理另开拍板票；③ 核心静态依赖逐条处置对账表（见下）。

## 核心静态依赖对账（写进 pending-test 的人读结论）

| 域 | 边数 | 处置批次 | 归属重划 | 接口化 | 承认不可关 |
| --- | --- | --- | --- | --- | --- |
| 短剧 | 23 | 画布核心清偿 | 17 | 6 | 0 |
| 团队 | 15 | 团队组清偿 | 5 | 10 | 0 |
| 流量 | 2 + 5 | 团队组 2 + 流量与方舟组 5 | 0 | 7 | 0 |
| 方舟 | 3 + 7 | 团队组 3 + 流量与方舟组 7 | 4 | 6 | 0 |
| 短剧 / 电商（i18n 文案） | 2 | i18n 文案归属更正 | 2 | 0 | 0 |
| 灵感（可摘半入口） | 1 | 团队组清偿（当时判据未计入） | 1 | 0 | 0 |
| 合计 | **58** | — | **29** | **29** | **0** |

落账 **58** 条 = 核心静态依赖 55 条 + i18n 文案 2 条 + 灵感可摘半 1 条。判据最初（口径更正前）报的是 57 条，其中 2 条正是那两处 i18n 文案边（改判为核心后不再计入）—— 短剧那一行的 23 条已不含它们；加回 i18n 2 条与灵感 1 条即 58。原表按 59 落账是把短剧行的一条 i18n 边重复计了一次（各行之和 59 ≠ 真实 58），已修正；待测试清单里的同一张表同步改正。逐条数法：从三票的提交 diff 里逐文件提取「被删掉的域 import」并区分核心→域与域→域，只留核心→域的边。域→域的 32 条只是改 import 路径（域内调用点跟着改），不是核心依赖，不计入。

## Task Commits

- （按指令未 `git add` / `git commit` / `git stash`；主上下文统一提交，预期 1 条：`feat(02-11): S2 判据收口 - 域源码可达数 + inspiration 域登记 + 观察项记录`）

## Files

- modified: `scripts/verify-deploy-profile-chunks.mjs`（域源码可达数 + 灵感域登记 + 开放项清理 + 头部注释）
- modified: `web/test/deploy-profile-core-deps.test.ts`（灵感域规则 + 显式路径清单 + 可达数断言，用例 159 → 204）
- modified: `docs/content/docs/progress/pending-test.mdx`（新增「部署档位：域源码可达性、产物体积差值与后端灵感上游孤儿」一节）
- 未改: `backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts`（两个入库生成物保持 `// 部署档位：full`，`git diff` 为空）、`web/src/**` 业务源码（判据登记与门禁升级不碰业务代码）

## Verification

| 验收项 | 退出码 | 末行 / 实测 |
| --- | --- | --- |
| 票面 verify（原文照跑）`DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs > /tmp/vt-02-11-1.out 2>&1 && grep -qE "^DEPLOY_CHUNKS_OK" … && grep -qE "^DEPLOY_CHUNKS_OK.*CORE_DEPS=0" … && grep -qE "^DEPLOY_CHUNKS_OK.*真FAIL=0" … && grep -qE "^DEPLOY_CHUNKS_OK.*域源码可达数=0" …` | **0** | `DEPLOY_CHUNKS_OK scope=all 真FAIL=0（域专属入口全部缺席 36 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=0（无核心依赖残留） 域源码可达数=0（personal 配置下核心源码够不到任何被关域源文件） 产物字节 full=184709020 personal=182673626（差 -2035394）` |
| `node --test --test-reporter=tap web/test/deploy-profile-core-deps.test.ts`（容器 Node 24） | 0 | `# tests 204` / `# pass 204` / `# fail 0` |
| 同上（宿主 Node 22.14，需加 `--experimental-strip-types`） | 0 | `# tests 204` / `# pass 204` / `# fail 0` |
| `bun test web/test/deploy-profile-core-deps.test.ts` | 0 | `204 pass` / `0 fail` |
| `cd web && bun run typecheck` | 0 | `$ tsc --noEmit`（无其它输出） |
| `cd web && bun run lint` | 0 | `$ eslint src test`（无其它输出） |
| `node scripts/verify-deploy-profile-generated.mjs` | 0 | `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8` |
| pending-test 三条断言（票面 T2 的 verify） | 0 | `CORE_DEPS`=3 次、`域源码可达数`=5 次、`InspirationFeedContentHashes`=1 次（**改动前分别是 0 / 0 / 0 次**，字面量改动前不成立） |
| `git status --short` | 0 | 只有本票三个文件；两个入库生成物不出现（`git diff` 为空，首行仍是 `// Code generated by cmd/deploy-profile; DO NOT EDIT.` + 第 2 行 `// 部署档位：full`） |
| **全量 `bun test`（容器，与宿主同一份工作树）** | 1 | `4042 pass` / `12 fail`（4054 tests across 577 files，276.64s）——失败集合见下 |
| **全量 `bun test`（LF 检出 + 本票改动）** | **0** | `4054 pass` / `0 fail`（4054 tests across 577 files，243.83s）——权威口径 |
| 反例探针（临时树，本会话自建已删） | — | 核心静态 import 域文件 → 「域源码可达数为 0」与「核心没有静态或类型依赖」两条断言同时红；只留被档位闸保护的死分支 → 全绿。证明新断言不是恒真 |

### 全量测试的 12 条失败（容器 = 与宿主同一份 CRLF 工作树）

失败集合与本 phase 先前记录的 CRLF 检出噪音**逐条同源**：agent-panel-layout(1)、canvas-keyboard(1)、canvas-media-performance(2)、canvas-resource-mention-editor(1)、canvas-workspace-sidebar(1)、director-template-mode-wiring(1)、settings-preference-spacing(1)、workspace-menu-density(2)、workspace-sidebar-checkin(1)、inspiration-content-package(1) = 12 条，分布在 10 个文件。

**归因已用对照实验证明**（不是推断）：① 在容器里用 `git archive HEAD` 展开一份 LF 检出的纯净树，把本票改动的两个文件转成 LF 覆盖进去，单独跑这 11 个文件 → `121 pass / 0 fail`（12 条红全部转绿）；② 在同一棵 LF 树上跑**全量** `bun test` → `4054 pass / 0 fail`。12 条红全部来自 CRLF 检出（用例断言写 `\n`、工作树是 `\r\n`），不是本票引入——本票改动的两个文件不在这 12 条红涉及的任何一个文件里。

### 未验到的

- personal 档位下的真实浏览器渲染：签入的是 full 档位生成物，personal 产物要由生成器切档后再构建才能看。本票只验到「源码形态 + 产物清单 + 体积字节」这一层。
- 灵感大厅在 personal 档位下的界面缺席：源码形态与产物清单都证明它不在产物里，但没有任何人点过 personal 档位的界面。
- 批级检查里的 `bun scripts/verify-before-push.mjs`（票面明令不在宿主跑，宿主 CRLF 检出格式类检查满屏假失败），由主上下文在容器内统一跑。

## Deviations from Plan

- **[R4 - 判据口径] 「域源码可达数」把 `import type` 类型边按「算可达」处理**：票面口径列的是静态 import、裸 `import "x"`、`require("x")`、未被 gate 保护的动态 import 四种形态，类型边没点名。但仪器对类型边是保守计入 CORE_DEPS 的（构建期擦除、不装载域代码，仍算一条边），若可达数不把类型边算进去，两把尺子会在「CORE_DEPS=0 但可达数>0」时互相矛盾。选保守方向（类型边算可达），保证「CORE_DEPS=0 ⇒ 域源码可达数=0」恒成立。
- **[R4 - 票面环境事实更正] 容器不是 LF 检出，「容器是权威口径」的前提不成立**：`/workspaces/open-ai-canvas` 是宿主 D: 盘的 9p 挂载（`mount` 显示 `D:\ on /workspaces/open-ai-canvas type 9p`），容器与宿主是**同一份 CRLF 工作树**（容器里 `git status` 报 3015 个 modified，是容器侧没配 autocrlf 导致的观感差异，文件字节与宿主完全一致）。因此容器跑出来的 12 条红与宿主同源。权威口径改用「容器里 `git archive HEAD` 展开的 LF 检出 + 本票改动转 LF」，实测 4054 pass / 0 fail。
- **[R4 - 票面口径] 对账表落账 58 条**（**此条于 2026-12-07 按主上下文逐行加总修正**：原文落账 59 条，短剧那一行含一条 i18n 文案边、与 i18n 行重复计了一次）。正确口径：判据最初那轮报出 57 条，其中 2 条正是那两处 i18n 区域文案边（改判归属为核心 i18n 设施后不再计入）→ 实际需要清偿的**核心静态依赖 55 条**；加上 i18n 文案 2 条与灵感可摘半入口 1 条 = **58 条**。逐行加总自校：归属重划 29 + 接口化 29 = 58。`docs/content/docs/progress/pending-test.mdx` 与本文件的对账表已同步改正。
- **[R4 - 实现替换] 域规则新增第三类 `paths` 显式路径清单**：票面 T1 要求「给域规则加显式路径清单能力」，实现落在 `DOMAIN_RULES` 的每条域规则上（`paths` 可选字段，只有灵感域用），`domainOf()` 里显式路径优先于目录前缀与文件名前缀。没有扩 `namePrefixes`（前缀扩展会把 core 半 `lib/inspirations/` 一起误伤）。
- **[R4 - 实现替换] 删掉整套 `OPEN_ITEMS` 机制**（常量 + `openItem()` + 输出段）：灵感域那条是最后一条开放项，归属已裁决并登记进域规则，留一个空数组和一个空输出段只会误导人。
- **[R4 - 守卫口径] 源码级守卫的可达数比仪器少一条条件**：仪器还要求「目标源码路径不在 personal 产物清单里」（构建期事实，源码级守卫拿不到），守卫的可达数判据是「gate 站点 + 纯动态形态 ⇒ 死分支」。方向一致（源码级可达数为 0 是构建级可达数为 0 的必要条件），这一条差异写进了守卫文件头注释。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）

- 守卫的「域源码可达数」是源码级近似：它不知道 personal 产物清单，因此比仪器少一条「目标不在 personal 清单」的条件。两者在当前仓库给出同一个数（0），但口径不等价——文件头已写明。
- 灵感域的 `namePrefixes` 仍保留 `["inspiration-feed", "inspirationFeed"]`（前端没有命中该前缀的文件，是给后端同名概念留的口径锚点）；前端的灵感域判定实际由 `dirs` + `paths` 承担。
- personal 档位下的真实渲染没有人工点过；灵感大厅「域关闭时入口整段消失」只有源码形态 + 产物清单两层证据。
- 产物体积差值没有阈值，也没有任何自动化盯体积的机制——本票只把它记成观察项。

## Threat Flags

- 没有新增端点、认证路径、信任边界或数据结构变更：本票只改判据脚本、测试守卫与文档。
- 判据口径变更一处（新增「域源码可达数」为阻断项）：当前全量判定行三个数同时为 0，判定结论不变；口径若将来被放宽，判据会从 `OK` 变 `BLOCKED`，这是本票的意图（域源码可达数不为 0 就不再算通过）。
- 灵感域登记把 `src/pages/inspirations/`、`src/stores/use-inspiration-store.ts`、`src/services/inspiration-catalog.ts` 变成域专属路径：这三处文件此前不在任何域的判定范围内，现在个人档位下的产物缺席由判据计数保证（实测缺席 1 个入口）。core 半 `src/lib/inspirations/` 明确留在核心侧，创作页不受影响。

## Self-Check: PASSED

（3 个文件全部在盘且只有这 3 个：`scripts/verify-deploy-profile-chunks.mjs`、`web/test/deploy-profile-core-deps.test.ts`、`docs/content/docs/progress/pending-test.mdx`；两个入库生成物 `git diff` 为空、首行仍是 `// 部署档位：full`；判据跑了 3 轮（改完一轮、prettier 格式化后一轮、票面 verify 原文一轮）判定行逐字相同，退出码都是 0；按指令未 `git add` / `git commit` / `git stash`，本文件按纪律不 commit；本会话自建的临时产物（宿主探针树、容器 LF 检出树）已删除。）

上下文占用自报：约 30%（本票只动 3 个文件 + 读 3 份 SUMMARY 与研究底稿，没有把全仓探查结果灌进上下文；探查结论都是落盘路径或摘要）。
