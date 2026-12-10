---
phase: 02
scope: S0-S2 首批四票（02-01 档位接入构建流水线 / 02-02 单一标记源 / 02-03 CORE_DEPS 清偿第一批 / 02-04 CORE_DEPS 清偿第二批 + 判据收口）+ S3-S6 第二批四票（02-05 第二执行体 / 02-06 计费运维面 / 02-07 团队模式生产化 / 02-08 console 与 policy 补全）
status: complete
---

# 02-RESEARCH：S0~S6 拆票的研究记录

> 只读研究。读到什么、决定了什么，逐条给出 file:line。第一批结论见 R1~R12 与「摘要（第一批）」，第二批见 R13~R24 与「摘要（第二批）」。
> 研究触发：files_modified 跨 ≥3 顶层目录（backend/ + web/ + scripts/ + deploy/ + .github/ + .devcontainer/ + docs/）→ 必须成文。

## R1 档位生成器契约（F21 的代码级确认）

- 读 `backend/cmd/deploy-profile/main.go`。`moduleKeys` 固定 8 个 key（`:30-39`）；`validateModules` 要求档案**恰好登记 8 个 key**，多写/漏写生成期报错（`:175-204`）；`writeGenerated` 只在内容变化时落盘（`:245-260`）；`resolveRepoRoot` 从 cwd 向上找「含 `backend/go.mod` 的目录」（`:96-127`）。
- **决定**：生成器可从仓库根以 `go -C backend run ./cmd/deploy-profile -profile <name>` 调用（cwd=backend → 父目录即仓库根），不需要 `cd`。一致性门禁必须复用生成器自己的输出格式，不能在 JS 侧另写一份格式（否则格式漂移）→ 门禁走生成器 `-check` 开关。

## R2 两个生成物是入库文件，当前是 full 档位

- `backend/internal/app/modules_generated.go:2` = `// 部署档位：full`，`EnabledModules` 8 个 key 全 true（`:7-16`）；`web/src/lib/deploy-modules.generated.ts:3` = `export const DEPLOY_PROFILE = "full";`（`:4-13` 8 个 key 全 true）。
- **决定**：D-26 的「入库 + 一致性门禁」是现状延续，不需要迁移历史；门禁的比较基准 = 生成物自己声明的档位名（不是硬编码 full），否则 personal 构建后门禁必红。

## R3 全仓构建入口清单（B5 的完整波及面）

grep 实测 `vite build|bun run build|go build` 的结果：

| 入口 | 位置 | 事实 |
| --- | --- | --- |
| `Dockerfile`（web 镜像） | `:11` `FROM oven/bun:1.3.9 AS web-build`；`:20` `COPY web ./`；`:34` `RUN CANVAS_PACKAGED_INSPIRATIONS=1 bun --bun ./node_modules/vite/bin/vite.js build` | 生产前端镜像唯一构建路径；**该阶段没有 Go** |
| `backend/Dockerfile`（backend 镜像） | `:34` `backend-build` 段；`:50` `COPY backend ./`；`:55-60` `go build` 三路（server / migrate-schema / migrate-sqlite-postgres） | 后端 `EnabledModules` 是编译期常量，必须与档位一致 |
| `web/package.json` | `:8` `"build": "tsc --noEmit && vite build"` | 本地与 Vercel 入口 |
| `web/vercel.json` | `:4` `"buildCommand": "bun run build"` | 间接入口 |
| `.github/workflows/publish-images.yml` | `:127-142` `docker/build-push-action@v6` + `build-args`（现只有 BUILD_VERSION/COMMIT/TIME） | 发布链路；不传档位则永远 full |
| `.devcontainer/dev.sh` | `:62` `go build -o "$SERVER_BIN" ./cmd/server`；`:85` `bun run dev` | dev 不产产物，但前后端各读一次生成物 → 可能一个 full 一个 personal |

