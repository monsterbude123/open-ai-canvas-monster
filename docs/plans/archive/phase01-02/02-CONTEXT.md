**Gathered:** 2026-12-06
**Status:** Confirmed（2026-12-06 用户「继续」确认按推荐顺序推进；候选 REQ 已写入 REQUIREMENTS.md 为 REQ-14~18）

> 来源：phase 01 独立验收第二轮（01-VERIFICATION「重验记录 2026-12-05 第二轮」：REQ 11✓ / 2⚠，gap G-01-12/13，人工项 H3/H4/H5/H7/H9/H10/H11 开放）+ 2026-12-05/06 讨论结论（运行时机制核实、图片模型配置、执行 Agent 语义错位）+ 各 SUMMARY 的 Known Stubs / Deferred。**Phase 01 尚未 SHIP**（PR 待用户确认推送），本 CONTEXT 是 phase 2 的预盘点，不阻塞 01 收口。
> 2026-12-06 追加：同日对「管理台取消积分 / 模块装载取消 / 编译期勾选减体」三项做独立核实（B 组 B5~B8、F21~F24、D-26~D-28），核实结论并入本 phase 范围；sequencing 节按「阶段顺序先于拆票」补齐。

<domain>
本 phase（02）的领域边界：**Agent 运行时生产化第二期 + phase 01 遗留缺口清偿**。

做（候选，待确认门裁剪）：
- 第二执行体接入：adapter 形态进入生产路径（DSH 真可选 / codex 等 ACP CLI），运行时切换判据从 blocked 转 VERIFIED
- Deploy 档位真正生效：构建期可勾选（档位接入构建流水线）、档位与运行期开关同一份标记驱动前端显隐（消除侧栏死链与管理台「已开放」误报）、被关模块不因核心静态依赖回流进产物；57 条「核心源码 → 被关域模块」静态依赖逐条处置（归属重划 / 接口化 / 承认不可关），解锁 REQ-02/REQ-11 前端半边
- 团队模式生产化：画布呈现 UI、多 worker 并行派发、进程重启后续跑、成员画布读写
- console 层生产消费：facade 接线或明确降级；routing / budget 二职责获得调用者
- 计费运维面：音频时长测量口径修正、uncertain 订单人工核对入口、系统渠道 API Key 签发管理路由、异步等待上限参数化
- 遗留人工/环境项收口：H4（POSIX + -race）、H5（容器 driver 接线后真实生命周期）、H7（日志泄漏穷举）、H9/H10/H11（UI 视觉验收）

不做（deferred，见 <deferred>）：
- 前端路由裁剪与画布重构、CLI 间直接通信协议、影策自研 Agent 具体形态、SSE Journal 完整语义、Agent 脱离画布的纯对话形态（除非用户拍板）
</domain>

<inventory>
全量盘点（三处来源，2026-12-06 核对）。每条标注：出处 / 性质 / phase 2 归入组。

**A. 第二执行体与运行时切换（讨论结论 + 验收附注）**
- A1 `runtime.mjs` 分发优先级「桥 > adapter」：生产路径 adapter 字段是死标签——UI「执行 Agent: dsh」不会真拉起 DSH CLI，选自动/选 dsh 执行的都是 dramagon 桥环（runtime.mjs handleLine + 01-11 设计注释「桥在时直连会绕过计费切面与工具治理」）
- A2 UI 语义诚实化：选项应如实标注（如「影策（内置）」），或 adapter 生产化后让 dsh 成为真选项
- A3 DSH 真实执行拓扑已通（01-18/01-21：DSH CLI 主循环 + 模型走渠道代理 + 工具走 MCP 声明路径，三道安全闸未放宽），缺的是「生产路径允许 adapter 形态」的装配设计
- A4 S13 子判据「同一任务可切换 runtime」blocked：runtimeRegistry 仅 dramagon 一个 key（runtime.go:99）；需第二个可解析 runtime
- A5 runtime 卡片列表 UI（用户记忆形态）：不存在；先有第二个执行体，再谈列表形态
- A6 Codex / claude-code / Python 执行体：均未实现；codex/claude-code 走 ACP 是 01 deferred 明文放二期

