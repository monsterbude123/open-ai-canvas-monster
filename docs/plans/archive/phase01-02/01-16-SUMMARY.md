---
phase: 01
plan: 01-16
wave: 7
status: complete
criteria: S16
commits: 2
  - 9ec9a74c
  - a2236368
duration: "42m"
---

> 状态更正：本票的阻碍目标已由 01-19 关闭（本票实现成立，阻塞项在后续票清偿）。

> halted 依据：真 FAIL 已由 01-19 清零，但 DEPLOY_CHUNKS_OK 因 57 条 CORE_DEPS（核心依赖被关域模块，需接口化/归属重划）被严格三态判据阻断——该范围是 REQ-02 的后续票，不在本票。实现与判据本身完成。
# 01-16 SUMMARY：Deploy 档位收口（剩余前端 flag 接线 + H2/H3 变可执行命令）

## 原子块

### 块 1 — T1 剩余前端 flag 接到真实消费点（commit `9ec9a74c`）

- `web/src/router.tsx`：`__M_TEAMS__` / `__M_TRAFFIC__` / `__M_ARK__` 三个 define 接到真实消费点
  - teams：四个页面工厂（`pages/teams`、`TeamWorkspacePage`、`TeamMembersPane`、`TeamWalletPane`）连同 `/teams` 与 `/teams/:teamId` 整条路由搬进 `teamsWorkspaceRoutes()`，调用点 `const teamsRouteList = __M_TEAMS__ ? teamsWorkspaceRoutes() : []` 留在原声明位置
  - traffic：`pages/admin/traffic/traffic-page` 与 `traffic` 子路由搬进 `trafficAdminRoutes()`
  - ark：`pages/ark-portrait-result` 与 `pages/admin/settings/ark-private-assets-settings-page` 分别搬进 `arkPublicRoutes()` / `arkAdminRoutes()`
  - 全部**条件展开省略 key**，不置 null（照 `workspace-route-modules.ts` 的写法；置 null 会让 `warm()` 解引用崩）
- `web/src/pages/admin/components/admin-shell.tsx`：菜单项新增 `requireModule`，`/admin/traffic`（traffic）与 `/admin/settings/ark-private-assets`（ark）按同一份构建期常量显隐；`visibleNavigationGroups` 同时驱动侧栏、移动端菜单与全局搜索
- `web/vite.config.ts`：注明 `__M_POSELIB__` / `__M_INSPIRATION__` 保持零引用的现状与理由（不伪造消费点）
- admin-shell 里**没有** teams 导航项，故 teams 只在 router 层 gate

verify 末行：`$ tsc --noEmit` → **exit 0**；full 档位 `bun run build` → `✓ built in`，`dist/assets` 1724 个文件，与改动前基线（1724）一致。

### 块 2 — T2 / T3 判据可执行化（commit `a2236368`）

- `scripts/verify-deploy-profile-chunks.mjs`（H2）
- `scripts/verify-personal-hooks.mjs`（H3）

两条脚本都：环境门缺省打印 `SKIP` 并以 0 退出；`try/finally` 里按**原始字节**还原两个生成产物，失败也不留半截档位。

## verify 末行

| T | 命令 | 末行 |
| --- | --- | --- |
| T1 | `cd web && bun run typecheck` | `$ tsc --noEmit`（exit 0） |
| T2 | `DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs` | `DEPLOY_CHUNKS_FAIL 域专属入口仍在 personal 产物：src/lib/canvas/drama-previs.ts`（exit 1） |
| T3 | `PERSONAL_E2E=1 node scripts/verify-personal-hooks.mjs` | `PERSONAL_HOOKS_OK 五个被关域钩子与电商装配面零执行痕迹；正控成立（就绪 / 日志管线 / 任务终态 failed）`（exit 0） |

两条脚本的环境门关闭时：`SKIP DEPLOY_E2E != 1 …` / `SKIP PERSONAL_E2E != 1 …`（exit 0）。

## T2 三类计数（主上下文要求分开给）

**域专属缺席数 24 / 真 FAIL 数 1 / CORE_DEPS 数 56**