- **决定 1（关键约束）**：web 侧生成器**不能在 web-build 阶段跑**（bun 镜像无 Go）。落法：在 `Dockerfile` 里新增一个 `golang:1.25-alpine` 的 `deploy-profile` 阶段（先于 web-build），生成两个产物，再 `COPY --from=deploy-profile` **在 `COPY web ./` 之后**把 `web/src/lib/deploy-modules.generated.ts` 覆盖进 web 镜像——顺序反了会被仓库里的 full 产物覆盖回去。
- **决定 2**：`backend/Dockerfile` 的生成器步骤必须在 `COPY backend ./`（`:50`）之后、`go build`（`:55`）之前；且要补 `COPY deploy/profiles`，因为 `resolveRepoRoot` 要在仓库根找到 `deploy/profiles/<name>.json`。`backend/go.mod` 带本地 replace（`:43-47` 注释：`github.com/casdoor/go-sms-sender => ./third_party/go-sms-sender`），生成器阶段要一并 `COPY backend/third_party`，否则模块图加载报 `reading third_party/.../go.mod: no such file or directory`。
- **决定 3**：`web/vercel.json` **不改**：Vercel 构建镜像没有 Go 工具链，跑不了生成器 → Vercel 只能出 full；personal 走 Docker / 本地入口。此事实写进 02-01 的 `<action>` 与 `<auto_decisions>`，不留「环境变量就能切」的含糊说法。
- **决定 4**：`.devcontainer/dev.sh` 消费同一个档位变量（默认 full），在后端构建前跑一次生成器，保证 dev 前后端同档位。

## R4 B7：判据脚本在 Windows 上不可 spawn bun（机制确认）

- `scripts/verify-deploy-profile-chunks.mjs:49` `const BUN = process.env.DEPLOY_E2E_BUN || "bun";`；`:98` `execFileSync(command, args, { cwd, ... })`（无 `shell`）；`:113` `run(BUN, ["run", "build"], WEB)`。
- **核实结论（回答协调者的问题）**：`DEPLOY_E2E_BUN` **确实被用上**（`:49` 读、`:113` 用），`DEPLOY_E2E_GO` 同理（`:48`）；问题只在**默认值** `bun`：本机 PATH 上是 npm shim（`AppData\Roaming\npm\bun` + `bun.cmd`，无 `bun.exe`），Node 在 Windows 上不经 shell 无法 spawn 无扩展名 shim → `execFileSync` 抛错时 `error.status === null`，脚本把它包成 `DEPLOY_CHUNKS_FAIL bun run build 失败`（`:99-103`、`:364-366`）。
- **决定**：默认解析必须落到**可 spawn 的 `bun.exe`**（DEPLOY_E2E_BUN 优先保留），不能只写「用 DEPLOY_E2E_BUN 指定」——那把责任推给跑判据的人。兜底顺序：显式环境变量 → PATH 上的 `bun.exe` → npm 全局包目录 `node_modules/bun/bin/bun.exe` → `shell: true` 调 `bun`。
- `scripts/verify-personal-hooks.mjs` **不使用 bun**（只有 `GO`，`:43`；`:152` 跑 `go run ./cmd/deploy-profile`）→ 本次不改它。

## R5 判据仪器的工作区副作用 → 同波并行不安全

- `scripts/verify-deploy-profile-chunks.mjs:272-277` 先备份两个生成产物；`:283-290` 依次切 full → personal → full 并**各跑一次完整构建**；`:110-113` 每次构建前 `rmSync(web/dist)`；`:367-376` 在 `finally` 里按备份字节还原。
- **决定**：两个 S2 票若同波并行，各自跑这条脚本会互相删除 `web/dist`、互相把对方的 personal 产物还原成 personal → 判定结果本身可能是错的，工作区也会被污染。因此 S2 两票**必须顺序执行**（02-03 wave 3 → 02-04 wave 4，02-04 depends_on 02-03），这同时满足「S2 完成判据是联合判据」这一事实（02-CONTEXT `<sequencing>` S2 行）。

## R6 B6：侧栏与管理台确实不读编译期常量

- `web/src/components/layout/workspace-sidebar-nav.tsx` 全文 `__M_` 出现 **0 次**：`buildNav()` 的条目条件只有运行期 flag（`:72` teams、`:73` drama、`:74` ecommerce、`:80-81` workbench 图片/视频）；`:163` 的 `TeamSpaceSwitcher` 也只看 `teamsEnabled`。
- `web/src/pages/admin/components/feature-availability-panel.tsx` 的 `rowState()`（`:200-207`）只有 on/off/partial/blocked 四态，无「本档位未装载」态；徽标文案在 `:428-437`。
- `web/src/pages/admin/components/admin-shell.tsx:74-91` 已按 `__M_TRAFFIC__` / `__M_ARK__` gate 菜单项（traffic 行见 `:103`）——同一页面里两种口径并存。
- **决定**：02-02 的显隐改造必须复用**同一份派生**（从既有 `DEPLOY_MODULES` 派生，不新增第二套开关存储，D-27），并在 admin-shell 与 feature-availability-panel 两处都用它。