**B. 域依赖与档位（验收 gap + 2026-12-06 独立核实）**
- B1 G-01-12（BLOCKER）：57 条核心源码静态 import 被关域模块（drama 24 / teams 14 / ark 10 / traffic 7 / ecommerce 1 + 口径修正 +1；gate 站点内静态 import 4 条已如实计入）→ REQ-02「接口化再降级」与 REQ-11「不被加载」前端半边未闭合
- B2 G-01-4 遗留：5 个零引用 flag 的前端消费点补齐（drama/ecommerce/workbench 已 gate，teams/traffic/ark/poselib/inspiration 五域入口由运行期开关控制；构建期 gate 尚未接线）——与 B1 同根，合并处置
- B3 `import type` 边是否计入 CORE_DEPS：已裁决保持计入（保守多报）；若 B1 清偿后要收口径再议
- B4 灵感大厅（`src/pages/inspirations/`）域归属未登记（01-16 开放项）：读静态目录，不属于已删除的 inspiration_feed；待归属裁决
- B5 **档位未接入构建流水线**（2026-12-06 实测）：`cmd/deploy-profile` 全仓只被两个判据脚本调用，`Dockerfile` 的 web-build 阶段与 `web/package.json` 的 `build` 脚本都不消费档位；两个生成物 `backend/internal/app/modules_generated.go` / `web/src/lib/deploy-modules.generated.ts` 是**入库文件**（当前提交的是 full）。出 personal 包必须手工「改 JSON → 跑生成器 → 构建」三步，没有「勾选即出包」的一键入口 → 直接违反 REQ-11 的「构建期可勾选」语义
- B6 **档位与运行期开关不是同一份标记**（2026-12-06 实测）：`web/src/components/layout/workspace-sidebar-nav.tsx` 里 `__M_` 出现 **0 次**——侧栏条目只按运行期 `feature_availability` 判定。personal 档位下若运行期 flag 仍为默认 true，侧栏仍显示「短剧制作」入口，点进去路由未注册 → 死链；管理台功能开放卡片也会把一个**根本没编译进来**的域显示成「已开放」。这正是 REQ-11 明文禁止的「第二套开关来源」（D-10 同构原则未落到前端侧栏）
- B7 **判据脚本在 Windows 不可执行**（2026-12-06 实测）：`scripts/verify-deploy-profile-chunks.mjs` 用 `execFileSync("bun", …)`；本机 PATH 上的 bun 是 npm shim（`AppData\Roaming\npm\bun` + `.cmd`，无 `bun.exe`），Node 在 Windows 上不经 shell 无法 spawn 无扩展名 shim → 报 `DEPLOY_CHUNKS_FAIL bun run build 失败`（退出码 `null`，被信号杀掉而非构建红）。用真 `bun.exe` 重跑才拿到真判定 → 该判据在本机从未通过过
- B8 **减体幅度实测只有 1.0%**（2026-12-06 实测构建对比）：full = 1724 文件 / 184,660,883 B（176.1 MiB）；personal = 1642 文件 / 182,807,522 B（174.3 MiB）→ 关掉全部 8 个模块只省 **1.77 MiB / 1.0%**。原因是 57 条核心静态依赖把被关域代码又拖回产物（B1）。B1 不清偿，「桌面端少打包东西」的期望在体积上不成立
- B9 **减体的真实杠杆不在业务域，在重 vendor 能力包**（2026-12-06 实测 F25/F26/F27）：八域专属入口合计上限 **0.93 MiB（0.53%）**；产物 176.1 MiB 里 **node_modules 占 44.23 MiB、源码入口条目只占 4.95 MiB**。真正的大头是 `@ffmpeg/core` 30.8 MiB（画布视频合并/切片 = core）、`shiki` 系 7.4 MiB（AI 消息代码块 = core）、`@lobehub/icons` 2.1 MiB、`@excalidraw/excalidraw` 1.2 MiB、`mermaid` 1.1 MiB、`three` 0.6 MiB、`pixi.js`+`live2d` 0.35 MiB。**若要兑现「桌面端勾掉后应用体明显变小」，Deploy 档位需要第二层「重能力包」维度**（ffmpeg / 代码高亮 / 白板 / 流程图 / 3D / Live2D），而它们大半挂在当前判为不可裁的 core 能力上——这是独立于 S0~S2 的更大范围，**编号待定，暂不进 REQUIREMENTS.md**（进 REQUIREMENTS.md 就会被覆盖门要求本 phase 认领，本 phase 不做）

**C. 团队模式生产化（01-13 deferred + 上下文 deferred）**
- C1 团队模式画布呈现 UI
- C2 多 worker 并行派发
- C3 进程重启后的团队 run 续跑（当前已启动过的团队 run 直接写失败终态，不重跑以免重复计费）
- C4 成员读写画布（当前成员 run 是平台级、无画布上下文——绕开 run 互斥的实现选择）
- C5 团队 Agent 数量上限与角色配置（第一版只验证两 Agent；当前硬编码上限 8）
- C6 收尾闸兜底已覆盖两处主路径；其它收尾路径（scheduler completed 分支、ask_user、收尾压缩、settleCloudAgentPiFinalAnswer）的 verdict 未接（01-14 如实上报）→ 与 D2 合并考虑

**D. console / policy 补全（验收 gap G-01-13 + 01-14 上报）**
- D1 console 包零生产 importer；routing.go / budget.go 零调用者；Supervisor 生产 spawn 路径未接（H5 关联）
- D2 policy verdict 仅接两处收尾（完成 + 失败），其余收尾路径未接（同 C6）
- D3 console.Workspace 只解析校验不建目录（按 workspace 隔离进程工作目录是既有 deferred）

**E. 计费运维面（pending-test 三条 + 施工发现）**
- E1 ~~失败运行留下的 uncertain 计费订单（MarkBillingUncertain 按设计保留）无人工核对入口——产品形态待定（管理台列表 / 定期对账 / 自动过期）~~ **2026-12-06 复核推翻：核对入口已存在**——`handler/finance.go:613` 的 `AdminBillingOrderPage` 默认 `status=review`，`repository/finance_billing.go:170-175` 的 review 过滤**包含** `BillingStatusUncertain`，前端 `pages/admin/components/credit-operations-panel.tsx` + `services/api/wallet.ts` 已接管理台「积分运营」入口（`admin-shell.tsx:116`），另有 `app/billing_auto_refund.go` 自动退回 worker。本 phase **不新建入口**（新建会造成第二套事实源），只核实覆盖面并把边界写进 pending-test
- E2 DSH 驱动的系统渠道订单多数落 uncertain（「系统渠道响应读取失败」），curl 直连正常 settled——待定性：流式读取问题 or 真实不确定
- E3 系统渠道 API Key 通道无 HTTP 管理路由：01-06 交付鉴权通道但没有签发入口，管理员无法从界面签发（01-18 只能直接写验证库）
- E4 音频时长测量口径：measureAudioFile 取 ffmpeg -progress 最后 out_time_us 少报（2100ms→2048ms），3 个既存测试失败——**待用户决策**修不修（修=改计费时长口径）。注意文件头注释（`audio_billing_measure.go:102-103`）称按解码采样数，与实现（`:126-131` 取 `out_time_us`）不符，对照时以此为据
- E5 异步任务同步上限 5 分钟（task_worker.go:16 newAPIChannel2TaskSyncMaxAge）对 ComfyUI 这类有排队的上游偏紧——已裁决暂不动；若慢队列成常态再参数化
- E6 系统渠道 API Key 通道的租户/限流语义（01-06 交付面的深化，与 E3 同票）

