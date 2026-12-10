---
phase: 01
kind: REVIEW-CONVERGENCE
round: 2
new_judgment: 4
open_judgment: 4
status: blocked
created: 2026-12-03
judge: 冷只读子代理（全新上下文；输入面=PLAN×9+CONTEXT+REQUIREMENTS+codebase-map）
---

# 01-REVIEW-CONVERGENCE（phase 一次预审 · round 1）

判定：**blocked — [REVIEW-CONVERGENCE-STALLED] 触发**。

## Round 2 复核结论(Judge 原文,2026-12-03)

- [RESOLVED] B1: 新票 01-10 真实存在且机制成立;但其落地范围自洽性有新 BLOCKER N1。
- [NOT-RESOLVED] B2: 「全票残余 cd=0」为假——01-06:54 仍有 `cd backend &&`(cwd 即 backend 必失败);且原生目录参数只改了半截,错配系统性残留 ≥8 票(01-03/01-05/01-06/01-07/01-08/01-09/01-10 的 verify/batch 里混着"标志假定仓库根"与"cwd 声明子树"两种形态)。
- [RESOLVED] B3: 五处已核销;残留第六处 N5(01-01 T2)与修坏的 N2(01-05 T2)。
- [RESOLVED] B4: 四个测试文件均已在对应票 files。

### 新发现
- [BLOCKER] N1: 01-10 files/verify/action 不自洽——搬走两叶子包后仍引用它们的代码远超票面三件(两个 bridge 127+ 行、service 别名 2 个、handler 2 个+api.go 注册);task_worker.go 零叶子引用,真正 worker 启动在 service.go:221(不在票面口径)。
- [BLOCKER] N2: 01-05 T2 verify 第二行是本轮修坏的:`! grep ... 2>&1 | tee ...` 取反作用整条管道,恒红或恒绿两种读法都坏。
- [BLOCKER] N5: 01-01 T2 verify 仍是最初卷曲单行形态(零匹配绿短路路径),B3 同类第六处。
- [WARNING] N3: 01-04 T1 awk 零输入行默认 exit 0,守卫空过。
- [WARNING] N4: 全部两行守卫只断言"非零匹配"不断言 --- PASS;go test|tee 管道退出码取 tee 恒 0,测试真红票级仍绿(系统性)。
- [INFO] 重复守卫行(冗余无害);01-10 与 01-06 同波可接受;go -C / bun --cwd 语法有效。

## 收敛判据判定

round 1 未清 4,round 2 未清 4(B2 残留 + N1/N2/N5)——**计数不降** ⇒ `[REVIEW-CONVERGENCE-STALLED]` 触发,按纪律停下升级到人。

## Round 2 修复记录（BLOCKER → 处置）

- B1 叶子域「整体搬走」无落地 → **新票 01-10**（wave 6，depends 01-05）：pose_library 与 inspirations 物理移入 `backend/internal/_detached/`（README-only 目录对 go toolchain 不可见），git revert 可整体恢复；01-05 恢复 3 任务内（T4 抽出）；CONTEXT sequencing S6 行对应票改为 01-05、01-10。
- B2 verify/cwd 系统性错配 → cwd 统一重分配（主命令根）；混合票的跨树命令改工具原生目录参数：`go -C backend test/build`（Go 1.20+）、`bun --cwd web run/test`、`node --test backend/...`；全票残余 cd = 0（read_first 散文中的引用不计）。
- B3 五处 grep 守卫语义反转 → 全部替换为官方两行形态（`tee` 落盘 + `! grep -q "no tests to run"`）。
- B4 四处 verify 断言的测试文件无创建任务 → 补进对应票 files（auth_provider_substitutable_test.go / widget_projection_test.go / leaf_domain_toggle_test.go / module_assembly_test.go）。

原 round 1 判定文本（存档）：

## 发现清单（Judge 原文）