## R7 摇树硬约束（改前端 import 站点时的不可违反条件）

- `web/src/lib/workspace-route-modules.ts:11` 注释 + `:17-30` 形态：被关域条目**条件展开省略 key**（`...(__M_X__ ? {...} : {})`），**不能置 null**，否则 `warm()`（`:55-61`）解引用崩。
- `web/src/pages/canvas/use-canvas-previs.ts:31` 是既有正确形态：`__M_DRAMA__ ? () => import(...) : null`，调用点先判空再抛可读错误；同文件 `:13-15` 的三条**静态** import 仍在（01-19 的仪器把「gate 站点但静态 import」判为未受保护）。
- **决定**：02-03/02-04 处置 CORE_DEPS 时，凡走「动态 import + gate」路线，必须是条件展开 + 调用点可读错误，不是置 null。

## R8 CORE_DEPS 的核心侧文件分布（grep 实测，作为分票依据）

判据规则见 `scripts/verify-deploy-profile-chunks.mjs:55-64`（域规则）与 `:249-268`（边判定）。按该规则 grep 出的**核心侧**文件：

- **drama（9 个核心文件）**：`components/canvas/canvas-cloud-agent-panel.tsx`、`components/canvas/canvas-drama-adopt-modal.tsx`、`components/canvas/canvas-drama-sidebar.tsx`、`hooks/use-workspace-document-title.ts`、`pages/canvas/project.tsx`、`pages/canvas/use-canvas-drama.ts`、`pages/canvas/use-canvas-previs.ts`、`router.tsx`（`router.tsx:11` 静态 import `pages/projects/studio/studio-opening`）、`themes/longying-ink/index.ts`（静态 import `themes/longying-ink/drama.css`）。
- **teams（10 个核心文件）**：`components/layout/workspace-sidebar-nav.tsx`、`components/layout/workspace-top-bar.tsx`、`hooks/use-space-credit-overview.ts`、`hooks/use-wallet-balance.ts`、`layouts/user-layout.tsx`、`lib/workspace-routes.ts`、`pages/assets/index.tsx`、`pages/create/index.tsx`、`pages/settings/profile-pane.tsx`、`router.tsx`（`router.tsx:18` 静态 import `lib/team-query-keys`）。
- **traffic（7 个核心文件）**：`application.tsx`、`components/layout/workspace-sidebar-nav.tsx`、`pages/canvas/index.tsx`、`pages/canvas/use-canvas-project-lifecycle.ts`、`pages/create/creation-recent-canvases.tsx`、`pages/create/index.tsx`、`welcome-application.tsx`。
- **ark（7 个核心文件）**：`components/canvas/canvas-node-generation.ts`、`components/canvas/canvas-node.tsx`、`hooks/use-ark-library-reconcile.ts`、`pages/assets/asset-library-cards.tsx`、`pages/assets/asset-library-panels.tsx`、`pages/assets/index.tsx`、`pages/settings/index.tsx`。
- **交叉文件（决定分组的关键）**：`router.tsx`（drama+teams）、`components/layout/workspace-sidebar-nav.tsx`（teams+traffic）、`pages/create/index.tsx`（teams+traffic）、`pages/assets/index.tsx`（teams+ark）。这 4 个文件是唯一的跨组交叉点。
- **决定（分组）**：按域分组必须让每个域整组落在同一票，否则「按域判读」的机器判据会跨票互相依赖。唯一能同时满足「按域分组」与「零文件重叠」的分法是：**02-03 = drama + teams（含上述 4 个交叉文件的全部域边）**，**02-04 = traffic + ark + ecommerce**。ecommerce 组在 01-16 记为 1 条，本轮 grep 未在核心侧定位到对应文件 → 以判据脚本打印的清单为准（执行期若出现，先把对应核心文件补进 files_modified）。
- **决定（顺序）**：见 R5，02-03 → 02-04 顺序执行。

## R9 B4 灵感域归属（协调者 2026-12-06 裁决，纳入 S2 归属重划）

