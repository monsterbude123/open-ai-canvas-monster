# 影策插件化原则（唯一对齐基准）+ 落地配方

> **本文件是本仓唯一的意图基准。** 涉及模块化、部署档位、插件、功能拆分的任何工作，**先读这里**——
> 一切与本文不一致的实现（含历史实现）一律纠正回对齐。遇到本文没写明的情形：先按 P1–P6 推导，
> 推导不出来再问人，**不要自行发明第二套清单、第二套开关、第二套事实源**。

## 一、意图原件（逐字保留）

用户手绘笔记（2026-07，本人留存）：

```
影策 core
├─ plugins（一切皆插件）
│  ├─ 业务功能插件：pose（姿势库）、克隆、…
│  └─ core plugins：agents Runtimes（pi / dramagon / dsh / codex）
└─ 插件市场（admin）：树形依赖（≈ mvn pom dependencies）
   · 部署期：配置了才有，没配置不参与构建
   · 运行期：enable/disable 热操作（只作用于已构建进来的）
```

用户同期口头陈述（口语原文，逐字保留）：

1. 「可插拔非必需插件不等于删除，是让他成为懒加载。」
2. 「把我的意图原件保留，防止持续漂移后续没有参考了，我说的话比较口语化。」
3. 「一切和它不对齐的就纠正到对齐，原则就这一个。」

## 二、六条（可判定条款）

| # | 条款 | 判定口径（机器或人一眼可判） |
| --- | --- | --- |
| **P1 核心与插件** | 影策 core 只保留**任务管理（项目运行）**与**资产管理（项目 IO）**两项基础能力；其余一切（短剧、电商、团队、创建台、插件中心、访问统计、姿势库、灵感……）都是插件。插件分两类：**业务功能插件**与 **core plugins（Agent 执行体）** | `deploy/plugins/*/manifest.json` 的 `kind` 只有 `feature` 与 `core-plugin`；core 域清单不得超出任务管理与资产管理及其基础设施 |
| **P2 插件 = 懒加载，不是删除** | 插件代码**始终在仓内**。「不参与构建 / 不装配 / 不加载」= **默认不装载**；**不等于**从产品里删掉。「退役 = 物理移出编译树 / 删文件」违背本原则 | 全仓不得存在「因档位/退役而删除既有功能文件」的提交；删除既有功能必须有人明确说了「下线这个功能」并留下授权行 |
| **P3 部署期按配置参与** | 插件是否参与构建由**部署配置**决定（≈ mvn pom 的 dependencies：配置了才有；没配置就不参与构建；依赖有传递闭包）。**插件清单是唯一事实源**：清单声明「我是什么 / 我包含哪些源码 / 我依赖谁」；档位配置只声明「这次部署启用哪些插件」 | 域/插件 key 不得同时出现在三处（档位表、判据脚本、域注册表）；三处必须只从 `deploy/plugins/*/manifest.json` 派生 |
| **P4 运行期热开关** | 管理台插件市场以**依赖树**呈现，每节点可 **enable / disable 热操作**；开关只作用于**已构建进来**的节点（没构建进来的显示「本档位未装载」，不是可开） | 面板行状态与清单依赖边同源；「本档位未装载」态必须存在且不可点 |
| **P5 执行体是 core plugin** | Agent 执行体（pi / dramagon / dsh / codex …）是同一棵树上的 core plugins，意义是**让运行时核心可切换**；**默认执行体保持上游既有行为**（上游跑 pi 就仍是 pi）。新增执行体是**加法**，不是替换 | `internal/agent/runtime` 注册表的默认 key 与上游一致；`defaultRuntime` 与清单声明一致，由脚本判 |
| **P6 对齐优先于裁剪** | 任何与本文不一致的实现一律纠正回对齐，不以「已经做完了 / 有回滚路径 / 工作量大 / 上游不会立刻发现」为理由保留偏离 | 每次纠正留下可复算的判据输出 |

## 三、决策表

| 遇到 | 判定 | 依据 |
| --- | --- | --- |
| 「这个域零外部依赖，能裁掉吗？」 | 能**不装配**（路由不注册 / worker 不启动 / 前端不装载），**不能删文件** | P2 |
| 需求里写「可插拔 / 轻量化 / 非必需」 | 一律读作**默认不装载**，不是下线 | P2 + 原件第 1 条 |
| 「加一个新执行体（codex / claude-code）」 | 加 key + 清单项；**不动默认** | P5 |
| 「默认执行体要不要换成 dramagon？」 | 不换，除非有人明确要求 | P5 + P6 |
| 「档位表要不要加新 key？」 | 加插件清单 + 档位引用它；**不在别处再抄一份** | P3 |
| 「依赖边写在哪？」 | 写进插件清单的 `dependencies`；面板的依赖视图从清单读 | P3 + P4 |
| 「功能要不要下线？」 | 需要明确要求 + 删除清单 + 回滚路径 + 文档同步 | P2 + P6 |
| 「计划/评审再加一轮？」 | 先确认与本文对齐没有；对齐没对齐时，加轮次无用 | P6 + 事故复盘 |

