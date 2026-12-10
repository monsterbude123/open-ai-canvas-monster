---
phase: "02"
plan: "02-14"
status: complete
commits: 1
duration: "58m"
requirements-completed: [REQ-19]
batch: "02-14"
batch-check-rounds: 1
---

## One-liner

管理台出现「Agent 运行时」页（四个执行 Agent 一行一个，状态与原因逐条可见、可就地配渠道/默认模型/允许模型范围），画布「执行 Agent」下拉改由这份配置驱动（只列已启用且可用的执行体、默认模型取配置值），侧栏条目改成「档位 AND 运行期 flag AND 执行 Agent 配置」三闸判定。

## Accomplishments

- **T1 管理页面**（`web/src/pages/admin/agent-runtimes-page.tsx` + `components/agent-runtime-card.tsx`）：按「内置执行体 / 适配 CLI」分组，一行一个可选执行 Agent。卡片字段：展示名 + 标识串 + 类型徽标（内置执行体 / 适配 CLI）+ 接入徽标（已接入生产路径 / 候选 · 适配器未接入）+ 可用性徽标（可用 / CLI 未安装 / 版本不满足 / 适配器未接入 / 未配置模型 / 已停用）+ **后端原因原文**（永远可见，不隐藏、不给空白行）+ 启用开关 + 绑定渠道下拉 + 默认模型下拉 + 允许模型范围多选 + 依赖信息（CLI 命令 / 最低版本 / 实测版本 / 入口 / 适配器 / 当前渠道 / 更新时间）。改动即时 PATCH 保存并回显；非法选择（模型不属于该渠道 / 默认模型不在允许集合 / 模型已停用）由后端 400 拒绝，卡片内原样呈现后端可读原因，并把控件退回保存前状态（不静默改写管理员的选择）。
- **T2 选项来源切换**：画布面板的「执行 Agent」下拉不再用前端写死的 `EXECUTION_AGENT_OPTIONS`（原为裸标识 `dsh`），改读管理台配置：只列 `enabled && integration=ready && status=available` 的执行体，**展示名用配置里的 displayName**（不再把标识串当文案），选中后 runConfig 由配置映射（CLI 型 → `{runtime:"dramagon", agent:<adapterKey>}`；内置执行体 → `{runtime:<key>}`），默认模型取配置的 `default_model_key`（前端模型 id 带渠道前缀，用 `encodeChannelModel` 对上号）。配置读不到时不列任何执行体 → 不发 runConfig 的 agent 键，走后端默认链路（即今天「自动」的行为）。
- **T2 侧栏三闸**：侧栏条目条件从「只判运行期 flag」改成三闸串联——编译期档位常量（`__M_TEAMS__/__M_DRAMA__/__M_ECOMMERCE__/__M_WORKBENCH__`，与 router 同源）+ 运行期 `feature_availability` + 执行 Agent 配置。三个闸取自既有标记，没有新增第二套开关来源。
- **真实浏览器验收**（headless Chrome + CDP，devcontainer 的 vite :3000 + 后端 :8080）：管理台页面渲染出 4 张卡片、8 个下拉、4 个开关、3 个模型勾选框；画布面板「执行 Agent」下拉在配置为空时只剩「自动」（写死的 `dsh` 消失）；临时把 dramagon 配成「已启用 + 渠道 newapi-glm5 + 默认 glm-5」后，下拉出现「Dramagon」，选中后模型自动落到 `CHANNEL_000001::glm-5`，摘要读作「任务运行配置：Dramagon · CHANNEL_000001::glm-5」。验收用的配置行已从 dev 库删除（API 与库均回到原状态：dramagon 仍是「尚未配置」）。

## Task Commits

- t1+t2: 00e55213 feat(02-14): Agent 运行时管理台前端 - 管理页面 + 执行 Agent 选项来源切换 + 侧栏三闸

## Files

