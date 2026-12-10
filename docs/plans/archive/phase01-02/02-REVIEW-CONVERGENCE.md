---
phase: 02
kind: REVIEW-CONVERGENCE
round: 2
new_judgment: 28
open_judgment: 0
status: passed
created: 2026-12-06
judge: 冷只读子代理（全新上下文；输入面=PLAN×12+CONTEXT+REQUIREMENTS+RESEARCH+codebase-map；复用同一实例做终核销）
---

# 02-REVIEW-CONVERGENCE（phase 一次预审 · round 1–2）

判定：**passed（可以开工）**。

## 方法（本轮与 phase 01 的差别）

phase 01 的预审是「子代理逐条读文件核事实」。phase 02 的预审改成三层分工：

| 环节 | 归谁 | 本轮实测 |
| --- | --- | --- |
| 取证（切 `file:line` 行段 / grep 实测 / 计数） | 脚本 | 16 条主张的证据全部机械切片 |
| 声明 vs 证据是否一致 | 决策模型（jev-local，choice 题型，evidence-strict） | **一次批量调用** 9,338 input tokens 核完 16 条，16/16 `supports`，`fallback_defaults=0` / `parse_failures=0` / `dropped_answers=0` |
| 取舍 / 修法正确性 / covers 是否虚认领 | 冷上下文只读子代理（语义判断） | round 1：8 BLOCKER + 20 WARNING + 6 未核实项 |

**决策模型的判别力自检**：同批故意掺一条反向声明（「`backend/internal/agent/dramagon/console` 有生产 importer」，实为 grep 零命中），被判 `contradicts` p=0.97 —— 未被顺从。

**round 1 的成本形态问题（已修）**：预审代理在 round 1 连续 8 轮重复「再核实一批 load-bearing facts」，每轮只吃 3~4 项，范围自扩，168 次工具调用 / 21.8M token / 75 分钟。成因是派活给了**开放任务且无条目上限**。round 2 改为**逐条核销 28 条 + 明确「核不完列未核实项、不许自行补读」**，成本降到 **17 次工具调用 / 8.5 万 token / 110 秒**（约 250 倍）。这条已立成规则（见「沉淀」）。

## Round 1（预审，2026-12-06）

判定：**blocked** —— 8 BLOCKER + 20 WARNING。

### BLOCKER（8）

| 编号 | 发现 | 机械证据 |
| --- | --- | --- |
| B1 | 四票 `batch_verify` + 02-09 T3 用 `tail -1 … \| grep DEPLOY_CHUNKS_OK` 取判定行，**恒取不到** | `scripts/verify-deploy-profile-chunks.mjs` 的判定行在**倒数第 3 行**，其后 `:367-377` 的 finally 块还打印两行「已还原生成产物」；实跑输出第 128–131 行 |
| B2 | 02-01 T1 的 `grep -q "未变化"` 在 personal→full 序列下**恒空** | `backend/cmd/deploy-profile/main.go:245-260` 只在磁盘内容逐字相同时打印「未变化」 |
| B3 | 02-05/02-07 的 `node --test web/test/agent-run-config.test.ts` **不可运行** | 该文件用 `bun:test` + `@/` 别名；node 两者都不认 |
| B4 | 02-07 T1 的 `-run "TestMailboxTeam\|TestRunTeam"` **匹配不到**本票用例 | `team_run_test.go` 用例名一律 `TestTeamRun*`，顺序相反 |
| B5 | 02-06 T1/T2 的 `-run` 模式**改动前就匹配到既有测试**（自证式断言） | `apikey_auth_test.go` 已有 `TestAPIKeyAuth*`；`handler/system_proxy_stream_test.go` 已存在 |
| B6 | drama 边 `router.tsx → studio-opening`（静态值 import）在票面约束下**无合法出路** | `router.tsx:11` 顶层静态值 import；符号在 `:229`/`:237` 作 Suspense fallback 必须同步可用 → 不能 lazy；目标文件在仪器 `DOMAIN_RULES.drama.dirs` 内 |
| B7 | `router.tsx` 的 teams 边（`@/lib/team-query-keys`）**无人承载** | `router.tsx:18` 顶层 import，用于 `:422-423` 的 root 路由 loader/shouldRevalidate（在 teams gate 之外）；仪器按 basename 前缀判域 |