## 四、当前偏离清单（2026-12-10）

| # | 偏离 | 证据 | 纠正方向 |
| --- | --- | --- | --- |
| D1 | **姿势库、灵感上新、pi 执行进程被移出编译树** = 功能下线（不是懒加载） | 票 `01-10` goal「物理移出编译树」；删除 33 个文件 | 回到树内 + 档位闸控制装配（P2） |
| D2 | **默认执行体从上游的 pi 变成 dramagon** | `internal/agent/runtime/runtime.go` 的 `defaultRuntime = "dramagon"`；上游 `854771076/main` 仍探测 pi 目录，`CONTRIBUTING.md:26` 仍要求在 `backend/agent-runtime/pi/` 跑 `npm ci` | 默认回 pi，dramagon/dsh 作可选项（P5） |
| D3 | **档位 = 手写 8 键表 + 三份重复事实源** | `deploy/profiles/*.json` 的 modules 表、判据脚本 `DOMAIN_RULES`/`EXCLUSIONS`、`baseline.json` 的 62 条 domains | 清单唯一事实源（P3） |
| D4 | **插件市场不是树**（开关平铺，依赖只是界面文案） | `feature-availability-panel.tsx` 的 `requires` | 树 + 热开关（P4） |
| D5 | **依赖边只存在于界面文案，清单里全空** | v3 清单 `dependencies` 均为 `[]`；面板已声明 ecommerce→workbench、teams→credits | 边进清单（P3/P4） |
| D6 | **「零残留引用」实测不成立** | 删除清单外仍有 7 处：`repository/pose_library.go`、`model/models_pose_library.go`（两者仍参与编译）、`database/migrations.go`、`cmd/migrate-sqlite-postgres/main.go`、`handler/openapi.yaml`（仍发布 `/api/pose-library/*` 端点）、`app/agent_workspace_pages.json`（仍列 `/admin/pose-library`） | 随功能恢复自然消解；否则必须清干净并改文档 |
| D7 | **文档仍在宣传已删功能** | `docs/content/docs/canvas/pose-library.mdx`；`overview/features.mdx:88-92`；`backend/http-api.mdx:242-253` 记录 6 个姿势库端点 | 随功能恢复自然消解（用户层：按文档找不到功能 = 已坏） |
| D8 | **门禁方向反了** | 判据只证「被关域专属入口残留 = 0」——**把域删掉反而让它更绿** | 增加「默认档位功能集 == 基线功能集」对账门禁 |
| D9 | **状态机从票面推导到 shipped** | `02-VERIFICATION.md:3` 为 `gaps_found`、`:34` T14 `✗ FAILED`，但 `02-SHIP.md:3` 为 `shipped`、`STATE.md:14-15` 勾选已 SHIP | 违反本仓 retro 规则 #3，需门禁化 |

## 五、「做完」的判据（可复算）

| # | 目标 | 判据 |
| --- | --- | --- |
| J1 | 原始需求被满足 | 需求原子 → REQ 编号 → 落点文件三元组齐全且含逐字用户原话来源；`scripts/verify-requirement-intake.mjs`（待建） |
| J2 | 默认档位对上游无感 | full 档位功能集合 == 基线（`854771076/main`）的 full 档位功能集合；且删除清单为空或逐条获授权；`scripts/verify-deploy-profile-feature-parity.mjs`（待建） |
| J3 | 硬编码清单已消失 | 域/插件 key 只从 `deploy/plugins/*/manifest.json` 派生（rg 判据 + 脚本双证） |
| J4 | 文档与实现一致 | 文档里出现的每个功能入口在实现里存在；已下线的功能在文档里显式标注为待恢复/已下线 |
| J5 | 默认执行体未被动 | 脚本判：默认 key == 上游默认；新增执行体只增不改 |

配套门禁（防止再漂移）：`verify-requirement-intake.mjs`（需求入口对账）、`verify-no-silent-removal.mjs`
（diff 删除必须登记）、`verify-deploy-profile-feature-parity.mjs`（默认档位功能集对账）、
已有的 `verify-judge-script-gates.mjs`（判据脚本自己的门）、`web/test/admin-surface-hierarchy.test.ts:227`
（依赖必须来自声明——需扩到 `deploy/plugins/*/manifest.json`）。
白名单与登记表属维护者控制权：门禁只指出「有删除未登记」，**不自动替人加条目**。

## 六、落地配方（本仓特有）