| 域 | 域专属路径 | full 清单入口 | personal 缺席 | personal 仍在 |
| --- | --- | --- | --- | --- |
| drama | 118 | 9 | 8 | **1** |
| ecommerce | 96 | 6 | 6 | 0 |
| teams | 11 | 3 | 3 | 0 |
| workbench | 16 | 4 | 4 | 0 |
| traffic | 12 | 1 | 1 | 0 |
| ark | 17 | 2 | 2 | 0 |
| poselib | 0 | 0 | 0 | 0 |
| inspiration | 0 | 0 | 0 | 0 |

- **真 FAIL（1）**：`src/lib/canvas/drama-previs.ts` 在 personal 清单里仍是入口——`src/pages/canvas/use-canvas-previs.ts:408` 对它做动态 import，而 canvas 是核心域。按裁决「不要为了让脚本变绿去 gate 核心文件」，**未修**，如实报 FAIL。
- **CORE_DEPS（56 条「核心 → 被关域模块」）**：drama 24 / teams 14 / ark 10 / traffic 7 / ecommerce 1。典型：`use-wallet-balance.ts → services/api/teams.ts`、`canvas-node.tsx → lib/ark-assets.ts`、`canvas-drama-sidebar.tsx → lib/drama/drama-query-keys.ts`、`application.tsx → services/site-traffic.ts`。按 REQ-02「有跨域耦合的域先接口化再降级」记 gap + 后续票，本票不硬拆核心。
- **排除项（1）**：`src/pages/skills/workbench/`（5 文件）——技能工作台属「技能库」域，registry 判定 core（不可裁，F8），不计入 workbench。
- **开放项（1，待裁决）**：`src/pages/inspirations/`（4 文件，personal 清单入口 1 = `src/pages/inspirations/index.tsx`）。它读静态目录 `@/services/inspiration-catalog`；registry 的「灵感」域是 `internal/inspirations`（`inspiration_feed`，01-10 已移出），未登记前端 `pages/inspirations` 的归属。**未 gate、未计入任何计数**。
- gate 站点 import 17 条（`router.tsx` / `workspace-route-modules.ts` 等含 `__M_<域>__` 的文件对同域模块的 import）被 `__M_X__` 死分支保护，不计入 CORE_DEPS，但在输出里单列。

## T3 实测

personal 档位 + 独立数据目录（从 `.local/verify-fresh-data` 复制，删 `-shm`）起后端 → 注册/登录 → 故意打一个 4xx → 建任务 → 等到终态 `failed` → 读日志：

- 五个钩子（短剧唤醒 / 电商提示词改写 / 团队授权 / 方舟素材校验 / 站点流量清理循环）痕迹 **0 条**
- 电商装配面（`builtin ecommerce knowledge ready` / `industry taxonomy ready`）痕迹 **0 条**
- 正控三条全部成立：后端就绪、日志里有 `http request`、任务走到终态

**诚实边界**：这五个钩子体在成功路径上基本不写日志（只有失败分支才 `slog` / `log.Printf`），所以「零痕迹」本身可空。脚本用三条正控兜底，正控不成立时判 FAIL 而不是 OK。另外做了反证：同一批标记在 full 档位的开发后端日志里 `builtin ecommerce knowledge ready` / `industry taxonomy ready` 各出现 7 次，personal 下 0 次——电商装配面这条是可证伪的；其余四个钩子标记在 full 日志里也是 0 次（未触发失败分支），属「仅缺席」证据。

## 提交前档位

**已恢复 full**。`git diff -- web/src/lib/deploy-modules.generated.ts backend/internal/app/modules_generated.go` 为空；两文件首行均为 `// 部署档位：full`。分支上没有 personal 档位产物。

## 与 PLAN 的偏差

### 偏差 1（主上下文裁决）：H2 判据仪器从「chunk 文件名前缀」换成「源码路径身份」