- created: `web/src/lib/agent-runtime.ts`（类型 + 纯函数：解析 / 可选集合 / runConfig 映射 / 三闸判定）、`web/src/services/api/agent-runtime.ts`（管理台清单与写入接口 + 会话内共享读取）、`web/src/pages/admin/agent-runtimes-page.tsx`（页面）、`web/src/pages/admin/components/agent-runtime-card.tsx`（单行卡片）、`web/test/agent-runtime-console.test.ts`（node:test 11 条）
- modified: `web/src/pages/admin/components/admin-shell.tsx`（菜单入口）、`web/src/router.tsx`（路由注册）、`web/src/components/canvas/canvas-cloud-agent-panel.tsx`（选项来源切换）、`web/src/components/layout/workspace-sidebar-nav.tsx`（三闸判定）
- 票外但必须改：`web/src/router.tsx`（见 Deviations D1）；`web/src/pages/admin/admin-route-pages.tsx` **未改**（页面文件用 default 导出，router 直接注册，与 `channels-page` 同形态）

## Verification（票面 verify 的实测结果）

| 票面 verify | 退出码 | 末行 |
| --- | --- | --- |
| T1：`cd web && bun run typecheck` | 0 | （stdout 为空，无输出） |
| T1：`bun test web/test/agent-runtime-console.test.ts` | 0 | ` 11 pass` / ` 0 fail` |
| T1（node 形态，容器 Node 24）：`node --test --test-reporter=tap web/test/agent-runtime-console.test.ts` | 0 | `# pass 11` / `# fail 0` |
| T2：同三条（面板 + 侧栏断言在同一文件里） | 0 | 同上 |

- `cd web && bun run lint`（`eslint src test`）→ 退出码 0，无输出。
- 受影响的既有用例复跑（`cd web && bun test test/admin-navigation-search.test.ts test/workspace-route-loading.test.ts test/workspace-sidebar-storage.test.ts test/auth-entry.test.ts test/agent-run-config.test.ts test/admin-ui-regressions.test.ts`）→ 全部通过（`agent-run-config.test.ts` 未改仍绿，证明 agent.ts 契约未动）。
- 真实接口联通：`GET /api/admin/agent-runtimes`（live :8080，登录 verifyadmin）返回四行，把真实响应喂进 `parseAgentRuntimeList` → 解析出 `dramagon:builtin/ready/model_unconfigured`、`claude-code:cli/pending/model_unconfigured`、`codex:cli/pending/model_unconfigured`、`dsh:cli/ready/cli_missing`；`selectableAgentRuntimes` → `[]`；`agentRuntimeRunConfig(dsh)` → `{runtime:"dramagon",agent:"dsh"}`；`agentRuntimeRunConfig(dramagon)` → `{runtime:"dramagon"}`；`agentRuntimeAllowsEntry(dramagon)` → `true`（尚未配置 → 放行）。

## 批级检查（整批一次）

- **批级检查命令**：`bun scripts/verify-before-push.mjs`（PLAN frontmatter 的 batch_verify；PLAN 里那条 `bun --cwd web run typecheck` 在本机不可用，见 Deviations D8）
- **跑了几轮**：1（门禁跑一次；失败项逐条归因后确认没有一条由本票引起，因此没有「修完再跑」的第二轮。另单独跑了 `cd web && bun run test` 做失败归因）
- **逐项结果（14 项 / 失败 7 项）**：
  - ✓ `deploy:profile-generated` 10.4s　✓ `web:typecheck` 14.5s　✓ `web:format` 57.5s　✓ `web:lint` 68.1s　✓ `backend:list-app` 43.8s
  - ✗ `backend:gofmt` 1.6s —— 报的是**全仓** Go 文件（`cmd/…`、`internal/…`），本票没碰任何 Go 文件；根因是 Windows `core.autocrlf=true` 检出成 CRLF（02-13 已记录同一现象）。工作区里另有一处**非本票**的 `.gitattributes` 改动（加了 `*.go text eol=lf`），正是治这条噪音的，未暂存、未提交。
  - ✗ `backend:test-app-1..4`（各 ~35s）+ `backend:test-rest` 105.4s —— 本机 `CGO_ENABLED=0` 无 gcc 的既有噪音（02-13 记同样 85 条 `go-sqlite3 requires cgo`）；**且验收期间有并行 agent 在搬移 backend 域源码**（工作树一度有 500+ 个 backend 文件处于「工作树已删、未提交」状态），后端分片的结果被这次并行改动污染，不能归因到本票。
  - ✗ `web:e2e` 6.9s —— 日志为空（脚本没把 stdout 落进日志）；预演台 E2E 与本票无关，02-13 已记为既有红。
  - ✗ `web:inspiration-release` 15.9s —— `docker/inspiration-release/main.go:353` 用 `syscall.Flock`/`syscall.LOCK_EX`，Windows 未定义 → build failed（既有平台问题，与本票无关）。
  - ✗ `web:test` 27.7s —— 门禁脚本同样没落 stdout。单独跑 `cd web && bun run test`：**本票新增的 11 条全部通过**（在全量套件里也绿）；跑到 390s 时 **Bun 自身 segfault 崩掉**（`panic(main thread): Segmentation fault … Bun has crashed. This indicates a bug in Bun, not your code`，exit 3）——与 02-13 记的「web:test 不收敛（exit 143/124）」同一类既有现象。崩前累计 16 条失败，全部在本票之外：「与后端白名单保持一致」×3（要读 backend 源码，此刻 backend 正被并行 agent 搬走）、多端输入/新 journal 合并 ×5、canvas 键盘/大画布渲染/输入框/项目面板等既有 DOM 用例（02-13 记过 `drama-project-images` 同类既有红）。