**F. 环境与人工项（验收人工区）**
- F1 H4：POSIX 进程治理 + `-race`（devcontainer gcc 可跑，未记录）
- F2 H5：容器 driver 真实 docker 生命周期（driver 零接线 → 先 D1 后 F2）
- F3 H7 残项：API Key 代理调用的日志泄漏穷举（人工）
- F4 H9/H10/H11：画布面板视觉 / 四挂件显隐 / 错误文案三类 UI 验收（手工）
- F5 REQ-01：DSH/orca 本地知识库工件在仓库外（UNCERTAIN，不阻塞）

**G. 施工 Known Stubs（SUMMARY 披露，非缺陷，列作 phase 2 候选打磨）**
- G1 thinkingLevel 固定 "off"（运行时无 SDK 档位可读；Go 侧收到 off 会关思考——策略层想要思考时拿不到）
- G2 steeringMessages 只在有 toolCalls 的步后回灌；最终回答步不追加模型步（该轮插话留到下一轮）
- G3 压缩摘要请求带审批占位工具结果（摘要可能记「调用仍在等审批」；与 pi 会话形状一致，会话请求不受影响）
- G4 DSH 声明/等待逻辑无独立 Go 单测（现由 E2E + Node 用例覆盖）
- G5 团队判据锚点靠长文本模型步保活，上游变快可能判据变脆
- G6 桥路径 Go 模型步与运行时 message_end 曾各产出一条 assistant_message——01-11 已修（桥模式运行时不再发文本事件），此处仅留痕

**H. phase 01 收口待办（不属于 phase 2，未清前 01 不能 SHIP）**
- H1 PR 分支推送（28+ commit，待用户确认；推送前 verify-before-push，3 个音频既存失败见 E4）
- H2 H3 已闭合（PERSONAL_HOOKS_OK 三正控实测）；H4/H7/H9/H10/H11 见 F
</inventory>

<decisions>
全部来源为 2026-12-05/06 讨论与验收裁决，均已 reversible：