- [BLOCKER] REQ-02/01-04+01-05 「零外部引用的域整体搬走」无任何票真正落地 — REQUIREMENTS.md:8 要求叶子域「整体搬走」；01-04 T3 明写「物理搬走放 S6」，而 01-05（S6）全部 action 只有装配闸与前端 chunk 门，无任何搬移任务，covers 声称与 action 内容错位。
- [BLOCKER] 01-01/01-02/01-03/01-05/01-06/01-07/01-08/01-09 verify 命令与各票 frontmatter 声明的 cwd 系统性错配，按声明执行必然失败。
- [BLOCKER] 01-02/01-06/01-08/01-09 五处 verify 的 grep 守卫语义反转：测试真正运行时判失败、出现 "no tests to run" 时反而判通过。
- [BLOCKER] 01-03/01-04/01-05 verify 断言的测试函数无任何任务创建对应测试文件，按票面执行将以 "no tests to run" 失败（对照口径：01-02 T3 显式把测试文件列入 files）。
- [WARNING] D-05/01-09 共享任务板实现路径冲突且该让步未登记进 CONTEXT deferred。
- [WARNING] D-17/01-08 covers 声称覆盖但 CLI 侧唤醒语义无任何落地 action。
- [WARNING] 01-03 T1 新造 3 方法 authProvider 接口，与 D-09/D-14「复用既有 auth.Host seam」相悖，票内 Truth 与 action 指向不同接口。
- [WARNING] 01-04/01-05 叶子域装配出现两套未声明同源的闸，与 D-10 存在张力。
- [WARNING] 01-05 deploy-modules.generated.ts 的生成命令与 vite 构建时的 profile 注入源悬空。
- [WARNING] 01-05 T1 生成 personal 后常量停留 personal 态，full 基线判据无可执行 verify。
- [WARNING] REQ-01/01-09 收口无实现性 action 且 verify 不覆盖交付物。
- [WARNING] REQ-09/D-02 的 policy 层与 console 部分能力九票均无落地任务，覆盖口径不一致（01-06 自认部分 ✓ vs 01-08 记 ✓ 矛盾）。
- [WARNING] 任务级 files 含票级 files_modified 未登记的文件。
- [WARNING] 01-06 T1/T2 的 stdout 语义词表与 CONTEXT 记录的 ReadOutput 词表不一致（approval_wait vs bridge_error）。
- [WARNING] 01-06 T2 fails_when 与 verify 脱节（「能被 Go 拉起」无机器判据）。
- [INFO] 01-01 T1 verify 归属条目阈值（≥20）与 Goal「30+ 域」不一致。
- [INFO] covers 错挂：01-05→D-16、01-03→D-13（实际落地在 01-06/01-09）。
- [INFO] 01-09 Truth 2 执行成功无机器判据（verify 只到解析断言）。
- [INFO] sequencing S3/S5 标 ∥ 而票链全串行；E10 并行未落并行入口票。
- [INFO] D-11 baseline.json 7 个 allowance 在 01-06 重写协议层后未声明收缩。
- [INFO] 01-07 T2 MCP→Go 执行的回调传输路径未声明。
- [INFO] 01-05 wiring 字段与 files_modified 不一致（含 service.go/main.go）。
- [INFO] 01-09 T2 RunConfig 解析发生在 Go 侧还是 Node 侧未声明。

## Deferred Issues（WARNING 带进施工，不在本轮改稿）

W1 D-05 任务板让步 → 落 CONTEXT deferred；W2 D-17 CLI 侧 kept 语义 → 01-06 T1 契约定义补字段（施工期）；W3 authProvider 接口形态 → 施工时按 auth.Host 形态实现（不改票面）；W4 叶子域双闸 → 01-05 施工时由 profile 常量驱动 hooks 开关；W5 generated.ts 生成命令 → 01-05 施工时由 deploy-profile 一并产出；W6 personal 态残留 → 01-05 T2 施工时先回切 full 再跑基线；W7 REQ-01 收口 → 01-09 施工时 verify 补知识库存在断言；W8 REQ-09 覆盖口径 → 以 01-06 的「部分」为准，01-08 covers 改注；W9 files 双清单一致性 → 施工时同步 plan 级清单；W10 stdout 词表 → 01-06 施工时 ReadOutput 增补 approval_wait 或 adapter 映射到 bridge_error；W11 01-06 T2 fails_when → 施工时补 Go 拉起冒烟。