- **这一轮修了什么**：None —— 失败项逐条归因后没有一条由本票引起（前端侧四项全绿：typecheck / format / lint / 新测试），按纪律只修本票失败，其余交回编排层。

## Deviations from Plan

- **[R4 - 票外文件] 改了 `web/src/router.tsx`（+2 行）**：管理台路由只在 router 注册，票面 files_modified 没有它 → 不改则页面不可达（管理台入口点了是死链）。且既有用例 `web/test/admin-navigation-search.test.ts` 断言「菜单里每个 path 都要在 router 里注册」，加了菜单项就必须同时注册路由，两处缺一即红。
- **[R4 - 新增纯函数模块] 多了 `web/src/lib/agent-runtime.ts`**：PLAN 只列了 API 模块 `web/src/services/api/agent-runtime.ts`。纯函数（清单解析 / 可选集合 / runConfig 映射 / 三闸判定）必须放在不 import 运行时依赖（axios、i18n）的模块里，否则按硬约束 5「node --test 可跑」加载即炸；AGENTS.md §3 也把纯函数归 `web/src/lib/`。API 模块只留 HTTP 调用与类型。
- **[R4 - 侧栏条目↔执行 Agent 的映射] PLAN 没写哪一条侧栏条目对应哪个执行 Agent**：本票按「由执行 Agent 驱动的产品面」把「短剧制作」与「电商 Agent」映射到内置执行体 `dramagon`，其余条目不绑执行 Agent。第三闸**只对「已显式配置且被停用/不可用」的执行体失败关闭**；尚未配置（默认态）或读不到配置（普通用户无管理台权限）一律放行——否则默认态（没有任何配置行）会把这两个入口对管理员也一并藏掉。
- **[R2 - missing] Agent 配置对普通用户不可读**：`GET /admin/agent-runtimes` 沿用 `RequireAdmin`（02-13 的实现），普通用户拿到 403 → 画布下拉不列执行体（不发 agent 键，走默认链路）、侧栏第三闸退回今天的行为。「普通用户可读的执行 Agent 视图」是后端工作，不在本票 files 内，已记入 Deferred。
- **[R2 - missing] 保留既有契约「模型覆盖独立于执行 Agent」**：硬约束写「配置缺失时不发 runConfig 的 agent/model 键」，但既有契约（`web/test/agent-run-config.test.ts` 的「模型覆盖独立于执行 Agent」）要求没有选执行 Agent 时用户选的模型仍然照发；若把模型键也一并掐掉，这条既有契约判成失败（E1）。按 E1 口径收紧为「**配置派生**的 agent/model 键不发出」，用户显式选的模型覆盖保持独立，并在新测试里补了反向孪生断言钉住旧契约路径仍绿。
- **[R4 - 默认模型的适用范围] 配置里的默认模型只在它落在用户可选目录里时才生效**：前端模型 id 带渠道前缀（`channelId::modelKey`），配置里的 `default_model_key` 是裸模型 key，靠配置里的 `channelId` 对上号（`encodeChannelModel`）。对不上（用户的渠道里没这个模型）时保留用户自己选的模型——直接注入别的渠道的模型 key 会让任务跑在自己的渠道上一个不存在的模型（后端尚未按 Agent 配置改渠道/模型，见 02-13 SUMMARY 的 Next Phase Readiness）。
- **[R4 - 提交方式] 逐文件 `git add -- ":(literal)<路径>"` + `git commit`，没走 `mm-gsd commit`**：`mm-gsd commit` 只按票面 files_modified 重建暂存，会把上面两个偏差文件整票丢掉（本票按编排层点名的 git 纪律执行：逐文件精确暂存、禁 clean/stash/reset --hard、不 push）。提交主题含 `(02-14):` scope。
- **[R2 - missing] 预审工件不覆盖本票**：phase 收敛工件 `.planning/02-REVIEW-CONVERGENCE.md`（round 2，status=passed）覆盖的是 02-01~02-12 共 12 票；02-13/02-14 是 16:06 之后追加的 S7 票，工件早于票面（03:56 vs 16:06），本票没有独立预审记录（编排层声明本票已过 `--plan` 门禁）。按 exec 卡纪律如实记下，不自行替计划背书。
- **[R4 - 工具形态] PLAN verify 里的 `bun --cwd web run typecheck` 在本机是假绿**：bun 1.3.14 不接受 `run` 之前的 `--cwd`，它打印用法文本并以 0 退出 → PLAN 的 `grep -q "^$"` 会命中用法文本里的空行，**类型检查根本没跑**。换成能跑的形式 `cd web && bun run typecheck > out 2>&1` 又是假红（bun 把 `$ tsc --noEmit` 打到 stderr，合并后没有空行 → grep 落空）。本票实跑的是 `cd web && bun run typecheck`：**退出码 0、stdout 0 字节**（即类型检查真的跑了且无输出）。同类问题见 02-RESEARCH R11 对 `bun --cwd web run build` 的记录。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）

