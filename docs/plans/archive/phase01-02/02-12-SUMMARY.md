---
phase: "02"
plan: "02-12"
status: complete
commits: 1
duration: "38m"
requirements-completed: [REQ-18]
batch: "02-12"
batch-check-rounds: 1
---

## One-liner

S6-b：容器 driver 的五操作拿到一条**真跑过**的真实 docker 生命周期验证路径（宿主实跑，`--- PASS` 有据；`--init` / 五操作幂等 / 无僵尸 / 无残留全是读 docker 真实输出的真断言；docker 不可达时留「跳过＝未验证」的痕迹而不是静默通过），并把 phase 01 的 SHIP 前置逐条复核、收尾路径 18 行清单与核心静态依赖 58 条对账表逐条对账进待测试清单——音频计费时长口径的两条候选各自的影响面写清楚交用户拍板，本票不改口径、不代拍板。

## Accomplishments

- **容器五操作的真实验证路径**（新建 `backend/internal/agent/dramagon/container_docker_e2e_test.go`）：对真实 docker 跑一遍 Create / Suspend / Resume / Destroy / Status，五操作走的是 driver 本身（`NewDockerDriver(nil)` → 真实 exec 执行器，不注入假 runner），断言读 docker 的真实输出。
- **断言全是真断言**：`HostConfig.Init` 必须为 `true` 且容器内 `/proc/1/comm` 必须是 `docker-init`（两条独立证据，不是「命令跑完就算过」）；Suspend / Resume / Destroy 重复调用必须幂等（销毁时容器已不存在也算成功）；同名但 spec 不同必须报 `already_exists`；容器内枚举 `/proc` 断言零个 `Z` 状态进程（无僵尸）；销毁后 `docker ps -a --filter name=<前缀>` 必须为空（无残留）；容器已销毁时 Status / Suspend / Resume 必须报 `not_found`（幂等约定只覆盖「已处于目标状态」，只有 Destroy 吞 not_found）。
- **可判别性做实了**：e2e 带 `//go:build e2e`，判「跑没跑过」看 `--- PASS: TestContainerLifecycle` 这一行而不是退出码——实测在容器内（无 docker）同一条命令输出 `--- SKIP` 且退出码仍是 0，证明「退出码 0」不能冒充「验过」。反例证据：手动建一个**不带** `--init` 的容器时 `HostConfig.Init` 是 `<nil>`、`/proc/1/comm` 是 `sh`，两条断言都会转红 → 断言有区分力，不是恒真。
- **driver 内部零改动**（`container_docker.go` 未改）：e2e 实测后确认既有实现已满足契约——`adoptExisting` 的指纹复用与 spec 漂移检测、`Destroy` 吞 not_found、`Status` 的状态映射全部符合既有约定。e2e 揭示的三条**边界事实**记在本 SUMMARY 与待测试清单，不改公开契约（`ContainerDriver` 接口与状态闭集一字未动）。
- **phase 01 SHIP 前置逐条复核**：10 行表写进待测试清单（已闭合 4 项、仍开放 4 项、阻塞在拍板 2 项），每行带依据。
- **音频计费时长口径的两条候选对照**：写清「改哪一行 / 哪几条断言会变 / 差多少 / 业务影响」，**不选**；三条红测试**没有**被记成已修复。
- **E1 覆盖面与 E5 现状留痕**：uncertain 订单的人工核对入口已存在（管理台订单列表默认筛 `status=review` + 逐笔/批量核对 + 默认关闭的自动退回），覆盖面与边界写清；5 分钟上游同步上限只记现状。
- **收尾路径 18 行逐条复核**：前 15 行复核结论「仍写入验收结论」，与清单一致；第 16-18 行复核结论「仍未写入」，本轮未扩面（不在票面文件清单内）。
- **核心静态依赖 58 条对账复核**：表自校（八行相加 58 = 归属重划 29 + 接口化 29，短剧 23）+ 逐行按域组对判据 + 三处与实现对得上 + 没重做的部分如实写。