| 层 | 落在哪 | 现状 |
| --- | --- | --- |
| 清单（唯一事实源） | `deploy/plugins/<id>/manifest.json` | `yingce.plugin/v3`；字段 `kind` / `dependencies` / `contributes{sourcePaths, exclusions, domains}` |
| 构建期参与 | `backend/cmd/deploy-profile` 生成 `app/modules_generated.go` + `web/src/lib/deploy-modules.generated.ts`；档位配置只列「启用哪些插件」 | 生成器仍读手写 8 键表，**待改为读清单 + 依赖闭包** |
| 后端闸 | `app.ModuleEnabled(key)`：路由按域分组注册、worker 按域启动 | 姿势库 / 灵感 feed 的分组注册已就位（关档 = 路由不注册） |
| 前端闸 | 构建期常量 `__M_<KEY>`（`web/vite.config.ts` 的 define）+ `deployModuleEnabled()`（读生成物） | 域文件必须**只在闸内**被动态 import，否则关档时 chunk 仍在产物里 |
| 运行期热开关 | `feature_availability`（13 flag）+ 挂件投影 `widgets` + 五态（含「本档位未装载」） | 开关通道已有；**树**与**依赖边**还没有 |
| 域归属 | `backend/internal/agent/architecture/baseline.json` 的 `domains[]` | 插件拥有的域应从清单派生（渐进：清单没有的域暂留 baseline.json） |
| 验收 | full / personal 两实例并排 + 用户亲手点（见 `references/yingce-acceptance.md`） | 逐模块矩阵判据在 `scripts/measure-deploy-profile-sizes.mjs`（判据 = 该域专属入口残留 = 0） |

**依赖边从哪来（不要新造）**：运行期开关依赖 = 功能开放面板行的 `requires`；构建期插件依赖 = 清单的 `dependencies`。
两者**不同层**：开关依赖决定「部分开放 / 不可点」，插件依赖决定「构建期是否参与」。
把开关依赖直接当插件依赖会过窄（积分计费是核心能力，不是插件）。

**本仓特有的坑**：

- **`.gitignore` 屏蔽了两处检索面**：`.planning/` 与 `docs/content/docs/plugins/*`。`rg` 默认尊重 gitignore →
  任何「零命中」结论在这两处都不成立，必须 `--no-ignore` 复跑。
- **判据方向要反着看**：「被关域专属入口残留 = 0」证明的是「裁剪有效」，不是「功能还在」——删域会让它更绿。
- **零残留引用要靠脚本判**：上次「零残留引用」实测 7 处残留，且搬移记录自己把口径事后收窄成「handler 层零残留引用」。口径不能事后收窄。

## 七、事故复盘（2026-12-10，本次漂移）

**发生了什么**：phase 01 把「叶子域」做成了**物理移出编译树**——姿势库、灵感上新、pi 执行进程从默认构建里消失，
33 个文件被删；上游 PR 因带着功能删除被撤回。用户原话：「我们是做插件化，不是做功能移除」「默认的动作要让上游无感」。

**因果链**（最早偏差点在最前）：

1. **意图入口无落点**：插件市场 / 依赖树 / 一切皆插件从未进入 REQUIREMENTS / CONTEXT / 任何一票；
   规划期 93 个工件全部写于笔记到达之后，却零命中。
2. **删除拿到需求层授权**：「零外部引用的域整体搬走」写进了 REQ-02（用户原话只是「可插拔非必需插件」）。
3. **删除被写成票面成功条件**：票 01-10 的 goal 就是「物理移出编译树」→ 票面天然全绿。
4. **判据分层错位**：票面 verify 证明文件/单测，阶段判据要真实功能可用，两张表之间没有连线（同 `01-RETRO.md` R1）。
5. **门禁方向反了**：只证「残留 = 0」，删域让它更绿。
6. **状态机从票面推导到 shipped**：`02-VERIFICATION.md` 是 `gaps_found` + T14 `✗ FAILED`，
   `02-SHIP.md` 却 `shipped`、`STATE.md` 勾选已 SHIP（违反本仓 retro 规则 #3）。

**为什么一周没被喊停**：每个门禁都在它测量的维度上有效，只是那个维度不是用户的需求；
**没有任何人或机器对「离原始需求还有多远」负责**。速度不是原因——`12-05` 的 59 个提交在五个月尺度上只是并列第二
（历史峰值 09-22 的 63）；真正的加速器是第 3 条：把删除写成票面 goal 后，删除动作不需要任何额外权限就能变绿。

**同形状失败已发生过一次**：`01-RETRO.md`（12-05）已识别 R1/R3/R6，并规定门禁落 `.agents/skills/yingce-phase-gate/`——
**该技能至今未创建**，于是 phase 02 又走了一遍。复盘写下来 ≠ 落地；规则要有机器落点，否则不会发生。

**规则落点**：跨领域通用铁律进全局 `~/.zcode/AGENTS.md`（需求出现「插件化/一切皆插件/依赖树/mvn pom」时先确认三件事落点；
模块化改造不得下线既有功能；对外 PR 默认行为必须无感）；影策领域细则在本文件；机器可判的落成门禁（见第五节）。

**事故现场（证据链）**：phase 01/02 的 93 个规划工件已归档到 `docs/plans/archive/phase01-02/`
（含 `01-RETRO.md` 复盘、`01/02-VERIFICATION.md` 的 REQ verdict 表与「runtime 切换 blocked」附注、
`domain-registry.md` 域归属实测）。归档目录带封条：**已作废，方向以本文件为准，不要照着执行**。
宿主机路径与用户名已脱敏（`<user-home>` / `<workspace>` / `<user>`）。