## 轮次记录

| 轮 | 新增判断项 | 处置 |
| --- | --- | --- |
| 1 | 4 BLOCKER / 11 WARNING / 8 INFO | BLOCKER 回 plan 修；WARNING 归上表；INFO 照列不挡 |

---

## Round 3 系统性重写(2026-12-03,用户授权后执行)

**方法变更**(round 1/2 逐条补丁 → round 3 先提炼根因再统一模板):

三个根因(23 条发现的归约):R1 verify 是意图描述非可执行命令;R2 执行模型模糊;R3 票边界按意图不按波及面。

四条纪律:①verify 先跑后写;②执行根唯一+工具原生目录参数;③files=波及面;④正面断言(grep -q -- "--- PASS" / ^ok )。

**修复清单**:
- B2 终结:10 票 cwd 统一重分配(主命令根或 `.`),跨树命令全部工具原生参数(go -C backend / bun --cwd web / node --test backend/...),全票活 cd=0,verify/files/batch 路径字面量统一仓库根相对。
- N1 终结:01-10 诚实扩票(9 文件,T1 后端引用面/T2 handler+api/T3 测试更新),Judge round 2 指名的全部引用面逐项进 action,含 service.go:221 worker 启动行。
- N2/N5 终结:守卫统一为 `tee → grep -q -- "--- PASS"|^ok → ! grep -q "no tests to run"` 三段链。
- 附加:01-02 T1 vet 直跑(退出码直达);01-05 T3 chunk 判据改计数=0 硬断言;01-10 T1/T2 策略矛盾消解(删除而非复制,git revert 恢复)。

**机器门禁终态**:10 票 ✗ 0 / ! 0(01-01~01-10)。

**Judge round 3 核销状态**(本轮复核后):B2 修复待终核销;N1/N2/N5 round 3 已核销;4 WARNING 修复落地(vet 直跑/chunk 硬断言/01-08 build 形态/01-10 矛盾消解);INFO 文件清单卫生部分落地。

判定:**等待 round 3 终核销**(Judge 对 B2 终结与 WARNING 修复的确认)。

---

## Round 4-5 终核销(2026-12-03,复用 Judge via SendMessage)

**方法**:按用户裁决的子代理复用规则执行——独立执行子代理修 7 条(1 新实例),此后 Judge 通过 SendMessage 续接两轮核销(0 新实例)。本轮新增实例 = 1(对比旧模式 2+),且复用 Judge 首轮即引用上轮发现原文逐条核销,精度无损。

**round 4 核销**:5/7 已清(NB1×5、B2 残留×6、W-01-02/W-01-05/W-01-08 全部核销);N1 窄口径 + W-01-10 同根因未清(01-10 T1 action ③④ 的 git mv 残留 + T1 verify 未缩小)。

**round 5 终核销**:2 条全核销——
- N1:T1 action ③④ 已改 `git rm`/`git rm -r`(直接删除,不进 _detached),files 与 action 对齐,0 处 git mv 残留。
- W-01-10:T1 verify 已缩小为 `./internal/app/ ./internal/service/`(构建序自洽),全仓验证归 T2;T1=5 文件/T2=4 文件;_detached 全程无 .go。

**判定:passed(可以开工)。**

范围外存档(施工注意,不重开):01-10 T2 verify 的裸换行续行需执行时合并单行;git 操作按仓库根展开散文简写路径。

## 子代理复用规则(本次沉淀,反馈于 mm-gsd-core#38)

长任务里执行者和 Judge 各只建一次、全程 SendMessage 复用;只有当某个角色要核销自己产出的东西时才为那个角色新开冷上下文。