## 两条候选口径的对照（不选）

事实（容器内 ffmpeg 6.1.1 实测，非转述）：`backend/internal/app/audio_billing_measure.go` 的文件头注释写「按解码采样数在原生采样率上建输出时钟」，实现取的是 ffmpeg `-progress` 的 `out_time_us`（约 126-131 行）——注释与实现不符。同一支 2.1s / 8000Hz 的 WAV：`ffprobe` 报 `duration=2.100000`、`duration_ts=16800`，而 ffmpeg `-progress` 的末值是 `out_time=00:00:02.048000` → **2048ms vs 真值 2100ms**。

| 维度 | 候选一：按解码采样数计（与文件头注释一致） | 候选二：继续按 `out_time_us` 计并接受少报 |
| --- | --- | --- |
| 改哪一行 | `backend/internal/app/audio_billing_measure.go` 里解析 `out_time_us` 的那段（约 126-131 行），改成按解码采样数 ÷ 原生采样率算 | 实现不动；若保留现注释，必须把文件头那两行改成与实现一致（否则注释继续骗人） |
| 哪几条断言会变绿 / 变红 | 三条红测试全绿：`TestResolveAudioOrderFromPersistedOutput`（2048 → 2100）、`TestAudioSettlementFromStagedDelivery`（976 → 1001）、`TestMeasureCompleteAudioOrigin`（89984 → 90000）；无其它断言转红 | 三条维持红（或把期望值改成少报后的数＝把少报固化成契约）；门禁绿度取决于是否给它们单独处理 |
| 差多少（实测三条） | 时长误差 0.018%~2.5% 归零：2100→2100、1001→1001、90000→90000 | 少报持续：2100→2048（少 52ms，-2.48%）、1001→976（少 25ms，约 -2.4%）、90000→89984（少 16ms，-0.018%） |
| 差多少（结算金额） | 按秒计价的订单在「真时长刚跨过整秒」时多计一整秒：例：真值 1001ms 的音频现结算 1 秒（100 微积分），改后结算 2 秒（200 微积分），300 预留里退回 100 | 同例现结算 1 秒（100 微积分），即**少收 100 微积分**；误差集中在短音频 |
| 对既有结算记录 | 已结算订单不回溯（结算记录不可变）；要不要补差是另一个决定，本票不碰 | 不回溯；平台持续少收，短音频最明显 |
| 业务影响 | 结算口径与播放时长一致，用户侧无「时长对不上」的申诉；上游成本按真时长回收 | 对外要解释「时长为什么和播放对不上」；少收的部分是收入差 |

**为什么不代拍板**：这是「收多少」的计费口径（拍板权第②类），不是实现细节——两种口径都能实现，差别在业务取舍与历史数据是否补差。本票只给对照与判定依据，结论由用户给。

## Task Commits

- ffb7f60d test(02-12): 容器 driver 的真实生命周期验证路径 + 发布前逐条复核（2 文件，+335/-2）
  —— 新建 `backend/internal/agent/dramagon/container_docker_e2e_test.go` + `docs/content/docs/progress/pending-test.mdx` 的「发布前复核」一节

## Files

- new: `backend/internal/agent/dramagon/container_docker_e2e_test.go`（`//go:build e2e` + docker 可达性环境门 + 五操作真跑 + 真断言 + 收尾兜底销毁）
- modified: `docs/content/docs/progress/pending-test.mdx`（新增「发布前复核」一节：容器生命周期 / SHIP 前置 10 行表 / 音频口径两条候选对照 / E1 覆盖面与边界 / API Key 通道现状更正 / 5 分钟上限现状 / 收尾路径 18 行复核 / 58 条对账复核；并把「计费待核对订单与系统渠道 API Key 通道」一节里两条**已过时**的说法按代码现状更正——uncertain 核对入口已存在、API Key 管理路由与管理台入口已具备）
- 未改（票面清单内但本票不需要改）: `backend/internal/agent/dramagon/container_docker.go` —— e2e 实测证明既有实现已满足契约（详见「driver 内部零改动」）；改动只会是自造语义，不做。
- 未改（硬约束）: `backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts` —— 判据脚本跑完后仍为 `// 部署档位：full`，`git status --short` 里不出现。