- 拆两半：**core 半** = `web/src/lib/inspirations/`（`catalog.ts` / `daily-order.ts` / `resolve.ts`），被 `lib/creation-mode.ts`、`pages/create/index.tsx`、`pages/create/creation-workspace-empty.tsx`、`pages/create/creation-inspirations.ts` 直接依赖 → 任何档位都必须装。
- **可摘半（inspiration 域）** = `web/src/pages/inspirations/`（`index.tsx` / `inspiration-detail-modal.tsx` / `inspiration-editor-modal.tsx`）+ `web/src/stores/use-inspiration-store.ts` + `web/src/services/inspiration-catalog.ts`；共享面是 service → lib 的单向引用，**拆分点在 service 与 lib 之间**。
- `web/public/inspirations/` 不存在；灵感静态内容是**构建期产物**（`Dockerfile:34` 的 `CANVAS_PACKAGED_INSPIRATIONS=1` + `web/scripts/inspiration-content.mjs prepare` 打成 zip，运行期下载到 `/opt/canvas-release/inspirations`）→ 摘域的减体收益不在 JS chunk 上。
- **决定**：inspiration 可摘半的 gate 与归属登记放 02-03（它已拥有 `router.tsx`）；判据脚本里 `src/pages/inspirations/` 的 OPEN_ITEM 登记（`scripts/verify-deploy-profile-chunks.mjs:80-85`）在 02-04 按本裁决收敛。

## R10 后端 inspiration_feed 孤儿（记录现状，不做破坏性迁移）

- 01-10 把 `backend/internal/inspirations`（app 层）移出编译树后，下游残留：`backend/internal/repository/inspiration_feed.go` 的 `InspirationFeedContentHashes` / `SaveInspirationFeedEntries`（实测零生产调用者）、`backend/internal/model/models_inspiration.go` 的 `InspirationFeedEntry`（只剩 `backend/internal/database/migrations.go:299` 的 version 87 与 `backend/internal/database/schema.go:150` 的 AutoMigrate 引用）。
- **决定**：迁移 87 是已发布链（AGENTS.md §5/§7 的迁移账本禁删条目），本批**只记录现状**（「承认不可关」口径），不做删表/删列迁移；清理需另开拍板票。

## R11 现有 PLAN 约定与可复用命令形态（phase 01 实跑过的）

- frontmatter 形态照 `.planning/01-19-PLAN.md:1-18`：`covers: D-10, D-14, REQ-11, REQ-02`（不带方括号，逗号分隔）；`files_modified` 用块状 `- ` 一行一个；`<files>` / `<read_first>` 同行逗号分隔（`.planning/01-03-PLAN.md` T3、`.planning/01-04-PLAN.md` T2 均为逗号形态并通过门禁）。
- 可直接抄的命令形态：`go -C backend test -count=1 -v -run <Name> ./internal/app/ 2>&1 | tee <f> && grep -q "^ok " <f> && ! grep -q "no tests to run" <f>`（`.planning/01-01-PLAN.md` T2）；`node --test --test-reporter=tap web/test/<file>.test.ts`（`.planning/01-19-SUMMARY.md:54`，末行 `# pass N` / `# fail 0`）；`bun --cwd web run typecheck`（`.planning/01-03-PLAN.md` T3，末行 `$ tsc --noEmit`）。
- **反例（不要抄）**：`.planning/01-05-SUMMARY.md:61` 记录 `bun --cwd web run build` 在本仓库不被支持（把 `build` 当文件路径、只列脚本）→ 本批**不**用 `bun --cwd web run build` 跑前端构建，改由仓库根的 node 脚本内部设 `cwd: web`（照 `scripts/verify-before-push.mjs:112-129` 的形态：它在 `cwd: WEB` 下跑 `bun run typecheck/lint/test`）。
- `scripts/verify-before-push.mjs:273-283`：任一检查失败 → 退出码 1 → 可直接作为批级门禁。

## R12 换行噪声（Windows autocrlf）

- `.gitattributes:1-13` 已钉 LF 的路径：`plugin-packages/*.sh`、`backend/internal/ecommerceskills/**`、`backend/internal/app/testdata/**`、`backend/builtin/**`、`backend/internal/prompts/previs-manual/**`。**两个生成物未钉 LF** → Windows `core.autocrlf=true` 下生成器每次写 LF 会让 `git status` 显示 modified（内容 diff 为空）。
- **决定**：02-01 补 `backend/internal/app/modules_generated.go text eol=lf` 与 `web/src/lib/deploy-modules.generated.ts text eol=lf` 两行。

## R13 S3 死标签的机制定位（A1 的代码级证据）

