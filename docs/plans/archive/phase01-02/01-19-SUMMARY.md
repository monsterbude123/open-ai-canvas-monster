---
phase: 01
plan: 01-19
status: complete
duration: "51m"
criteria: S6
covers: D-10, D-14, REQ-11, REQ-02
commits: 3
  - 4d7df171
  - d00d5073
  - fb86d828
  - 4d7df171
  - d00d5073
  - fb86d828
---

# 01-19 SUMMARY：画布核心对短剧域模块的动态 import 按档位 gate

> 口径更正（主上下文自认）：01-19 票面写的「CORE_DEPS 单列参考不计入、要求 `DEPLOY_CHUNKS_OK`」与 01-16 的裁决（核心依赖被关域模块 → `DEPLOY_CHUNKS_BLOCKED_CORE_DEPS`，不算通过）自相矛盾。执行方照票改了判定分支（`d00d5073`），已按主上下文指示改回严格三态并修正仪器（`fb86d828`）。`d00d5073` 保留在历史里作为该错误的留痕。

## 原子块

### 块 1 — T1 import 站点按档位 gate（commit `4d7df171`）

- `web/src/pages/canvas/use-canvas-previs.ts`
  - 模块顶层新增 `declare const __M_DRAMA__: boolean;`（由 `web/vite.config.ts` 的 define 注入）
  - `const loadDramaPrevisModule = __M_DRAMA__ ? () => import("@/lib/canvas/drama-previs") : null;`——**条件展开省略**（不置空函数），档位关闭时死分支里不留下任何 `import()` 语句
  - 调用点（`prepareDramaPrevis`）由 `await import("@/lib/canvas/drama-previs")` 改为
    `if (!loadDramaPrevisModule) throw new Error("当前部署未启用短剧，剧情段投送不可用");` + `await loadDramaPrevisModule()`
  - full 档位：同一 import 路径、同一调用时序（仍在 `画布或账号已切换` 校验之前发起）；关闭态错误经 `use-canvas-drama.ts` 的 `run()` 以 `message.error(error.message)` 呈现，不崩、不静默
- `web/test/deploy-profile-drama-previs.test.ts`（新增，4 用例）
  - 源码形态：gate 常量声明在顶层、动态 import 恰好 1 处且位于 `__M_DRAMA__ ?` 条件展开内、调用点不再有未 gate 的 `await import`
  - gate 语义（用真实源码片段求值，只把 `import()` 换成 stub）：full → 加载器仍是函数且 stub 收到 `@/lib/canvas/drama-previs`；personal → 加载器为 `null`、零 import 调用、guard 抛可读错误且不是 `TypeError`
  - 回归护栏：`web/src` 下动态 import 该入口的站点只有 `pages/canvas/use-canvas-previs.ts` 且带档位常量
- 未改 `web/src/lib/canvas/drama-previs.ts`：整份文件都是短剧域专属面（`findDramaPrevisDraft` / `buildDramaPrevisScene`），没有可拆的 core 最小面，故按票面走「gate import 站点」路线，不洗白归属

### 块 2 — T2 判据复跑、判定口径纠正与档位恢复（commit `fb86d828`）

- `scripts/verify-deploy-profile-chunks.mjs`
  - **判定恢复严格三态**（`d00d5073` 的放宽已回退）：真 FAIL > 0 → `DEPLOY_CHUNKS_FAIL`（exit 1）；真 FAIL = 0 且 CORE_DEPS > 0 → `DEPLOY_CHUNKS_BLOCKED_CORE_DEPS`（exit 1）；两者都归零才 `DEPLOY_CHUNKS_OK`（exit 0）
  - 末行同时带**进展**（`真FAIL=…` + 域专属缺席数）与**缺口**（`CORE_DEPS=…`）两个数；真 FAIL 归零这条进展保留在末行
  - **仪器修正：gate 只保护动态 import**。一条边要算「gate 已保护」必须同时满足三条，缺一即回到 CORE_DEPS：
    1. 导入方是 gate 站点（文件里出现该域的 `__M_<域>__`）
    2. 该 specifier 只有动态 `import()` 形态，没有静态值导入（`import x from` / `import "x"` / `require`）；整条 `import type ... from` 会被构建期擦除，不算静态值导入
    3. 目标源码路径**不在 personal 清单里**（按实际存在性兜底）
  - 未受保护的 gate 站点边在 CORE_DEPS 清单里标注原因（`gate 站点但未受保护：静态 import` / `目标仍在 personal 清单`），不静默丢弃
- 复跑 `DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs`（devcontainer `yingce-dev`，Node 24.22 / bun 1.3.13 / go 1.25.14）
- 验证后档位已恢复 full：`web/src/lib/deploy-modules.generated.ts` 与 `backend/internal/app/modules_generated.go` 首行均为 `// 部署档位：full`，`git diff` 为空

## verify 末行