## Verification

| # | 验收项 | 命令 | 退出码 | 末行 / 实测 |
| --- | --- | --- | --- | --- |
| 1 | PLAN T1 verify（原文） | `go -C backend test -count=1 -tags e2e -v -run "TestContainerLifecycle" ./internal/agent/dramagon/ > out 2>&1 && grep -q "^--- PASS: TestContainerLifecycle" out && grep -q "^ok " out && ! grep -q "no tests to run" out` | **0** | `--- PASS: TestContainerLifecycle (6.16s)` / `ok yingce/backend/internal/agent/dramagon 12.388s` |
| 2 | PLAN T2 verify（原文） | `test -f …/pending-test.mdx && grep -c 'CORE_DEPS' >= 1 && grep -c 'SHIP' >= 1 && grep -c 'out_time_us' >= 1` | **0** | `CORE_DEPS`=5、`SHIP`=1、`out_time_us`=3（改动前分别是 3 / **0** / **0**） |
| 3 | 票面 batch_verify（去掉 `verify-before-push` 段，按指令未跑该脚本） | 票面原文前半段 | **0** | `ok yingce/backend/internal/agent/dramagon 0.670s` |
| 4 | 容器残留（e2e 跑完后） | `docker ps -a --filter name=yingce-e2e-lifecycle- --format '{{.Names}}'` | 0 | 空输出（无残留）；本会话的探针容器 `yingce-probe-*` 也已全部删除 |
| 5 | 跳过路径留痕（容器内无 docker） | 容器内 `go test -count=1 -v -tags e2e -run "TestContainerLifecycle" ./internal/agent/dramagon/` | 0 | `--- SKIP: TestContainerLifecycle (0.00s)` + `docker CLI 不在 PATH…（跳过＝未验证，不等于通过）`；包级仍 `ok` → 退出码不能当「验过」 |
| 6 | 反例（断言有区分力） | 手动建**不带** `--init` 的容器后读 `HostConfig.Init` 与 `/proc/1/comm` | 0 | `HostConfig.Init = <nil>`、`/proc/1/comm = sh` → 两条断言都会转红 |
| 7 | 档位判据（容器 LF 检出，`DEPLOY_E2E=1`） | `node scripts/verify-deploy-profile-chunks.mjs` | **0** | `DEPLOY_CHUNKS_OK scope=all 真FAIL=0（域专属入口全部缺席 36 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=0（无核心依赖残留） 域源码可达数=0（personal 配置下核心源码够不到任何被关域源文件） 产物字节 full=184829163 personal=182793612（差 -2035551）`；finally 打印两行「已还原生成产物：…」 |
| 8 | 后端全量（容器内，CI 口径：其余包 + `internal/app` 分 4 片） | `go test -count=1 -timeout=20m <除 internal/app 的包>` + 4 片 `-run` | 1 | 其余 **53 包 ok**；`internal/app` 4 片中 3 片 ok、3 片各含 1 条 FAIL → 失败集合恰好 3 条（见下） |
| 9 | gofmt（容器内） | `gofmt -l internal/agent/dramagon/container_docker_e2e_test.go internal/agent/dramagon/container_docker.go` | — | 新文件**未被列出**（格式合规）；`container_docker.go` 被列出是宿主 CRLF 检出的既存噪音（本票未改该文件） |
| 10 | go vet（带 e2e 标签） | `go vet -tags e2e ./internal/agent/dramagon/` | 0 | 无输出（vet OK） |
| 11 | 入库生成物 | `git status --short -- backend/internal/app/modules_generated.go web/src/lib/deploy-modules.generated.ts` | 0 | 空（未出现）；两个文件首行仍是 `// Code generated by cmd/deploy-profile; DO NOT EDIT.` + 第 2 行 `// 部署档位：full` |