- `backend/internal/agent/dramagon/runtime.mjs` 的 `handleLine`（`:194-260`）分发优先级是：桥齐备且 `modelIdOf(request) !== ""` → `runBridgeLoop`（`:216-220`）；否则有 llm → 直连（`:221-223`）；否则才进 adapter 分支（`:224-259`）。
- `backend/internal/agent/runtime/runtime.go` 的 `Run`（`:119-143`）**每次**都起桥并把 `request.BridgeURL` / `request.BridgeToken` 写进请求 → 生产路径永远命中桥环 → adapter 分支不可达（这就是 A1「adapter 字段是死标签」的机制）。
- **决定**：02-05 的 T2 必须新增一个 **adapter 优先**的宿主入口，而不是在既有分发里改优先级（既有入口的桥环行为是「影策自研环」，不能被改）。

## R14 runtime 注册表与 S13 判据口径（A4 的判据形态）

- `backend/internal/agent/runtime/runtime.go:99-101` 的 `runtimeRegistry` 只有 `dramagon` 一个 key；`:107-117` 的 `resolveRuntime` 对未知 key 报错不静默回退。
- `scripts/verify-team-mailbox-e2e.mjs:115-128` 的 `registeredRuntimes()` 用正则从 `runtime.go` 的 `runtimeRegistry = map[string]runtimeKind{` 块里取 key；`:321` 判 `runtimes.length >= 2`；`:322-326` 不足时打印 `S13_RUNTIME_SWITCH_BLOCKED` 并明文「**不得用同一 runtime 换 adapter 冒充**」；`:328-345` 达标时用 `runConfig.runtime = <alternate>` 真跑一遍切换并打印 `S13_RUNTIME_SWITCH_OK`；`:355-364` 三条子项只成立两条时如实报 `S13_PARTIAL`（退出码 1）。
- 脚本的团队成员清单本来就写 `adapter: "dsh"`（`:153-154`）。
- **决定**：第二个 key 必须是**真的另一种执行形态**（新增入口文件），不能用同一入口换名字；02-05 的 T3 必须按脚本的末行口径记录，不得改判据脚本的判定分支来制造通过。

## R15 DSH profile 声明的注入契约没有生产者（A3 的具体形态）

- `deploy/dsh/profile-yingce/cordis.patch.yml:17-28` 明文要求「Go 每次 run 必须注入」`YINGCE_BACKEND_ORIGIN` / `YINGCE_SYSTEM_CHANNEL_ID` / `YINGCE_SYSTEM_MODEL_ID` / `YINGCE_API_KEY` / `YINGCE_MCP_BRIDGE_CMD` / `YINGCE_MCP_BRIDGE_ARGS` / `YINGCE_MCP_USER_ID` / `YINGCE_MCP_RUN_ID`；`:30-45` 是模型流量走系统渠道代理的 provider 覆写；`:56-83` 是 MCP 工具通道。
- 实测：全仓**没有任何生产者**（grep 只命中 `adapters/dsh.test.mjs`、`mcp-server.mjs:289` 与 e2e 测试的读取侧），`backend/cmd/mcp-stdio/main.go` 存在但 `backend/Dockerfile` 不编译它、运行镜像不 COPY 它。
- **决定**：02-05 的 T1 必须补上注入生产者（app 装配 → ProcessRequest → runtime 进程环境 → DSH 子进程环境），并让镜像带上 MCP 桥可执行文件；缺任一项时响亮失败，不静默用默认值。

## R16 runtime 进程环境白名单

- `backend/internal/agent/runtime/runtime.go:160-166` 的 `cmd.Env` 只放行 `PATH` / `NODE_ENV` / `YINGCE_AGENT_RUN_DIR` / `HOME` / `TMPDIR` → DSH 需要的运行期事实**进不了子进程**。
- **决定**：扩展白名单时只放行本次 run 需要的 `YINGCE_*`，不把宿主环境整体倒进子进程（密钥只经环境变量，D-19 + AGENTS.md §5）。

## R17 前端执行 Agent 选项是裸标识（D-20 的落点）

- `web/src/services/api/agent.ts:180` `export type ExecutionAgent = "dsh";`；`:183` `EXECUTION_AGENT_OPTIONS = ["dsh"]`；`:186-193` `executionAgentRunConfig("dsh")` 映射成 `{ runtime: "dramagon", agent: "dsh" }`——这是死标签的前端面。
- `web/src/components/canvas/canvas-cloud-agent-panel.tsx:221-233` 的原生 `<select>` 把选项串直接当文案渲染（`:225` 的「自动」是硬编码的缺省项）；`:243` 是执行 Agent 选择器；`:195-198` 的摘要文案直接拼选项串。
- **决定**：要「如实标注」必须给选项配展示名（选项串与展示名分离），否则界面上仍是裸的 `dsh`。

## R18 E1 的前提与仓库事实冲突（uncertain 订单的核对入口已存在）