### WARNING（20）

W1 router.tsx 多 owner｜W2/W3 侧栏/顶栏多 owner｜W4 架构门禁对 console 空洞成立（`baseline.json` 只登记 `internal/agent/dramagon/policy`）｜W5 `audio_billing_measure.go:102-103` 注释称按解码采样数、`:126-131` 实现取 `out_time_us`｜W6 `cloud_agent_team_test.go:366-395` 的既有断言语义相反｜W7 灵感域 gate 点归属｜W8 断言字面量改动前即成立（`音频`=11 / `uncertain`=6 / `inspiration_feed`=1）｜W9 守卫漏类型边｜W10 e2e 未带 `-tags e2e`｜W11 租户/限流执行点在 `handler/auth.go:695` 不在 T1 files｜W12 门禁两层口径矛盾｜W13 full 断言无区分力｜W14 API Key 进请求 JSON 与 auto_decision 冲突｜W15 `runtime-dsh.mjs` 不在 `backend/Dockerfile:81-87` 的 COPY 清单｜W16 架构门禁不覆盖 console｜W17「承认不可关」与 `CORE_DEPS=0` 互斥｜W18 波次与 `<sequencing>` 不一致｜W19 02-01/02-09 同波都改写同一对生成物｜W20 共享核心文件多 owner 的其余 7 个文件。

### 6 条未核实项（round 1 明确标注，未自行补读）

02-04 六个文件的域 import 行未逐行核到｜`lib/creation-mode.ts` 是否依赖 `lib/inspirations` 未核到｜02-02 的 files 是否含 admin 侧两文件未核到｜各票 wave 与 DAG 推导值未逐票复核｜02-01 与 02-09 文件清单是否重叠未下结论｜02-11 是否把判据脚本列入 files 未确认。

## Round 2（终核销，2026-12-06 · 复用同一 Judge）

判定：**passed** —— 28 条**全部已核销**，0 条未核销，3 条未核实项（均不影响判定）。

### 核销结果

- **8 BLOCKER 全核销**：B1 四票 batch_verify + 02-09 T3 全改 `grep -qE "^DEPLOY_CHUNKS_…"`（按前缀取判定行）并写明「判定行在倒数第 3 行」；B2 序列改 personal→personal→full；B3 改 `bun test web/test/<file>`（仓库根相对）；B4 `-run "TestMailboxTeam|TestTeamRun"` + 断言 `--- PASS: TestTeamRunMultipleWorkersExecuteConcurrently`；B5 改唯一前缀用例名 `TestAPIKeyAdminManage` / `TestSystemProxyUncertainReasonCodes`；B6 去掉 `deferred(<ProjectDetailPage />, <StudioOpening />)` 的第二参数（`router.tsx:94` 的 `deferred` 有核心侧默认值 `<WorkspaceRouteLoader />`），顶层静态 import 整条消失；B7 `teamIdFromPath` 迁进核心文件 `lib/workspace-routes.ts`。
- **20 WARNING 全核销**：其中 W17 选了「改 D-23」分支（「承认不可关」重新定义为**整域常驻**，三档都以该域组 CORE_DEPS 归零收口，不允许半关）；W12 选了「两层并存」分支（比对目标 = 产物自声明档位；提交态偏离 full 且未显式声明则红）；W19 选了「02-09 移 wave 2」（不改判据脚本的还原语义）。
- **抽查 2 条未核实项**（Judge 自行挑选）：`lib/creation-mode.ts` **不** import `lib/inspirations`（只有 `:2` 的注释提到）→ 成立；02-04 的域 import 行已逐条写进 action（抽核 `application.tsx:13` 与 action 字面一致）→ 成立。

### Round 2 抓出的一处残留（已由主上下文修正）

我挪 `use-ark-library-reconcile.ts`（02-04 T2 → T3）时，只改了 task 的 `<files>`，**没同步 action / read_first / fails_when** —— 处置描述留在了不拥有该文件的 T2，而拥有它的 T3 没写。Judge 判为「残留（需一行修正，不影响本轮判定）」。