- **原仪器已废弃**。H2 原文是 `ls web/dist/assets | grep -ciE '^ecommerce'` == 0。实测 personal 构建逐域前缀计数为 `drama=3 ecommerce=0 teams=3 workbench=2 traffic=0 ark=1 poselib=0 inspiration=0`，但逐个查源码后，这些残留**没有一个是被关域入口**：

  | 残留 chunk | 真实源码 | 归属 |
  | --- | --- | --- |
  | `projects-*.js` | `services/api/projects.ts` | 画布项目/角色 API（画布 core） |
  | `drama-query-keys-*.js` / `drama-previs-*.js` | `lib/drama/drama-query-keys.ts`、`lib/canvas/drama-previs.ts` | 被画布短剧侧栏 / canvas previs 引用 |
  | `teams-*.js` | `services/api/teams.ts` | 被核心钱包 hook 依赖 |
  | `team-space-directory-*.js` | `components/layout/team-space-directory.tsx` | 被 `layouts/user-layout.tsx` 依赖 |
  | `workbench-*.js` | `pages/skills/workbench/` | 技能工作台（技能库 core），仅 basename 撞名 |
  | `ark-assets-*.js` | `lib/ark-assets.ts` | 被画布节点 / 素材页 / 设置页依赖 |

  01-VERIFICATION §8 H2 原文自己就写着「静态结论：teams/traffic/ark/poselib/inspiration 5 域必然仍存在」——即验收者当初已预测该仪器跑不出 0。
- **新仪器**：开 `build.manifest`（`web/vite.config.ts`，在 files_modified 内），脚本读 `dist/.vite/manifest.json` 按 `src`（源码路径）判定被关域入口是否进产物。同名核心 chunk 不再误判。
- **判据清单来源（预先声明，不由本票 diff 推导）**：域专属路径由 `.planning/domain-registry.md` 的域名 + `deploy/profiles/*.json` 的模块 key 机械推导（路径任一段以域 token 开头，或落在域专属目录前缀下）；排除项与开放项在脚本里显式登记并打印。
- **裁决来源**：主上下文 2026-12-05 裁决（既不选「留坏仪器判 FAIL」，也不选「收窄到 T1 实际 gate 的那些」——后者是循环定义，对应复盘 R2「改判代替修复」）。
- **代价**：本次 T2 判据为 `DEPLOY_CHUNKS_FAIL`（1 条真 FAIL），**本票 goal「被关 8 域 chunk 数为 0」未达成**；未达成部分是 `drama-previs` 这条核心→域的动态 import，属 CORE_DEPS 家族，需接口化另开票。

### 偏差 2：`web/vite.config.ts` 增加 `build.manifest: true`

PLAN 的 T1 只要求在 vite.config.ts 注明 poselib/inspiration 现状。新增 `manifest: true` 是偏差 1 的仪器落地，产物是 `dist/.vite/manifest.json`（构建产物，gitignore）。

### 偏差 3：T3 用种子数据目录 + 正控

PLAN 只写「用独立数据目录起后端 → 触发一次任务创建与一次任务终态」。实测发现：

- 全新数据目录没有系统渠道（`YINGCE_LLM_*` 只喂 Agent runtime，不建渠道），任务建不出来；新建渠道的模型默认 `Enabled=false` 且无协议，仍不可路由。因此改为从已有数据目录复制（仍独立目录，且删掉 `-shm` 让 SQLite 从 WAL 重建）。脚本同时保留「无渠道时用 `YINGCE_LLM_*` 建探针渠道」的兜底。
- 五个钩子体成功路径不写日志，「零痕迹」可空，因此加了三条正控；正控不成立判 FAIL。

### 偏差 4：未 gate 核心文件

`drama-previs` 的动态 import 站点在 `src/pages/canvas/use-canvas-previs.ts`（canvas 核心 hook）；`services/api/teams.ts`、`lib/ark-assets.ts`、`components/layout/team-space-directory.tsx` 的 import 站点在 user-layout / 核心 hook / 画布节点 / 素材页。按裁决一律不 gate，如实记为 FAIL / CORE_DEPS。

## 后续票建议

1. `drama-previs` 动态 import 接口化（canvas previs → 短剧域），消掉唯一一条真 FAIL。
2. 56 条 CORE_DEPS 按 REQ-02 走接口化：优先 `services/api/teams.ts`（核心钱包 hook）、`lib/ark-assets.ts`（画布节点 / 素材页）、`lib/drama/*`（画布短剧侧栏）、`services/site-traffic.ts`（application 入口）。
3. `pages/inspirations`（灵感大厅）归属待裁决：属被关域就 gate，不属就在 registry 里补一条前端归属登记。