- 后端路由：`backend/internal/handler/finance.go:602` `GET /admin/billing-orders`（`:613` 默认 `status=review`）、`:620` `POST /admin/billing-orders/batch-resolve`、`:639` `POST /admin/billing-orders/:id/resolve`。
- service 面：`backend/internal/app/finance.go:343` `AdminBillingOrderPage`、`:388` `ResolveBillingOrder`、`:396` `ResolveBillingOrders`、`:373-386` 的校验（管理员 + 核对依据 + settle/refund）。
- 数据面：`backend/internal/repository/finance_billing.go:166-178` 的 `AdminBillingOrders`——`status == "review"` 的过滤条件**包含** `BillingStatusUncertain`（`:172-174`），另含 running 超 40 分钟与 reserved+任务终态；状态闭集见 `backend/internal/model/models.go:112-116`（reserved / running / settled / refunded / **uncertain**）。
- 前端：`web/src/services/api/wallet.ts:641-649` 的列表与单笔/批量 resolve；`web/src/pages/admin/components/credit-operations-panel.tsx` 的列表与核对弹窗；管理台导航项 `web/src/pages/admin/components/admin-shell.tsx:116`「积分运营」。
- 另有 `backend/internal/app/billing_auto_refund.go` 的自动退回 worker（默认关闭，`:26-28`），其扫描面 `repository/finance_billing.go:157-163` 同样含 uncertain。
- **决定**：02-CONTEXT E1「管理台既看不到列表也无法逐笔核对或释放」与仓库事实冲突 → 02-06 **不新建入口**，改为核实覆盖面并把边界写进 pending-test（这属事实优先，不是缩小范围）。

## R19 E3 的缺口是实的（API Key 只有签发函数，没有管理路由）

- `backend/internal/app/apikey_auth.go:193` `IssueAPIKey(userID, label)` 存在，但**只有测试调用**（`apikey_auth_test.go:73`）；`:143` `VerifyAPIKey` / `:170` `APIKeyAuthUser` 是鉴权读取面；`:161` `APIKeyAuthChannelEnabled` 是通道开关判定。
- `backend/internal/handler/auth.go:685-706` 的 `systemProxyCurrentUser` 是唯一的 Bearer 读取点（`:695` 的默认关闭判定不许放宽）；全仓**没有**签发 / 吊销 / 列表的 HTTP 路由。
- 前端 `web/src` 搜不到任何系统渠道 API Key 的管理界面（`channel-settings-pane.tsx:258` 的「API Key」是渠道自身的密钥，不是本通道的 Key）。
- **决定**：02-06 的 T1 补齐管理路由 + 管理页 + 租户限流语义（E6），默认关闭语义不变。

## R20 E2 的可定性面（系统渠道失败分支与流式读取）

- `backend/internal/handler/auth.go:519-571` 的失败分支：连接中断（`:522`）、响应读取失败（`:543`）、超限（`:545`）、上游 524（`:568`）、结算失败（`:565`）、调用日志写入失败（`:563`）——全部落 `markSystemProxyBillingUncertain`，核对备注只有一句中文，**没有机器可读的原因码**。
- `backend/internal/handler/system_proxy_stream.go:30-60` 的 `streamSystemProxyResponse`：写给客户端失败返回 `writeErr`（`:57-58`）、上游读失败返回 `readErr`、超限返回 `errSystemProxyResponseTooLarge`（`:14`）——三者当前在宿主侧被合并成同一条文案（`:551`）。
- **决定**：E2 的定性方法 = 给每个失败分支一个可区分的原因码 + 比较流式与非流式两条请求的订单终态；不靠猜。

## R21 E4 / E5 现状（音频口径与异步上限）

- `backend/internal/app/audio_billing_measure.go:104-133` 的 `measureAudioFile` 仍取 ffmpeg `-progress` 的 `out_time_us`（`:126-131`）——文件头注释 `:102-103` 声称「按解码采样数」，与实现不一致；3 个既存失败测试的前提成立。
- `backend/internal/app/task_worker.go:16` `newAPIChannel2TaskSyncMaxAge = 5 * time.Minute`（E5，D-24 暂不参数化）。
- **决定**：02-06 的 T3 只产出两种口径的可判定对照交用户拍板，**不改实现**；E5 只留现状记录。

## R22 S5 团队模式现状（C1~C5 的代码级证据）