### 后端全量的失败集合（第 8 项）

只有 3 条，与本票无关（都是音频计费口径那条既存差值）：

- `TestResolveAudioOrderFromPersistedOutput` —— 持久化资源时长实测 **2048ms**，期望 2100ms
- `TestAudioSettlementFromStagedDelivery` —— 暂存交付时长实测 **976ms**，期望 1001ms
- `TestMeasureCompleteAudioOrigin` —— 完整来源时长实测 **89984ms**，期望 90000ms

三条都在 `backend/internal/app/billing_review_audio_test.go`，落点是 `measureAudioFile` 取 `out_time_us` 的少报（见「两条候选口径的对照」）。本票**未改**口径，也未把这三条记成已修复。

### 两张对账表的复核结论

**收尾路径 18 行清单**

- 前 15 行（完成 / 失败 / 必需动作未完成 / 插话续步 / 提问收尾 / 压缩收尾 / 压缩保底 / 调度完成 / 调度模型任务失败 / 调度必需动作未完成 / 共享失败收尾 / 页面观察超时 / 媒体失败 / 媒体回写失败 / 用户取消）：复核结论 = **仍写入验收结论**，与清单逐行一致（验收结论以事件写回事件流，三态可区分；验收判定不可用时只记日志、收尾检查点照常落盘）。
- 第 16-18 行（工具纠偏耗尽 / 工具准入失败 / 运行策略不可用或运行状态损坏）：复核结论 = **仍未写入**，状态与建清单时一致；三处的共同点是写终态却拿不到验收结论、或不经运行状态。**本轮未扩面**（它们的文件不在本票文件清单内，且扩面要改函数签名）。
- **新发现（清单漏记）**：团队编排的终态路径也会写父 run 的终态——团队会话收尾的完成 / 失败（`runCloudAgentTeamSession`）与团队失败收尾（`failCloudAgentTeamRun`）——但整条团队链路上**没有任何验收结论写入**（该文件里零处验收结论调用）。18 行清单里没有这一条 → 新增一个开放项，同样不在本轮改动面内。这条记进了待测试清单。

**核心静态依赖 58 条对账表**

- 表的自校：八行相加 **58**；处置档位相加「归属重划 **29** + 接口化 **29** = 58」；短剧 **23** 条——与建表时的口径逐字一致（`grep -n "59" .planning/02-11-SUMMARY.md` 只命中一处「原文落账 59 条」的修正说明，没有第二处 59）。
- 逐行复核（按域组对判据）：短剧 / 团队 / 流量 / 方舟 / 灵感 / 电商各域组的 **CORE_DEPS = 0、域源码可达数 = 0** → 58 条没有遗留；「域源码可达数 = 0」比「没有静态依赖边」更强（核心源码沿 import 图够不到任何被关域源文件），没有「边清干净但核心仍能走到域源码」的漏网。
- 与实现对得上的三处：① i18n 区域文案那 2 条——判据脚本的显式排除项里正好是这两处目录，理由写明「随核心常驻，域能力本身在个人档位仍不装载」，与表里的「归属重划到核心 i18n 设施、代码零改动」一致；② 灵感可摘半那 1 条——域规则里登记了灵感大厅页面目录与两条显式路径、核心那一半明确不登记（登记会打断创作页），与表里的处置一致；③「承认不可关」= **0**——没有一个域被整体改成常驻（后端灵感上游孤儿是另一回事，按「承认不可关 / 只记录」单独记着）。
- **没重做的部分（如实写）**：58 条边「当初落在哪个文件、哪一批清偿」的**逐边来源**依赖那三个处置批次的提交差异，本轮**没有**重跑那次逐边提取；本轮核的是**净态**（判据判定行 + 每域断言 + 表的自校）。
- 体积差值复核：按当前代码重跑一次完整构建，完整档位 184,829,163 字节、个人档位 182,793,612 字节，差 **-2,035,551** 字节，与记录的 -2,035,394 字节相差 157 字节——量级与结论不变，仍是观察项、不设阈值（已写进待测试清单）。