- [D-19] reversible — 渠道单点配置机制保持——渠道在影策配置一次，运行时经桥回调引用受管模型（runtime 不持有密钥/清单）；DSH profile 只声明拓扑、SKU/渠道/密钥全部 run 时 env 注入（cordis.patch.yml 安全边界）。本轮核实为既定机制，非新设计（来源：2026-12-06 Q1 核实 + 01-18 实现）
- [D-20] reversible — 执行 Agent 标签诚实化：生产唯一执行体是 dramagon 桥环，UI 选项如实标注（「影策（内置）」或等效）；「dsh 成为真选项」走 adapter 生产化，不做死标签（来源：2026-12-06 Q2 核实 A1/A2）
- [D-21] reversible — Agent 保持画布绑定：CanvasID 必填 + 工具治理面不放宽；「create 页纯对话跑 Agent」为待定产品决策，不进本 phase 默认范围（来源：2026-12-06 Q3 核实）
- [D-23] reversible — CORE_DEPS 处置顺序：逐条判「归属重划 → 接口化 → 承认不可关」，归属重划优先；**三档都必须让该域组的 CORE_DEPS 归零**——「承认不可关」= 该域整体常驻（归属重划到核心，域专属入口在 personal 档位下同样不装载），不允许「半关」；判据按域组分批达成（仪器 `--scope <域列表>` 分组判读），三组合流后全量 CORE_DEPS = 0（来源：2026-12-05/06 裁决 B3 + 2026-12-06 票面口径澄清）
- [D-24] reversible — 异步 5 分钟同步上限暂不参数化；E4 音频测量口径**待用户决策**后立票（来源：2026-12-06 图片配置过程 E4/E5）
- [D-25] reversible — phase 01 SHIP 前置不变：推送需用户确认；音频 3 测试失败需用户决策（修/不修）——两项都是拍板权第②类（来源：01-VERIFICATION SHIP 清单）
- [D-26] reversible — **档位消费方式**：档位由构建参数选择（环境变量或构建参数），构建前**自动重跑生成器**；两个生成物**继续入库**（diff 里能看到档位变化，Go 编译不依赖构建顺序），另加一道机器门禁「生成物与 `deploy/profiles/*.json` 当前值一致」（不致漂移）。默认提交仍是 full（安全默认）。理由：生成物若不入库，开发机裸 `go build ./backend` 会缺 `EnabledModules` 符号，脆性更大；入库 + 一致性门禁兼顾可见性与可构建性
- [D-27] reversible — **单一标记源的落地形态**：档位回答「有没有」，运行期 flag 回答「给不给用」，两个闸**串联**而非二选一。前端侧栏条目条件 = 编译期域存在 **且** 运行期 flag 开启；被关域在侧栏不出现（无死链）。管理台功能开放卡片对「本档位未装载」的域显示为不可用并注明「本档位未装载」，不显示「已开放」。生成器额外产出「本档位存在的域」清单（编译期常量），供前端与后端共用——不新增第二套开关来源
- [D-28] reversible — **减体判据口径**：B1 清偿的可检验目标定在「personal 档位下 CORE_DEPS = 0 且真 FAIL = 0，且被关域源码路径在产物清单中完全不出现」（当前是「入口缺席 25 个」而非「域内源码全缺席」）。**判定分两段**：每个域组先由 `--scope` 分组判读达到 CORE_DEPS = 0，三组合流后再由全量判据确认 CORE_DEPS = 0 且真 FAIL = 0；「域源码全缺席」由新增的「域源码可达数 = 0」计数确认（不是「域入口缺席」）。体积差值作为观察项记录进 SUMMARY，**不作为门禁阈值**——阈值需有产品依据（桌面端体积红线），当前无依据，编一个数字就是自造判据
- [D-29] reversible — **前端 i18n 区域文案目录归属核心 i18n 设施**（2026-12-07）：仪器按「目录 token 前缀」把 `src/i18n/messages/areas/drama/` 与 `.../ecommerce/` 归到 drama / ecommerce 域，于是 `src/i18n/areas.ts` 持有 2 条 CORE_DEPS（drama 1 + ecommerce 1），而这两条边**不在任何票的 files_modified 里**（02-03 的 9 个文件与 02-04 的 13 个文件都不含它）→ 按原计划 drama 组永远到不了 CORE_DEPS=0。**裁决**：这两处文案目录登记为**核心 i18n 设施**（与同目录下 create/library/account/canvasPage/canvasA~C 七个区域一致），仪器以显式 EXCLUSIONS 排除并在输出里公开列出（不是静默改口径）。**理由**：(a) 域名表（`.planning/domain-registry.md`）从未登记前端 i18n 区域目录，按目录 token 归域是脚本启发式，属误判；(b) i18n 初始化是**同步**的（`i18n/index.ts` 的 `initAsync: false`，资源内联），要让文案随域开关必须把 i18n 改异步——启动时序与全仓 i18n 调用面的代价远大于收益；(c) 域**能力**本身（短剧页面/API/库、电商资产）在 personal 档位下完全不装载，随核心常驻的只是 7 个文案文件（约 1.2KB 源码/域）。**代价要如实记**：personal 产物里仍含这两处文案字典 —— 这是本 phase 唯一一处「判据口径侧的改动」，复核时必须逐条看 EXCLUSIONS 段而不是只看 CORE_DEPS 数
- [D-30] reversible — **adapter 形态的契约事件经宿主事件入口投递到 Go 侧**（2026-12-07，02-05 实跑暴露的阻塞点的裁决）：adapter 形态的契约事件此前只写 stdout，而 Go 侧 `ReadOutput` 只认 `settled`/`runtime_error`/`bridge_error` 三种**控制语义**，助手消息只认宿主事件入口（桥回调面那条 HTTP 通路，handler 齐备）—— 于是 DSH 形态跑完一轮时时间线里没有助手回复，收尾判定按「没有助手回复」拒绝。**裁决**：事件经宿主事件入口投递（**不扩 stdout 语义**），理由三条：(a) 层次 —— `ReadOutput` 在 runtime 层、事件 handler 在 app 层，扩 stdout 语义等于让 runtime 层反向依赖 app 层；(b) 治理 —— 工具闸与审批闸都在入口那条路上，工具调用必须过 Go 侧工具闸是 D-19 的治理等价要求，走 stdout 就没闸；(c) 单一来源 —— 桥环事件本来就走入口，adapter 形态复用同一条路不会双投。**messageId 身份方案**：由 adapter 自己生成（形如 `dsh-<runId>-<序号>`）随事件带上，Go 侧不生成不猜测不合并，同一轮的多条 assistant 消息归到同一个 messageId，形状与桥环一致。**投影差异在 Node 侧消化**，Go 侧 handler 默认不改。判据脚本一行不改


<specifics>
候选 REQ（**待确认门裁剪与编号**；确认后写入 REQUIREMENTS.md 为 REQ-14 起）：

| 候选 | 内容 | 归入组 | 对应 phase 01 遗留 |
| --- | --- | --- | --- |
| REQ-14 | 第二执行体 adapter 生产化 + 运行时切换真判据 + 执行 Agent 标签诚实化 | A | S13 子判据 blocked / A1-A6 |
| REQ-15 | 域依赖收口：57 条 CORE_DEPS 逐条处置 + 五 flag 前端消费点 | B | G-01-12 / G-01-4 |
| REQ-16 | 团队模式生产化（UI / 多 worker / 重启续跑 / 成员画布 / 配额角色） | C | C1-C5 |
| REQ-17 | console 生产消费 + policy verdict 全收尾路径 + workspace 目录隔离 | D | G-01-13 / D1-D3 |
| REQ-18 | 计费运维面：音频口径、uncertain 核对入口、API Key 签发路由、（可选）超时参数化 | E | E1-E6 |
| （非 REQ） | 环境与人工项作为各票 verify 组成部分收口 | F | H4/H5/H7/H9/H10/H11 |