- `backend/internal/app/cloud_agent_team.go:13-14` 与 `:279-280`：成员 run 走**平台级**（`req.CanvasID = ""`），理由是画布上的 cloud_agent run 互斥；`:140-144`：进程重启后已启动过的一轮直接写失败终态；`:146-152`：直接调 `dramagon.NewMailbox()` / `dramagon.NewTeam(...)`。
- `backend/internal/agent/dramagon/team_run.go:194-222`：`teamRoles` 只记**一个** manager 与**一个** worker；`:271-273`：manager 的子任务只派给那一个 worker；`:165-171`：成员循环各自 goroutine（并行底座已在）；`:362-378`：收敛判定按「manager 收到板上每条任务的回报」计算。
- `backend/internal/app/cloud_agent_run_config.go:82-84`：`cloudAgentTeamMaxMembers = 8` 硬编码（注释自述是安全上限，不是产品决策）；`:32-38` 成员形状（id / role / adapter / model / workspace）；`:108-116` 角色闭集 manager / worker / peer。
- 画布独占判定在 `backend/internal/app/cloud_agent.go:429` 的 `CreateCloudAgentRun` 与 `:689` 的 `canvas_agent_busy`（409）。
- 前端：`web/src` 搜 `team_started` / `team_member_started` / `team_message` / `team_completed` **零命中** → 团队事件前端零消费（C1 的直接证据）。
- **决定**：02-07 的三块分别落在 dramagon 编排（T1）、app 装配（T2）、前端呈现（T3）；成员画布上下文走「服务端委派」而不是放宽全局互斥。

## R23 S6 现状（console 零 importer / verdict 只接两条 / container 零真实调用）

- `backend/internal/agent/dramagon/console/console.go:66-111` 的六个入口齐备（Roots / Limits / Process / Workspace / Mailbox / Team / Route / NewBudget）；`routing.go:44-66` 的 `Router.Resolve` 与 `budget.go:71-125` 的 `Budget` 零调用者；`console.go:80-97` 的 `Workspace` 只解析校验不建目录（D3）。
- policy verdict 的两处接线：`backend/internal/app/cloud_agent_pi_coordinator.go:209`（失败路径）与 `:609-613`（完成路径）；未接的四条收尾路径：`cloud_agent_interjection_pi.go:152` 的 `settleCloudAgentPiFinalAnswer`、`cloud_agent_pi_bridge.go:512` 的 ask_user 分支、`cloud_agent_context_compaction.go:453` 的 `finalizeCloudAgentInterruptedCompaction`、`cloud_agent_runtime_scheduler.go` 的调度完成分支。
- `backend/internal/agent/dramagon/container_docker.go` 的 `DockerDriver` 已实现五操作（`Create:93` / `Resume:126` / `Suspend:138` / `Destroy:150` / `Status:163`），`docker run` 已带 `--init`（`:182`），但**零生产调用者**（01-08 的 G-01-6）；`:93-110` 的 Create 走 `adoptExisting`（`:110`）做幂等。
- **决定**：02-08 的 T1（console 接线）、T2（verdict 全覆盖）、T3（容器 e2e + D-25 复核）；容器生命周期落在 Go 的 e2e 构建标签测试里（照 `dramagon/minimal_loop_e2e_test.go` 的既有形态）。

## R24 架构门禁对 console 接线的约束

- `backend/internal/agent/architecture/ast.go:286` 的 `CheckDomainImports` 遍历 `internal/` 下的域包，域包 import `internal/app` 或 `internal/service` 即报红（`baseline.json` 逐条豁免，`:367-369` 有 `internal/agent/dramagon/policy` 的登记）。
- `console.go:13-14` 自述同纪律：「本包不得 import internal/app / internal/service（架构门禁），也不 import policy——策略层与操作台各自独立，两边的类型由宿主在装配点对上」。
- **决定**：02-08 的接线方向固定为 **app → console**；console 不得反向依赖 app；接线后必须跑架构门禁测试（`go -C backend test ./internal/agent/architecture/`）。

## 摘要