### 未验证 / 本票未覆盖

- 未跑 `bun scripts/verify-before-push.mjs`（按指令：宿主是 CRLF 检出，格式类检查满屏假失败；由主上下文在容器 LF 检出统一跑）。批级检查只跑了本票能跑的部分。
- 前端零改动（本票无前端需求），未跑前端用例与构建。
- 音频计费口径**未改**：三条红测试仍是红；两条候选的对照只交付事实与影响面，结论待用户拍板。
- 收尾路径第 16-18 行与新发现的团队终态路径**未接线**：接线要改这些函数的签名，超出本票文件清单，按规矩交回编排层开修复票，不在本票扩面。
- 判据脚本的运行用的是**已提交版本**（容器 LF 检出，HEAD `7a6b385f`）：本次会话期间工作区里 `scripts/verify-deploy-profile-chunks.mjs` 有**他人并发改动**（只给判定行加了版本指纹，不改判定口径），故本轮的判定行没有那段指纹后缀。
- POSIX / `-race`、日志泄漏穷举、三类 UI 视觉验收仍是人工项，未在本票触碰。

### 越界与并发改动（如实登记）

- **本票没有越界文件**：改动只在 `backend/internal/agent/dramagon/container_docker_e2e_test.go`（新建）与 `docs/content/docs/progress/pending-test.mdx`（改）两个文件；`backend/internal/agent/dramagon/container_docker.go` 在票面清单内但**不需要改**（见上）。
- **工作区里有 4 个不是本票产生的并发改动**（本票没碰、也没回滚）：`.gitignore`（把 `.planning/`、`.agents/` 加进忽略）、`docs/content/docs/progress/todo.mdx`、`scripts/verify-deploy-profile-chunks.mjs`、`scripts/verify-team-mailbox-e2e.mjs`。`.gitignore` 那条会让 `.planning/` 下的 SUMMARY 不入库——与「SUMMARY 不 commit」的纪律一致，但请编排层知悉。
- 会话自建的临时产物已删除：容器内的 LF 检出树（1.1G）与分片名单、宿主 Temp 里的追加片段文件；容器与探针容器无残留。

## Deviations