事实基线（本轮核实，F14 起接 phase 01 的 F1–F13）：

- **F14** runtime.mjs 分发优先级：桥齐备（bridgeURL+bridgeToken+model.id）→ runBridgeLoop（影策自研环）> llm 直连 > adapter；生产路径 adapter 字段不可达（runtime.mjs handleLine + 01-11 注释）
- **F15** newapi 上游现实：图片端到端可用（krea2-mini-v1，含 UI 全链路出图）；视频模型有名无实（No available channel）；音频全 503
- **F16** 影策工具面 = MCP 29 工具；执行闸三道（白名单 / 已声明调用 / 审批拦截）经 01-21 声明路径喂输入，生产可用
- **F17** 图片能力配置的关键字段：`size.defaultTier`（多档位预设 / 分辨率禁用时必须显式默认档，image_parameters.go:260）；缺它 =「比例与分辨率缺少明确的像素尺寸映射」
- **F18** 异步任务同步上限：task_worker.go:16 = 5 分钟（E5）
- **F19** Krea2/ComfyUI 上游出图耗时波动大（35s ~ 9min+），队列驱动
- **F20** 本机既存测试噪音清单见会话规则（4 CSS 断言 / gofmt CRLF 误报 / bun 段错误 / cgo 限制）——phase 2 验证口径沿用
- **F21** 档位生成器契约（2026-12-06 实测）：`deploy/profiles/<name>.json` 必须**恰好登记 8 个 module key**（多写/漏写在生成期报错，防止「未知 key 返回 false」静默关域）；产出两处——`backend/internal/app/modules_generated.go`（`EnabledModules` map + `ModuleEnabled(key)`，未知 key 返回 false）与 `web/src/lib/deploy-modules.generated.ts`（`DEPLOY_PROFILE` + `DEPLOY_MODULES`）；同档位重跑内容字节一致
- **F22** 档位消费点实测清单（2026-12-06）：后端 = `handler/api.go` 6 组路由分组 + `app/service.go` 5 域 hooks + 4 处 Worker 启动 + `cmd/server/main.go` 4 处播种；前端 = `router.tsx` 5 个路由工厂 + `lib/workspace-route-modules.ts` + `pages/admin/components/admin-shell.tsx` + `pages/canvas/use-canvas-previs.ts`
- **F23** 前端消费点缺口（2026-12-06）：`components/layout/workspace-sidebar-nav.tsx` 与 `pages/admin/components/feature-availability-panel.tsx` **均不读编译期常量**（侧栏 `__M_` 出现 0 次）→ B6 的直接来源
- **F24** 判据仪器口径（2026-12-06 实测）：`scripts/verify-deploy-profile-chunks.mjs` 按 `web/dist/.vite/manifest.json` 的 `src`（**源码路径身份**）判定被关域入口是否进产物，不按 chunk 文件名前缀（同名核心 chunk 曾误判：`workbench-*` 实为技能库 core、`teams-*` 实为 API 客户端）；输出三态计数：域专属缺席数 / 真 FAIL 数 / CORE_DEPS 数；环境门 `DEPLOY_E2E=1`，bun 可执行文件可由 `DEPLOY_E2E_BUN` 指定。**判定行在倒数第 3 行**（其后是 finally 块打印的两行「已还原生成产物：…」），取判定行必须按 `^DEPLOY_CHUNKS_` 前缀过滤而不是取末行
- **F25** 产物体积构成（2026-12-06 实测 `dist/.vite/manifest.json` 逐条统计）：总 176.1 MiB = **node_modules 44.23 MiB + 源码入口条目仅 4.95 MiB（112 条）+ 其余为共享 chunk**。node_modules 前几名：`@ffmpeg/core` **30.8 MiB**、`@shikijs/langs` 5.4 MiB + `@shikijs/themes` 1.3 MiB + `shiki` 0.7 MiB、`@lobehub/icons` 2.1 MiB、`@excalidraw/excalidraw` 1.2 MiB、`mermaid` 1.1 MiB、`three` 0.6 MiB、`pixi.js` + `pixi-live2d-display` 0.35 MiB
- **F26** 重 vendor 的消费点（2026-12-06 grep 实测）：`@ffmpeg/core` 四处 —— `lib/canvas/canvas-video-merge.ts`、`lib/canvas/canvas-video-segment.ts`（**画布 core 能力**）、`lib/canvas/canvas-video-merge-args.ts`、`services/drama-cut-render.ts`（drama 域）；`shiki` 一处 —— `components/ai/ai-message-code-block.tsx`（AI 消息代码块）；`pixi.js` / `pixi-live2d` —— `components/canvas/live2d-avatar.tsx` + `services/live2d-loader.ts`；`three` —— `components/canvas/canvas-node-emotion-panel.tsx`、`components/canvas/nodes/panorama-node.tsx`、`components/canvas/previs/*`（9 处，短剧预演）
- **F27** 八域的减体上限（2026-12-06 实测）：按判据同款域规则统计 full 产物清单里各域**专属入口**的体积合计 = **956.3 kB（0.93 MiB，占 176.1 MiB 的 0.53%）**；单域最大 drama 424.1 kB、ecommerce 361.4 kB、traffic 83.2 kB、ark 48.5 kB、workbench 20.7 kB、teams 18.5 kB。**结论：把八个业务域全关掉，产物最多省 0.93 MiB——「桌面端少打包东西」的体感受不到。真正的杠杆在 F25/F26 的重 vendor（ffmpeg 30.8 MiB / shiki 7.4 MiB / icons 2.1 MiB / excalidraw 1.2 MiB / mermaid 1.1 MiB / three 0.6 MiB / live2d 0.35 MiB）**，而它们大半挂在 core 能力上（画布视频合并与切片、AI 消息代码块渲染），当前 registry 判为不可裁

