# ⛔ 归档：phase 01 / phase 02 规划记录（2026-12-02 ~ 12-08）

> **本目录是历史证据，不是现行规格。**
>
> **方向已被取代**：本目录记录的规划框架（核心收敛 + 可插拔面 + 「零外部引用的域整体搬走」+「DSH 作初始核心运行时」）
> 与产品真实意图不一致，据此施工会做出与需求相反的东西。
> **现行唯一基准**：[影策插件化原则](../../../.agents/skills/yingce-dev-env/references/plugin-architecture.md)
> （一切皆插件 + 依赖树插件市场 + 部署期按配置参与 + 运行期热开关 + 默认动作对上游无感）。
>
> **要做事，先读那份基准，再读本目录的复盘（`01-RETRO.md`）看踩过哪些坑。**

## 为什么归档而不是删

2026-12-10 复盘结论：这一周的产出（185 个提交、CI 与发布全绿）在**它自己测量的维度上都是绿的**，但离原始需求很远。
原因不是效率，是**判据分层错位**——票面判据证明「文件/单测」，没有任何人或机器对「离原始需求还有多远」负责。

本目录是这个事故的**唯一现场**，里面留了三样别处没有的东西：

| 文件 | 是什么 | 为什么不能丢 |
| --- | --- | --- |
| `01-RETRO.md` | 同形状失败的第一次复盘（R1 判据分层错位 / R3 门禁崩了没人当 blocker / R6 我的表述错误） | 它的规则 1–3 指定的门禁 `.agents/skills/yingce-phase-gate/` **至今未创建**，于是 phase 02 又走了一遍——这个「复盘没落地」的教训只有留档才看得见 |
| `01-VERIFICATION.md` / `02-VERIFICATION.md` | REQ verdict 表与阶段判据 | T29/T30 的附注「**runtime 切换子项 blocked（注册表仅 dramagon 一个 key）**」是「默认执行体被换掉」这件事的物证；也记录了 `02-VERIFICATION` 为 `gaps_found` 而 `02-SHIP` 却是 `shipped` 的状态机矛盾 |
| `domain-registry.md` / `codebase-map.md` / `cluster-inventory.md` | 域归属与代码分布的实测 | 后来变成了插件清单里 `contributes.domains` 的证据来源 |

## 里面哪些是**已知错误**，读的时候要当心

| 位置 | 错误 | 正确说法（以基准为准） |
| --- | --- | --- |
| `REQUIREMENTS.md` REQ-02 | 「零外部引用的域**整体搬走**」 | **默认不装载（懒加载）**；「搬走」= 把功能下线，违背原则 P2 |
| `01-CONTEXT.md` REQ-06 / REQ-09 | 「DSH 作**初始核心**」 | 执行体是 core plugin，**默认仍是上游的 pi**；新增执行体是加法不是替换（原则 P5） |
| `01-10-PLAN.md` 的 goal | 「物理移出编译树 + 零残留引用」 | 既有功能不因档位/退役被删除；「零残留引用」那次实测有 **7 处残留**（含两处仍参与编译），且搬移记录事后把口径收窄成「handler 层零残留引用」 |
| `01-RETRO.md` 规则 1–3 | 落点 `.agents/skills/yingce-phase-gate/` | 该技能**从未创建**；对应的机器门禁已并入基准第五节的待建清单 |

## 目录内容索引

- `REQUIREMENTS.md` — phase 01/02 的需求集（REQ-01~19，含已被取代的措辞）
- `01-CONTEXT.md` / `02-CONTEXT.md` — 决策记录（D-01~D-30 等，含实测证据引用）
- `01-01~01-22-PLAN/SUMMARY.md`、`02-01~02-16-PLAN/SUMMARY.md` — 39 张票的施工与小结
- `01-VERIFICATION.md` / `02-VERIFICATION.md` — 阶段判据与 REQ verdict 表
- `01-RETRO.md` — 复盘（本次事故的先例）
- `01-SHIP.md` / `02-SHIP.md` / `STATE.md` — 状态机记录（注意与 VERIFICATION 的矛盾）
- `01-RESEARCH.md` / `02-RESEARCH.md` / `cluster-inventory.md` / `codebase-map.md` / `domain-registry.md` — 前置调研与实测
- `01-TICKETS.md` / `02-TICKETS.md` / `01-REVIEW-CONVERGENCE.md` / `02-REVIEW-CONVERGENCE.md` / `01-PUSH-GATE-NOTES.md` — 票据与评审过程记录