**修正**：T2 的 action 摘掉该条类型边描述、read_first 去掉该路径、fails_when 改为「任何形态，含类型边」；T3 的 action 补上 `use-ark-library-reconcile.ts:3` 的类型边描述与「守卫口径与仪器 `importForms()` 同口径」。

### 主上下文另行修正的门禁阻断（5 处，Judge 无冲突）

1. 02-04 T2 补 `web/test/deploy-profile-core-deps.test.ts` 进 files（verify 引用该文件，字面不在 own → 判假前提）。
2. 02-05/02-06/02-07 的 `bun --cwd web test test/X.test.ts` → `bun test web/test/X.test.ts`（原字面与 files 字面不等同样判假前提；**2026-12-06 已实测可跑**：仓库根执行 `bun test web/test/agent-run-config.test.ts` → 5 pass / 0 fail，`@/` 别名由 bun 从文件侧 tsconfig 解析）。
3. 02-04：`use-ark-library-reconcile.ts` 从 T2 挪到 T3（T2 补测试文件后 6 个超「每 task ≤5」预算；该钩子属 ark 组，归 T3 更贴）。
4. 02-11 T2：断言字面量 `inspiration_feed`（改动前已 1 次，恒真）→ `InspirationFeedContentHashes`（改动前 0 次，有区分力）。同类有区分力的字面量：`CORE_DEPS`=0、`域源码可达数`=0、`SHIP`=0、`out_time_us`=0。
5. 02-09 wave 1→2 + `depends_on: [02-01]`（W19）。

## 机器门禁终态

12 票 `mm-gsd check --plan` **✗ 0**；`mm-gsd spec render --what tickets --phase 02` → 12 票；`mm-gsd check` 状态一致。

## 最终票面与波次

| wave | 票 | 阶段 |
| --- | --- | --- |
| 1 | 02-01 | S0 本地构建入口 + 生成器 `-check` + 一致性门禁 + LF 收口 |
| 2 | 02-02、02-09 | S1 单一标记源 ‖ S0 容器/CI 接线 + 判据仪器 |
| 3 | 02-03 | S2-a drama 组 + `router.tsx` 的 drama 边 |
| 4 | 02-10 | S2-b teams 组 + 三个共享核心文件 + 灵感域归属 |
| 5 | 02-04 | S2-c traffic/ark/ecommerce 组 |
| 6 | 02-11 | S2-d 判据收口 + 观察项记录 |
| 7 | 02-05 | S3 第二执行体 adapter 生产化 |
| 8 | 02-06、02-07 | S4 计费运维 ‖ S5 团队模式生产化 |
| 9 | 02-08 | S6-a console 接线 + verdict 全覆盖 |
| 10 | 02-12 | S6-b 容器 e2e + D-25 前置复核 |

## 沉淀（本轮立的三条规则）

1. `~/.agents/skills/jev-usage/scripts/jev-verify-batch.mjs` + SKILL.md 新增「批量证据核验」节 —— **首选 MCP 工具层一次调用**（`jev_verify` 的 `claims[]` / `jev_classify` 的 `items[]`，MAX_ITEMS=64），脚本仅在 MCP 未连上时兜底。
2. `~/.zcode/AGENTS.md` 新增一行：核对走 jev 批量不派子代理逐条读；派活必须写条目上限 + 「核不完列未核实项、不许自行扩大范围」。
3. `~/.agents/rules/mm-gsd-playbook.md` 第 8 节 + 上游 [mm-gsd-core#50](https://github.com/monsterbude123/mm-gsd-core/issues/50)（派活模板加条目上限与未核实项出口；核验类任务默认形态改为「脚本取证 → 批量判定 → 残留项才给子代理」）。

## 开工前置（不属于本工件，供编排层执行时对账）

- phase 01 未 SHIP：PR 推送待用户确认；推送前 `bun scripts/verify-before-push.mjs`。
- 音频计费口径（E4）待用户拍板（改 `measureAudioFile` 按解码采样数算，或留 3 个红测试 + CI 兜底）—— 影响 02-12 与 CI 绿度。
- 02-12 T1 的容器 e2e 需要真实 docker 环境（`-tags e2e`，门关闭时是 skip、退出码恒 0）。