</specifics>

<mining>
### REQ-02 核心收敛为任务管理 + 资产管理（本 phase 续做前端半边）
- **真实需求**: 核心源码静态 import 被关域模块，核心边界只写在文档里没落到依赖图上——关掉一个域之后核心仍然背着它的代码，产物照样带
- **谁消费**: 部署者（选 personal 档位要拿到真减体的包）；开发者（知道哪些核心依赖该先归属重划或接口化）
- **什么时候会废**: 影策不再按部署裁剪前端（单一部署形态）时
- **做完长什么样**: personal 档位的产物清单里被关域源码零出现，判据输出 CORE_DEPS=0 且真 FAIL=0，核心任务与素材路径的测试全绿
- **来源**: 既有决策:D-23

### REQ-11 Deploy 选项作为统一模块开关（本 phase 补前端半边与构建接线）
- **真实需求**: 档位机制已经存在但没接到构建上，用户勾不了；前端又按第二套运行期开关显示，被关域照样出现在侧栏并点出死链
- **谁消费**: 桌面端打包者（勾选后出对应档位的包）；管理员（管理台开关与档位状态一致）；普通用户（看不到不该有的入口）
- **什么时候会废**: 不再做按部署裁剪的形态时
- **做完长什么样**: 一条命令按档位参数产出该档位的包；被关域不出现在侧栏；管理台卡片对未装载的域显示「本档位未装载」而不是「已开放」
- **来源**: 用户原话「我们在编译构建的过程中选择 Enable 和 Disable，这是我们强调过多次的一个需求……桌面端我就不想打包某些东西的时候，就不勾选那个东西，然后它导出的应用体就会少一些」

### REQ-14 第二执行体 adapter 生产化
- **真实需求**: 面板上「执行 Agent: dsh」是死标签，选它和选自动跑的是同一条 dramagon 桥环，用户选了等于没选
- **谁消费**: 在画布发起任务的用户（要能真的指定执行体）；平台（每个执行体的模型与工具调用都要过影策的计费与工具治理）
- **什么时候会废**: 所有执行体统一走影策自研环、不再区分执行体形态时
- **做完长什么样**: 同一个任务分别指定两种执行体各自成功（S13 子判据从 blocked 转 VERIFIED）；面板选项如实标注实际执行体，不出现死标签
- **来源**: 用户原话「多 Agent、多模型的那种。我们后面可以自己开发自己的 Agent」

### REQ-15 Deploy 档位真正生效（构建接线 + 单一标记源 + 核心依赖清偿）
- **真实需求**: 档位机制齐了但没接到构建流水线，用户只能手工三步；前端侧栏与管理台卡片不读编译期常量，出现死链与「已开放」误报；核心静态依赖又把被关域代码拖回产物
- **谁消费**: 桌面端打包者（勾选即出包）；管理员（卡片状态与实际装载一致）；普通用户（无死链）；开发者（核心依赖图可查）
- **什么时候会废**: 档位不再用于裁剪产物、只用于文档标注时
- **做完长什么样**: 一条命令按档位参数出包且生成物与档位文件一致；personal 档位下 CORE_DEPS=0、真 FAIL=0，被关域源码在产物清单中零出现；侧栏与管理台卡片对未装载域的表述正确
- **来源**: 既有决策:D-26

### REQ-16 团队模式生产化
- **真实需求**: 团队模式在 phase 01 只验证了两个 Agent 的协作通路，画布上看不到团队、多 worker 不能并行、进程重启后不续跑、成员没有画布上下文
- **谁消费**: 用多 Agent 协作做项目的用户（要在画布上看到并指挥团队）；平台（重启续跑不得重复计费）
- **什么时候会废**: 团队模式被单 Agent 编排完全取代时
- **做完长什么样**: 画布可见团队成员与状态；多 worker 并行各成功；重启后续跑且不重复计费；成员能读写画布
- **来源**: 用户原话「说白了就是一个团队模式……多 Agent、多模型的那种」

### REQ-17 console 操作台获得生产消费者
- **真实需求**: console 包写完了六职责却没有任何生产代码 import，routing 与 budget 零调用者，policy verdict 只接了两处收尾路径
- **谁消费**: 宿主装配层（要用操作台统一进程治理、路由与预算）；运维（要有可查的装配面而不是悬空代码）
- **什么时候会废**: 操作台形态被上游 Orca/DSH 的同类实现取代时
- **做完长什么样**: console 有生产 importer；routing 与 budget 各有真实调用点；policy verdict 覆盖全部收尾路径
- **来源**: 既有决策:D-09