1. 生成器可从仓库根以 `go -C backend run ./cmd/deploy-profile -profile <name>` 调用；一致性门禁复用生成器 `-check`，不在 JS 侧另写输出格式（R1）。
2. 两个生成物入库且当前是 full；门禁基准 = 生成物自己声明的档位名，硬编码 full 会让 personal 构建必红（R2）。
3. web 镜像的 web-build 阶段是 bun 镜像、无 Go → 生成器必须放在更早的 `golang:1.25-alpine` 阶段，且 `COPY --from` 必须在 `COPY web ./` 之后，否则被仓库里的 full 产物覆盖（R3）。
4. `backend/Dockerfile` 的生成器步骤要 `COPY deploy/profiles` 与 `backend/third_party`（go.mod 本地 replace），否则模块图加载失败（R3）。
5. Vercel 无 Go 工具链 → `web/vercel.json` 不改，Vercel 只出 full；personal 走 Docker/本地入口（R3）。
6. `DEPLOY_E2E_BUN` 确实被用上；B7 的根因是默认值 `bun` 在 Windows 上不可 spawn；修法是默认解析到真实 `bun.exe` 并保留环境变量覆盖（R4）。
7. 判据脚本会真实改写两个生成产物并 `rmSync(web/dist)`，同波并行两票会互相污染 → S2 两票顺序执行（R5）。
8. 侧栏与管理台都不读编译期常量；「本档位存在的域」从既有 `DEPLOY_MODULES` 派生，不新增第二套开关来源（R6、D-27）。
9. 动态 import 的 gate 必须条件展开省略 key、不能置 null（R7）。
10. CORE_DEPS 的跨组交叉文件只有 4 个（router.tsx / workspace-sidebar-nav.tsx / pages/create/index.tsx / pages/assets/index.tsx）→ 零重叠分法：02-03 独占 router.tsx 与 drama 组，02-10 独占另 3 个共享文件与 teams 组，02-04 收 traffic + ark + ecommerce，02-11 收判据与观察项；每个共享文件只有一个 owner，owner 连同该文件内全部域边一起处置（R8，票号经 2026-12-06 重切后同步）。
11. 灵感域按 B4 拆两半：`lib/inspirations/` 属 core，`pages/inspirations/` + store + service 属 inspiration 域，拆分点在 service 与 lib 之间（R9）。
12. 后端 inspiration_feed 孤儿只记录现状，不动已发布迁移 87（R10）。
13. 复用 phase 01 实跑过的命令形态；不用 `bun --cwd web run build`（01-05 已实测不支持）（R11）。
14. 两个生成物补 `.gitattributes` 的 `text eol=lf`（R12）。

## 摘要（第二批补充）

1. 生产路径永远命中桥环：`runtime.go:142-143` 每次都注入桥坐标，`runtime.mjs:216-220` 桥优先 → adapter 分支不可达；第二个执行体需要**新增一个 adapter 优先的宿主入口**（R13）。
2. S13 判据从 `runtime.go` 的注册表块正则取 key，少于 2 个即 `S13_RUNTIME_SWITCH_BLOCKED`；脚本明文拒绝「同一 runtime 换 adapter」冒充（R14）。
3. `cordis.patch.yml:17-28` 声明的八个 `YINGCE_*` 运行期注入**全仓没有生产者**，`backend/Dockerfile` 也不编 `cmd/mcp-stdio` → 这是 A3「装配设计缺失」的具体形态（R15）。
4. runtime 子进程环境白名单只有 5 个变量，扩展时只放行本次 run 需要的（密钥只经 env）（R16）。
5. 前端执行 Agent 选项是裸标识 `dsh`，面板把选项串当文案渲染 → 「如实标注」必须给选项配展示名（R17）。
6. **E1 的前提与仓库事实冲突**：uncertain 的人工核对入口已存在（3 条管理路由 + service + `status=review` 过滤含 uncertain + 管理台「积分运营」面板 + 自动退回 worker）→ 02-06 不新建入口，只核实覆盖面并写边界（R18）。
7. E3 是实缺口：`IssueAPIKey` 只有测试在用，无签发/吊销/列表路由，前端无管理界面（R19）。
8. E2 的定性面：系统渠道失败分支全落 uncertain 且无机器可读原因码；流式读取把「读失败 / 写失败 / 超限」合并 → 补原因码 + 流式与非流式对照（R20）。
9. E4 的实现仍取 `out_time_us`（文件头注释与实现不一致），3 个红测试前提成立；E5 的 5 分钟上限按 D-24 不动（R21）。
10. 团队编排只支持一个 manager + 一个 worker（成员循环的并行底座已在）；成员 run 是平台级无画布；重启即失败；上限硬编码 8；前端零消费 team 事件（R22）。
11. console 六入口齐备但零生产 importer；verdict 只接完成与失败两条收尾路径（另有四条未接，文件与行号已定位）；容器 driver 五操作已实现且带 `--init`，但零真实调用（R23）。
12. 架构门禁要求 app → console 单向接线，console 不得 import app/service（R24）。