| T | 命令 | 末行 |
| --- | --- | --- |
| T1 | `node --test --test-reporter=tap web/test/deploy-profile-drama-previs.test.ts` | `# pass 4` / `# fail 0`（exit 0；`bun test` 同一文件 `4 pass 0 fail`） |
| T2 | `DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs` | `DEPLOY_CHUNKS_BLOCKED_CORE_DEPS 真FAIL=0（域专属入口全部缺席 25 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=57（核心依赖被关域模块，需接口化/归属重划，后续票）`（exit 1） |

## 三类计数

**域专属缺席数 25 / 真 FAIL 数 0 / CORE_DEPS 数 57**

| 域 | 域专属路径 | full 清单入口 | personal 缺席 | personal 仍在 |
| --- | --- | --- | --- | --- |
| drama | 118 | 9 | **9** | **0** |
| ecommerce | 96 | 6 | 6 | 0 |
| teams | 11 | 3 | 3 | 0 |
| workbench | 16 | 4 | 4 | 0 |
| traffic | 12 | 1 | 1 | 0 |
| ark | 17 | 2 | 2 | 0 |
| poselib | 0 | 0 | 0 | 0 |
| inspiration | 0 | 0 | 0 | 0 |

- 01-16 的唯一真 FAIL（`src/lib/canvas/drama-previs.ts`）已清：drama 由「缺席 8 / 仍在 1」变为「缺席 9 / 仍在 0」，域专属缺席数 24 → 25
- **没有边从 CORE_DEPS 变成真 FAIL**：真 FAIL 仍是 0，仪器修正只把被误判为「已保护」的边退回 CORE_DEPS
- **CORE_DEPS 57 与票面参考 56 的差**：旧仪器按文件归类 gate 站点，把 `router.tsx` 的两条静态边（`→ src/pages/projects/studio/studio-opening.tsx`、`→ src/lib/team-query-keys.ts`）藏进了 gate 桶 → 新仪器下基线是 58；本票 T1 真实消掉 1 条（`use-canvas-previs.ts → drama-previs.ts` 动态 import 已进死分支且目标不在 personal 清单）→ 57
- 仍在 CORE_DEPS 的 gate 站点边共 4 条，全部是静态 import：`use-canvas-previs.ts → drama-canvas-projection.ts`、`use-canvas-previs.ts → services/drama-canvas.ts`、`router.tsx → projects/studio/studio-opening.tsx`、`router.tsx → lib/team-query-keys.ts`（前两条是本票 T1 引入 gate 常量后暴露的，后两条是旧仪器一直藏着的）
- 构建体量：full 基线与还原后均为「清单源码入口 112 个 / dist/assets 1724 个」，personal 为「87 个 / 1642 个」

## 与 PLAN 的偏差

1. **票面口径错误（主上下文自认）**：01-19 票面要求「CORE_DEPS 单列参考不计入 + `DEPLOY_CHUNKS_OK`」，与 01-16 裁决冲突。执行方照票改了判定分支（`d00d5073`），随后按主上下文指示改回严格三态（`fb86d828`）。**教训：不许用改判代替修复。**
2. **仪器准确性问题已修**：gate 只保护动态 import，且必须以 personal 清单的实际存在性兜底；按文件归类会低估 CORE_DEPS、掩盖真实耦合。
3. **`web/src/lib/canvas/drama-previs.ts` 未改**（frontmatter `files_modified` 列了它）：T2 的拆分是条件项（「若需要拆才拆」），实测整份文件无 core 最小面可拆，按票面走 gate import 站点路线。
4. **T1 verify 命令需加 `--test-reporter=tap`**：devcontainer Node 24.22 的 `node --test` 默认 reporter 是 spec（输出 `ℹ fail 0`），票面的 `grep -q "^# fail 0"` 需要 TAP 输出才命中；命令本身与票面一致，只多一个 reporter 参数。
5. 单元测试用 `node:test`（票面 verify 命令是 `node --test`），同时兼容 `bun test`（仓库 `bun run test` 会扫到该文件，实测 `4 pass 0 fail`）。

## 未改的仪器性质（待裁决，非本票范围）

- 纯 `import type ... from "<被关域模块>"` 也算一条 CORE_DEPS 边（例如 `use-canvas-drama.ts → drama-previs.ts`）。类型导入在构建期擦除、产物里没有耦合，按 REQ-02「先接口化」的口径它算源码级依赖。本票**没有**动它——收紧会降低 CORE_DEPS，等于调口径，留主上下文裁决。

## 环境与状态

- 全程在 devcontainer `yingce-dev`（`/workspaces/open-ai-canvas`，与宿主同一工作树）执行构建与测试；git 操作在宿主执行
- 提交按票面逐文件 `git add -- ":(literal)<路径>"`；**未 push**；未触碰工作区里既有的 dramagon 改动与未跟踪文件
- 提交前档位已恢复 full，两个生成产物 `git diff` 为空