### REQ-18 计费运维面补齐
- **真实需求**: 系统渠道 API Key 通道没有签发与吊销路由，管理员只能改库；音频计费时长口径与文件头注释不符导致三个既存红测试；uncertain 订单的核对入口虽已存在，但覆盖面与边界没有核实记录（2026-12-06 复核推翻了「无入口」的旧判断）
- **谁消费**: 管理员（签发与吊销渠道 Key）；财务与运维（核对不确定订单）；用户（账目不被悬空金额影响）
- **什么时候会废**: 计费切面被换成有完整对账能力的第三方账务系统时
- **做完长什么样**: 渠道 API Key 可在管理台签发与吊销；uncertain 订单核对入口的覆盖面与边界写进 pending-test；音频计费时长口径有明确结论（改与不改都必须是用户拍板的记录，不是默认沉默）
- **来源**: 既有决策:D-24

### REQ-19 Agent 运行时管理台（管理员可见的可选 Agent 控制面）
- **真实需求**: 用户需要一个能管理可选 Agent 的控制台——列出配置好的 PI / DSH / CODEX / Claude Code 等执行体，显示每个 Agent 当前激活的渠道、选中的模型，以及哪些模型允许被它选择；现状是控制台根本不存在，且渠道与模型完全由前端在每次 run 请求里自由传参（`app/cloud_agent.go:37-39`），管理员无处干预
- **谁消费**: 管理员（配置与查看执行体）；画布用户（执行 Agent 下拉只列启用且可用的执行体，默认模型来自配置而非前端硬编码）；运行调度（按配置决定本次 run 走哪个渠道与模型）
- **什么时候会废**: Agent 集合完全由部署档位静态决定、不再需要逐个配置渠道与模型时（那属于另一种形态：档位即配置）
- **做完长什么样**: 管理台出现「Agent 运行时」页，一行一个可选 Agent（内置执行体 + 适配 CLI，含尚未接入的候选），给出启用开关、绑定渠道、默认模型、允许模型范围与可用性状态（可用 / CLI 未安装 / 版本不满足 / 未配置模型 / 已停用）及原因；画布「执行 Agent」下拉只列启用且可用者、默认模型取配置值
- **来源**: 用户原话:我需要的是一个可以管理可选Agent的控制台……我希望能看到他们激活的是哪个渠道，选的是哪个模型。哪些模型可以让他选择？

</mining>

<deferred>
从 phase 01 承接（01-CONTEXT deferred 未清项）：
- 前端路由裁剪与画布重构
- CLI 之间的直接通信协议
- 影策自研 Agent 的具体形态（in-process subagent 形式已预留）
- SSE Journal 完整语义（方向游标 / tombstone / 有界负载三态）
- 团队模式 UI → 本期升级为 REQ-16 候选（用户确认后移出 deferred）
- 第一版接入的 CLI 清单（claude-code / codex 走 ACP）→ 本期升级为 REQ-14 候选
- 团队 Agent 数量上限与角色配置 → 并入 REQ-16

本轮新增 deferred：
- Agent 脱离画布的纯对话形态（D-21 待定产品决策）
- 创作模式技能执行位（原 D-22「创作三模式保持任务管线直连模型」，属本期范围外，2026-12-06 从 decisions 移入本节；用户若有诉求另立需求）
- runtime 卡片列表 UI 形态（A5；先有第二执行体再议）
- E5 异步超时参数化（D-24 暂不动）
- B3 import type 口径收紧（保守多报保持）
- mm-gsd-core 上游四项（#46~#49 判据连线/REQ 回写/门禁崩溃/人工项即判据）——上游仓库修，不入本仓 phase
</deferred>

<sequencing>
阶段顺序推导。**这是 plan 拆票的输入**：票的 `depends_on` / `wave` 必须派生自本节，不得按实现直觉填。
依据来自本 phase 已核实的事实（F 编号见 specifics），不是偏好。

### 依赖边（谁必须先于谁）

- E1 **档位接入构建流水线 → 一切档位判据**（B5/D-26）。判据脚本要「真跑两次构建对比产物」，前提是有一条「按档位参数出指定档位的包」的可执行路径；没有它，B1/B8 的验证只能靠手工三步，判据不可重复 = 不可信。判据仪器（02-09）排在本地构建入口（02-01）之后：两者运行期都改写同一对生成物（构建脚本按档位重写、判据脚本备份后还原），同波并行会互相覆盖
- E2 **单一标记源 → CORE_DEPS 清偿**（B6/D-27）。先知道「本档位有哪些域、域边界在哪」，才判得出每条核心依赖该归属重划还是接口化；顺序反了会把接口化做在错误的边界上
- E3 **构建入口 → CORE_DEPS 清偿**（B1）。同上：清偿的验收判据是产物清单里的域源码缺席，没有可重复的构建入口就没有判据
- E4 第二执行体生产化（A/D-20）：依赖 phase 01 的契约层与 DSH adapter，与 B 组无耦合；**但按本 phase 的执行顺序排在 S2 之后**——S3 的第二执行体要落在 S2 清偿后的前端形态上（前端 import 站点的 gate 形态在 S2 才定型）
- E5 计费运维面（E）：依赖 phase 01 计费切面，与 B 组无耦合；排在 S2 之后（判据仪器 `--scope` 与生成物一致性门禁在 S0 才可用）
- E6 团队模式生产化（C）：依赖 phase 01 mailbox + run 配置，与 B 组无耦合；排在 S2 之后（团队 UI 与 CORE_DEPS 清偿共用画布面板文件）
- E7 console/policy 补全（D）：依赖 E6（团队编排要用 console 的路由与预算）；其 H5 容器生命周期子项又依赖 D1 接线

### 阶段表