- `web/src/lib/agent-runtime.ts` 的 `parseAgentRuntimeView` —— 只校验用到的字段（key/type/integration/status/allowedModelKeys 等），后端新增字段会原样透传而不报错；这是刻意的宽松（后端加字段不该让管理台整页红）。
- `web/src/pages/admin/components/agent-runtime-card.tsx` 的渠道模型下拉 —— 用的是管理端渠道列表的 `models` 数组，可能含已停用模型；选中已停用模型由后端 400 拒绝并回显原因，没有在前端过滤。
- `web/src/pages/admin/components/agent-runtime-card.tsx` 的「允许模型范围」多选 —— 只列所选渠道的模型；「空 = 不额外限制」这条语义来自 02-13 的后端约定，页面只用提示文案说明，没有前端强制。
- 画布「执行 Agent」下拉的**模型**下拉仍是用户自己的文本模型目录，不是该执行 Agent 的 `allowedModelKeys`；Agent 配置里的允许模型范围目前只用于管理台配置面，尚未作为前台可选集生效（后端也不消费）。
- 侧栏第三闸只绑到「短剧制作」「电商 Agent」两条目 → `dramagon`；这个映射是产品口径判断（PLAN 未写），不是配置表里逐条声明的关系。
- 执行 Agent 选项只有能读 `/admin/agent-runtimes` 的账号（管理员）看得到；普通账号恒为「自动」。

## Deferred Issues

- Agent 配置对普通用户不可读（管理接口 + `RequireAdmin`）：普通用户的画布面板拿不到执行 Agent 清单 → 下拉恒为「自动」、侧栏第三闸恒放行。补法是后端加一个只暴露「已启用且可用」的用户可见读接口（并由后端按配置决定 run 的渠道/模型 = REQ-19 最后一段）。→ 编排层开票。
- 运行期仍由前端自由传渠道/模型（`backend/internal/app/cloud_agent.go` 的请求字段），Agent 配置表还没进 run 执行路径：02-13 SUMMARY 的 Next Phase Readiness 已记，本票只切了「选项来源」。→ 编排层开票。
- `web/src/pages/admin/ui/controls.tsx` 的 `AdminSwitch` 传 `size="default"`，antd 6 报 `size="default" is deprecated`（浏览器验收里可见）。这是既有共享控件的问题，功能开放页同样会报；本票只是又多渲染了 4 个开关。→ 既有噪音，未顺手改（AGENTS.md §8：不修无关问题）。
- `web/test/workspace-sidebar-checkin.test.ts` 在本机红（用例按 `\n` 断言源码，Windows 检出是 CRLF）——既有 CRLF 噪音，与本票无关；本票没碰该文件。→ 归编排层/CI（Linux 检出为 LF）。
- `web/test/site-traffic.test.ts` 的「请求日志按记录时间展示」用例在多文件同跑时 5s 超时，单跑通过 —— 既有 flaky，本票没碰该链路。→ 归编排层。

