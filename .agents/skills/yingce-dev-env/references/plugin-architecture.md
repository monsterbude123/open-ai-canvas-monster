# 影策的插件化落点（操作配方 + 事故复盘）

> **基准在 [影策插件化原则](../../../docs/content/docs/overview/plugin-architecture.mdx)** —— 六条条款、偏离清单、
> 「做完」判据、配套门禁全在那里。本文**不复述条款**，只记「在本仓怎么落地」与「上一次为什么偏了」。

## 落地配方（本仓特有）

| 层 | 落在哪 | 本仓现状 |
| --- | --- | --- |
| 清单（唯一事实源） | `deploy/plugins/<id>/manifest.json` | `yingce.plugin/v3`；字段 `kind`(feature/core-plugin) / `dependencies` / `contributes{sourcePaths, exclusions, domains}` |
| 构建期参与 | `backend/cmd/deploy-profile` 生成 `app/modules_generated.go` + `web/src/lib/deploy-modules.generated.ts`；档位配置只列「启用哪些插件」 | 生成器目前仍读手写 8 键表，**待改为读清单 + 依赖闭包** |
| 后端闸 | `app.ModuleEnabled(key)`：路由按域分组注册、worker 按域启动 | 姿势库 / 灵感 feed 的分组注册已就位（关档 = 路由不注册） |
| 前端闸 | 构建期常量 `__M_<KEY>`（`web/vite.config.ts` 的 define）+ `deployModuleEnabled()`（读生成物） | 域文件必须**只在闸内**被动态 import，否则关档时 chunk 仍在产物里 |
| 运行期热开关 | `feature_availability`（13 flag）+ 挂件投影 `widgets` + 五态（含「本档位未装载」） | 开关通道已有；**树**与**依赖边**还没有 |
| 域归属 | `backend/internal/agent/architecture/baseline.json` 的 `domains[]` | 插件拥有的域应从清单派生（渐进：清单没有的域暂留 baseline.json） |
| 验收 | full / personal 两实例并排 + 用户亲手点（见 `references/yingce-acceptance.md`） | 逐模块矩阵判据在 `scripts/measure-deploy-profile-sizes.mjs`（判据 = 该域专属入口残留 = 0） |

### 依赖边从哪来（不要新造）

- **运行期开关依赖**：功能开放面板的行 `requires`（如 电商 Agent→图片生成、商品视频→视频生成、团队空间→积分计费）。
- **构建期插件依赖**：插件清单的 `dependencies`（现在全空——只有 `ecommerce → workbench` 是有事实依据的）。
- 两者**不同层**：开关依赖决定「部分开放 / 不可点」，插件依赖决定「构建期是否参与」。把开关依赖直接当插件依赖会过窄（积分计费是核心能力，不是插件）。

### 本仓特有的坑

- **`.gitignore` 屏蔽了两处检索面**：`.planning/`（第 127 行）与 `docs/content/docs/plugins/*`（第 16 行）。
  `rg` 默认尊重 gitignore → **任何「零命中」的结论在这两处都不成立**，必须加 `--no-ignore` 复跑。
- **判据方向要反着看**：「被关域专属入口残留 = 0」这条判据，**把域删掉反而让它更绿**。它证明的是「裁剪有效」，不是「功能还在」——
  默认档位的功能集合必须另有一条对账（见基准的 J2）。
- **零残留引用要靠脚本判**：本仓上一次「零残留引用」实测有 7 处残留（repository / model / migrations / openapi / 工作区页面表），
  且搬移记录自己把口径事后收窄成「handler 层零残留引用」。口径不能事后收窄。

## 事故复盘（2026-12-10，本次漂移）

**发生了什么**：phase 01 把「叶子域」做成了**物理移出编译树**——姿势库、灵感上新、pi 执行进程从默认构建里消失，
33 个文件被删；上游 PR 因带着功能删除被撤回。用户的原话：「我们是做插件化，不是做功能移除」「默认的动作要让上游无感」。

**因果链**（最早偏差点在最前）：

1. **意图入口无落点**：插件市场 / 依赖树 / 一切皆插件这套诉求从未进入 REQUIREMENTS / CONTEXT / 任何一票；
   规划期 93 个工件全部写于笔记到达之后，却零命中。
2. **删除拿到需求层授权**：「零外部引用的域整体搬走」写进了 REQ-02（用户原话只是「可插拔非必需插件」）。
3. **删除被写成票面成功条件**：票 01-10 的 goal 就是「物理移出编译树」→ 票面天然全绿。
4. **判据分层错位**：票面 verify 证明文件/单测，阶段判据要真实功能可用，两张表之间没有连线（与 `01-RETRO.md` R1 同形）。
5. **门禁方向反了**：只证「残留 = 0」，删域让它更绿。
6. **状态机从票面推导到 shipped**：`02-VERIFICATION.md` 是 `gaps_found` + T14 `✗ FAILED`，
   `02-SHIP.md` 却 `shipped`、`STATE.md` 勾选已 SHIP（违反本仓 retro 规则 #3）。

**为什么一周没被喊停**：每个门禁都在它测量的维度上有效，只是那个维度不是用户的需求；
**没有任何人或机器对「离原始需求还有多远」负责**。速度不是原因——`12-05` 的 59 个提交在五个月尺度上只是并列第二
（历史峰值 09-22 的 63）；真正的加速器是第 3 条（把删除写成票面 goal，删除动作不需任何额外权限就能变绿）。

**同形状失败已发生过一次**：`01-RETRO.md`（12-05）已识别 R1/R3/R6，并规定门禁落 `.agents/skills/yingce-phase-gate/`——
**该技能至今未创建**，于是 phase 02 又走了一遍。复盘写下来 ≠ 落地；规则要有机器落点，否则不会发生。

**规则落点**：跨领域通用铁律进全局 `~/.zcode/AGENTS.md`（需求出现「插件化/一切皆插件/依赖树/mvn pom」时先确认三件事落点；
模块化改造不得下线既有功能；对外 PR 默认行为必须无感）；影策领域细则在本文与基准文件；机器可判的落成门禁
（需求入口对账 / 不得静默删除 / 默认档位功能集对账 / 判据脚本门禁体检）。