| 阶段 | 内容 | 顺序依据 | 完成判据（可检验） | 可并行 | 对应票 |
| --- | --- | --- | --- | --- | --- |
| S0 | 档位接入构建流水线：构建参数选档位 → 构建前自动重跑生成器 + 生成物一致性门禁；判据脚本跨平台可执行（bun 可执行文件可指定） | E1；B5/B7/F21/F24 | 一条命令按档位参数产出该档位的包；`verify-deploy-profile-chunks.mjs` 在 Windows 与 Linux 跑出同一判定；生成物与 `deploy/profiles/*.json` 不一致时门禁报错 | — | 02-01、02-09 |
| S1 | 单一标记源：生成器额外产出「本档位存在的域」清单；前端侧栏条目 = 编译期域存在 **且** 运行期 flag 开启；管理台卡片对未装载域显示「本档位未装载」 | E2；B6/F23/D-27 | 被关域不出现在侧栏且无可点死链；管理台卡片对未装载域不显示「已开放」；两个闸的语义在 UI 上可区分 | — | 02-02 |
| S2 | CORE_DEPS 清偿：57 条逐条处置（归属重划优先 → 接口化 → 承认不可关），逐条落到票面 | E2+E3；B1/B8/D-23/D-28 | personal 档位下判据输出 **CORE_DEPS=0 且真 FAIL=0**，且被关域源码路径在产物清单中完全不出现（当前只有「入口缺席 25」，非「域内源码全缺席」） | — | 02-03、02-10、02-04、02-11 |
| S3 | 第二执行体 adapter 生产化 + 运行时切换真判据 + 执行 Agent 标签诚实化 | E4；A1-A6/D-20 | 同一任务分别指定两种执行体各自成功（S13 子判据从 blocked 转 VERIFIED）；UI 选项如实反映实际执行体，无死标签 | — | 02-05 |
| S4 | 计费运维面：uncertain 订单核对入口、API Key 签发/吊销路由、音频口径（E4 待用户拍板，不阻塞本阶段其它项） | E5；E1-E6 | uncertain 订单在管理台可见且可逐笔核对或释放；API Key 可在管理台签发与吊销 | ∥（与 S5 同波） | 02-06 |
| S5 | 团队模式生产化：画布呈现 UI、多 worker 并行、重启续跑、成员画布读写、配额角色 | E6；C1-C6 | 画布可见团队成员与状态；多 worker 并行各成功；重启后续跑不重复计费 | ∥（与 S4 同波） | 02-07 |
| S6 | console/policy 生产消费：facade 接线或明确降级；routing/budget 获得调用者；verdict 覆盖全部收尾路径 | E7；D1-D3 | console 包有生产 importer；routing 与 budget 各有真实调用点；全部收尾路径写回 verdict | — | 02-08、02-12 |
| S7 | Agent 运行时管理台（后端）：注册表候选清单可枚举 + 配置落库 + 管理 API + 可用性判定 | E8；D-26/D-27 | 管理台清单 API 返回全部可选执行 Agent（内置执行体 + 适配 CLI，含未接入候选）、其启用/渠道/默认模型/允许模型范围与可用性原因；配置持久化 | — | 02-13 |
| S8 | Agent 运行时管理台（前端）：管理页面 + 执行 Agent 选项来源切换 + 侧栏第三闸 | E8；D-27 | 管理台「Agent 运行时」页面可列可配、不可用项给出原因；画布执行 Agent 下拉只列启用且可用的 Agent 且用配置默认模型；侧栏按「档位 AND 运行期 flag AND Agent 配置」显隐 | — | 02-14 |
| S9 | 执行 Agent 配置的生产消费：run 按配置绑定渠道与模型，允许模型范围同时约束前端选项与后端执行 | E8；D-27 | 命名已配置执行 Agent 的 run 按配置定渠道与模型，越界请求被拒并给出可读原因；未配置的执行 Agent 的既有 run 行为逐字不变；前端模型下拉与后端允许范围同一份真相 | — | 02-15 |

阶段执行顺序：S0 → S1 → S2（02-03 → 02-10 → 02-04 → 02-11）→ S3 →（S4 ∥ S5）→ S6（02-08 → 02-12）。S3~S6 与 B 组无耦合，但按上面的依赖边串在本 phase 的执行顺序上（票的 wave 即由此推导）。S7→S8→S9 串行：管理台里配好的东西必须真的被 run 消费，否则配置形同虚设。

</sequencing>

<open questions>
确认门已过（2026-12-06 用户「继续」）：REQ-14~18 全部纳入 phase 02，按 sequencing 节的 S0→S6 推进，REQ-15（S0/S1/S2）优先——它解锁 phase 01 两条 ⚠ REQ 的完全闭合且成本最低。

剩余需用户拍板的（**不阻塞 S0~S2**，到相关阶段前再问）：
1. **phase 01 PR 推送**（拍板权②）：现在推送并开 PR，还是攒到 phase 2 首批一起？——推送前必须跑 `verify-before-push`，其结果受第 2 项影响
2. **E4 音频计费口径**：修（改 measureAudioFile 按解码采样数算）还是不修（留 3 个红测试 + CI 兜底）？——影响 S4 与 PR 推送的 CI 绿度；两种口径的可判定对照由 02-12 产出交本问
3. **REQ-16/17 是否提前**：团队模式（REQ-16）与 console 生产化（REQ-17）都是「能力已通、生产化打磨」性质，是否按 sequencing 节排在 S5/S6，还是与 S3 调序
</open questions>