## Threat Flags

- 没有新增端点、认证路径或信任边界：前端只消费 02-13 已有的 `GET /api/admin/agent-runtimes` 与 `PATCH /api/admin/agent-runtimes/:key`，鉴权沿用后端 `RequireAdmin`，页面挂在既有的 `/admin` 子树（仅管理员可达）。
- 新的读请求面：工作台侧栏与画布面板会各请求一次管理端清单接口（普通账号得到 403，请求不成功但也不影响功能；读取失败按「退回今天的行为」处理，不向用户报错）。清单接口每次都会探测 CLI 版本（后端 5s 超时），因此前端做了会话内共享读取（同一请求复用）。

## Issues Encountered

- **工作区里有并行 agent 在改动**：本票开工时工作区是干净的；期间出现了一处**非本票**的 `.gitattributes` 改动（加 `*.go text eol=lf`），并且有另一路在**物理搬移 backend 域源码**（工作树一度有 500+ 个 backend 文件处于「工作树已删、未提交」状态，数字还在涨）。本票没碰这些文件、没暂存它们；批级检查里的后端分片与「与后端白名单一致」三条 web 用例失败，与这次并行改动直接相关，不能算到本票头上。
- devcontainer 的 bind mount 不投递宿主机 inotify：改前端源码后必须重启 vite（`touch` 无效）。验收前重启了 vite（`bun run dev`，日志 `.local/logs/web-dev.log`）。
- 验收时临时在 dev 库给 `dramagon` 写了一行配置（验证下拉与默认模型），验收后用 `bun:sqlite` 删回原状；期间发现后端进程读到的是同一个库文件（`CANVAS_BACKEND_DATA_DIR=/workspaces/open-ai-canvas/.local/verify-fresh-data`），中途因我自己随后又发了一次 PATCH 把行写回去，绕了一圈才回到「dramagon 尚未配置」的原状态（现 API 与库一致）。
- 排查期间重启过一次后端（同一二进制 `/home/vscode/.cache/yingce-server`、同一组环境变量、同一个数据目录），只为确认它读的是同一个库文件；重启后 :8080 正常（401/登录均正常）。

## Next Phase Readiness

- 执行 Agent 的选项来源已经是配置表；下一步（REQ-19 最后一段）是让**运行期**也吃这份配置：后端按 `agent_runtime_configs` 决定 run 的渠道与模型，前端不再自由传参。当前前端仍会把 runConfig.model 发出去（模型覆盖独立于 Agent 的既有契约），后端消费配置时要决定优先级。
- 前端模型 id 是 `channelId::modelKey`，Agent 配置里的 `default_model_key` 是裸模型 key；两边对齐必须带 `channelId`（本票在面板里用 `encodeChannelModel` 做了这个映射）。
- `bun --cwd web run <script>` 在本机（bun 1.3.14 / Windows）不生效且**会假绿**：它打印用法文本并退出 0。判据命令请用 `cd web && bun run <script>`。
- 本机 `web:test` 全量套件不收敛（既有），门禁以专项测试 + typecheck + lint 为准。

## Self-Check: PASSED

（9 个改动文件全部在盘；`git merge-base --is-ancestor 00e55213 HEAD` 实测为真（当前分支 `feat/phase-01-modular-agent-runtime` 的祖先，`git rev-parse HEAD` = 00e55213）；工作区里的 `.gitattributes` 改动与 backend 域源码搬移**均非本票产生**（未暂存、未提交）；本文件按纪律不 commit；未 push。）