- **[R4 - 实现替换] e2e 的「真跑过」判定不落在票面 verify 的 `-run "TestContainerDriver"` 上**：票面 batch_verify 用 `-run "TestContainerDriver"` 且不带 `-tags e2e`，而 e2e 文件带 `//go:build e2e` → 该命令编译不到新 e2e（同包既有的假 runner 用例把 `^ok ` 凑绿）。按 PLAN 明写的口径执行：票级 verify 用 `-tags e2e -run "TestContainerLifecycle"` 并按 `--- PASS: TestContainerLifecycle` 那一行判定，batch_verify 原文照抄未改，主上下文跑批级检查时这两条都要看。
- **[R4 - 技术事实] 容器 driver 的 e2e 只能在宿主跑，容器里没有 docker**：容器内既无 CLI 也无 socket，但宿主有 docker，且 `internal/agent/dramagon` 是纯 Go 包（不依赖 cgo/sqlite），宿主可直接跑它的测试。因此 e2e 在宿主实跑（`--- PASS` 有据），容器内同一条命令走环境门并留 `--- SKIP` 痕迹——两条路径都留了痕，不把跳过写成通过。
- **[R4 - 口径] 「无僵尸」的判据按容器自身 `/proc` 读，不按 `docker top` 的 ps 实现**：`docker top` 依赖容器里的 ps 接受 `-eo` 参数（alpine 的 busybox ps 不保证），判据改成 `docker exec` 读 `/proc/<pid>/stat` 的状态字符（用最长匹配剥掉带括号的进程名，进程名里含 `) ` 也不会读错）——这是真读容器 PID 命名空间，不依赖容器里有什么工具。
- **[R1 - 事实更正，非缺陷] 待测试清单里两条已过时的说法按代码现状更正**：「uncertain 订单没有人工核对入口」（实际：管理台订单列表默认筛 `status=review` + 逐笔/批量核对路由 + 默认关闭的自动退回开关）与「系统渠道 API Key 没有 HTTP 管理路由」（实际：列表/签发/吊销三个路由 + 管理台页签）。两条都在本票允许改动的同一个文件里，更正后写进 SUMMARY。
- **[R4 - 未改口径] 音频计费口径一条代码都没动**：本票的交付是「两条候选 + 影响面 + 可判定对照」，按 D-25 交用户拍板；三条红测试在待测试清单里仍是红，不记成已修复。
- **[R4 - 未扩面] 收尾路径第 16-18 行与新发现的团队终态路径都没接线**：接线要改这些函数的签名，超出票面文件清单；只把状态与新发现写进待测试清单，交回编排层决定是否开修复票。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）

- e2e 的环境门是**自动探测**（docker CLI 不在 PATH 或守护进程不可达 → 整体 `t.Skip`）：没有额外的开关变量能强制它在有 docker 的机器上跑或跳过——这是有意的（多一个没人要的开关就多一个失效面）；代价是「有 docker 就一定会真跑」，CI 若装了 docker 且跑 `-tags e2e` 会真的建容器（本仓 CI 目前不带 `-tags e2e`）。
- e2e 用的镜像是 `alpine:3.20`（与同包单元测试同一张）：镜像不在本地时要能拉到，否则 Create 报 `image_pull_failed`。
- 「无僵尸」的断言是**当前这一刻**的快照（枚举容器内 `/proc` 的瞬时状态）：它证明的是「这条生命周期里没有积压僵尸」，不是长时间运行的持续保证。
- 待测试清单里的「收尾路径」复核结论是**代码级复核**（读终态写入点与验收结论写入点），不是运行时事件流的复验。

## Threat Flags

- 没有新增端点、认证路径、信任边界或数据结构变更：本票只加一条 e2e 测试与一段文档。
- e2e 会在宿主上**真实创建并销毁容器**（名字前缀 `yingce-e2e-lifecycle-`）：用例自带收尾兜底销毁，跑完实测无残留；它只在 `-tags e2e` 下编译进构建。
- 判据口径一处收紧：待测试清单现在把「uncertain 核对入口」与「API Key 管理路由」两条按代码现状改成了已具备/待确认——这是**文档与实现对齐**，不是行为变更。

## Self-Check: PASSED

（两个改动文件都在盘：`backend/internal/agent/dramagon/container_docker_e2e_test.go`（新）与 `docs/content/docs/progress/pending-test.mdx`（改，diff = 82 插入 / 2 删除，无整文件重写，行尾 6327/6327 全 CRLF，与原文件一致）；`git status --short` 里两个入库生成物不出现、仍是 `// 部署档位：full`；PLAN 的 T1 / T2 verify 与票面 batch_verify 原文（除 `verify-before-push` 段）退出码都是 0；按指令未 `git add` / `git commit` / `git stash`；本会话自建的临时产物（容器 LF 检出树、探针容器、宿主 Temp 片段文件）已删除。commits 字段写的是**预期**条数（1），实际提交由主上下文统一落。）

上下文占用自报：约 35%（本票只动 2 个文件 + 读 5 份规划工件与 3 处源码；探查结论都落成摘要或落盘路径，没有把全仓结果灌进上下文）。
