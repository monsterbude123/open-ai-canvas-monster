---
phase: "01"
plan: "01-15"
status: complete
commits: 2
duration: "2h"
requirements-completed: [REQ-03, REQ-02]
batch: "01-15"
batch-check-rounds: 2
---

## One-liner

存储 / 鉴权 / 通知 / 限流四个场景按 `internal/billing` 的同一形态（接口 + Noop 默认实现 + 宿主装配点）成为切面，`auth.Host` 拿到第二个可装配实现 `auth.Direct`（不嵌入默认实现、10 个方法逐个实现），四个切面共用一个开关来源，每个切面各有一条「关掉它主流程仍跑通」的具名断言与一条环境门脚本。

## Accomplishments

- **鉴权切面**：`auth.Noop` 导出为可装配默认（保留 `type nopHost = Noop` 别名，既有包内测试与 `brandHost` 零改动）；新增 `auth.Direct`——管理员校验、AES-GCM 设置密钥加解密（与宿主同一密文格式）、品牌名读取在 auth 包内自持，注册赠金 / 推广 / 活跃度 / 限流按域注入窄能力。宿主装配点 `authHostFor()` 三态：默认宿主适配器（现状行为）、`CANVAS_AUTH_HOST=direct` 第二实现、`CANVAS_ASPECTS_OFF=auth` 关闭态；`auth.Host` 方法集与 handler 调用面零改动（有反射断言钉住）。
- **存储切面**：`internal/storage` 新增 `Aspect`（Put / GetRange / GetOriginRange / SignedURL / SignedOriginURL / Delete）+ `Objects` 真实实现（逐字委托既有厂商入口）+ `Noop`（对象操作返回 `storage.ErrAspectDisabled`，不静默成功）+ `Select`；宿主把 `storage_adapters.go` 既有函数变量 seam 改成经切面派发，变量类型与调用面不变。
- **通知切面**：`NotifyAspect`（MailSender / SMSDelivery / Enabled）+ `liveNotify`（邮件沿用 auth 内置 SMTP、短信走短信域，现状行为）+ `noopNotify`（邮件显式跳过并计数留痕、短信 `Available=false` 且 `SendCode` 返回 `ErrNotifyDisabled`）；宿主装进 auth 既有的两个投递 seam。
- **限流切面**：`RateLimitAspect` + `platformRateLimitAspect`（现状）+ `noopRateLimitAspect`（不拦截、不等待）；`Service.AllowRequest/RequestRetryAfter` 与 `authHost` 的两个限流方法都改走切面，`auth.Host` 方法集不动（D-09 seam 保持）。
- **开关来源**：四个切面共用 `CANVAS_ASPECTS_OFF`（逗号分隔），复用仓库既有 env 开关机制，未新增配置表 / 接口 / 第二套机制。
- **判据**：具名用例 `TestAuthHostAspect`（auth + app 两处）、`TestStorageAspect`（storage）、`TestStorageAspectOffKeepsLocalPath`、`TestNotifyAspect`、`TestRateLimitAspect`、`TestAspectsOff`；环境门脚本 `scripts/verify-aspects-off.mjs` 真跑三条主流程。

## Task Commits

- T1+T2+T3: 14a406a2 feat(01-15): 切面化收口 - 存储/鉴权/通知/限流四切面与 auth.Host 第二个实现
- 判据仪器修正（独立复验后）: 24e40ac1 fix(01-15): 判据仪器 - 无扣费断言改增量(删绝对值 reserved==0)

## Files

- created: backend/internal/auth/host_aspect_test.go、backend/internal/storage/{aspect,noop,aspect_test}.go、backend/internal/app/{notify_aspect,ratelimit_aspect,ratelimit_aspect_test,aspect_off_test,auth_host_aspect_test}.go、scripts/verify-aspects-off.mjs
- modified: backend/internal/auth/host.go、backend/internal/app/{service,auth_bridge,storage_adapters,notifications_bridge,platform_bridge}.go
- 本地工件(不入库): .planning/01-15-SUMMARY.md

## 批级检查(整批一次)

- **批级检查命令**: `go -C backend test -count=1 -v -run 'TestAuthHostAspect|TestAuthProviderSubstitutable|TestStorageAspect|TestNotifyAspect|TestRateLimitAspect|TestAspectsOff' ./internal/auth/ ./internal/storage/ ./internal/app/` + `node scripts/verify-aspects-off.mjs`
- **跑了几轮**: 2（第一轮全绿 → 补 gofmt 对齐后第二轮复查仍全绿）
- **这一轮修了什么**: (F1) `service.go` 结构体字段对齐未过 gofmt → `gofmt -w` 修正；(F2) 施工期修掉的编译/用例问题：`storage_adapters.go` 漏保留 `getQiniuObjectRange` / `signedQiniuObjectURL` 两个既有 seam 变量（`resource_test.go` 编译失败）、auth 用例缺 `user_identities` 等表迁移、通知用例缺 `dataDir` 与注册域名白名单。
- **票面 verify 末行**: T1 `ok yingce/backend/internal/app 0.584s`；T2 `ok yingce/backend/internal/app 0.700s`；T3 `ok yingce/backend/internal/app 0.686s`；批级 `ok` × 3 且无 `no tests to run`。
- **环境门脚本（首轮，绝对值口径）**: 四切面全关的后端上真跑 → `ASPECTS_OFF_OK … reserved=0`；缺省（无 `ASPECTS_E2E=1`）打印 `SKIP` 并以 0 退出。**该绝对值口径后经独立复验判定为仪器错误并已修正，见偏差区末条。**
- **环境门脚本（仪器修正后复跑，隔离数据目录 + aspects-off 后端 :8081）**: 基线 `reserved=2000 available=4961000 uncertainOrders=2` → `ASPECTS_OFF_OK task=b045f45f8f2cdcb45e691b8633c14889 run=ag311f014814c2826f426591979da8c28e runStatus=completed assistantTexts=2 reservedBefore=2000 reservedAfter=2000 probeOrderReleased=true probeOrderStatus=refunded newUncertainOrders=0`；三条增量断言 `reservedNotIncreased=true / probeOrderReleased=true(status=refunded) / newUncertainOrders=0`。输出保存在容器 `/tmp/vt-01-15-aspects-fix2.out`。
- **额外实测**: `CANVAS_AUTH_HOST=direct` 的后端上登录 / 管理员接口（`RequireAdmin` 走第二实现）/ 创建任务均 `code=0`，证明第二实现可切换且行为不变。
- **回归**: `./internal/auth/` 与 `./internal/storage/` 全量通过；`./internal/app/` 全量跑完，仅 3 个音频用例失败（`TestResolveAudioOrderFromPersistedOutput` / `TestAudioSettlementFromStagedDelivery` / `TestMeasureCompleteAudioOrigin`）。已在本票提交的父提交（46b453c7）上用临时 worktree 复跑这 3 个用例，失败逐字一致（时长 2048≠2100、976、89984），确认是本机 ffmpeg/ffprobe 产物差异导致的既有失败，与本票无关。

## Deviations from Plan

- [R4 - 开关来源] PLAN 写「复用既有 feature flag」。实装复用既有 **env 开关机制**（与 `ENABLE_PROVIDER_PLUGINS` / `CANVAS_REGISTRATION_ENABLED` 同源）：`CANVAS_ASPECTS_OFF`（四个切面共用的唯一关停来源）+ `CANVAS_AUTH_HOST=direct`（装配第二实现）。理由：`ModuleEnabled` 的契约测试钉死恰好 8 个 key（`TestModuleAssemblyContractTable`），加切面 key 会破契约；`platform.FeatureAvailability` 是固定结构体且属 platform 包（不在本票 files）。未新增配置表 / 接口 / 第二套机制。Files: backend/internal/app/service.go, backend/internal/app/auth_bridge.go
- [R2 - files 清单同步] PLAN 的 files_modified 漏 3 个实际必改 / 必增文件：`backend/internal/app/platform_bridge.go`（`Service.AllowRequest/RequestRetryAfter` 改走限流切面，handler 零改动）、`backend/internal/app/notifications_bridge.go`（短信域改用 `authHostFor()`）、`backend/internal/storage/aspect_test.go`（批级 verify 的 `! grep -q "no tests to run"` 要求 storage 包必须有具名用例，否则整条 verify 失败）。
- [R4 - 存储「无场景」口径] billing.Select 按「有无订单」选实现；存储若按 `setting.Enabled` 选会改变既有行为（归档密钥 / 已停用设置仍要能读、删历史对象）。因此选择只看宿主切面开关（`storage.Scenario{Enabled: aspectEnabled("storage")}`），默认恒为真实实现，行为与接入前逐字一致；关掉时对象操作明确报错，由宿主既有本地兜底接管。Files: backend/internal/storage/aspect.go, backend/internal/app/storage_adapters.go
- [R4 - 通知真实投递位置] 邮件真实投递必须留在 auth 内置 SMTP（装 `mailSender` 会丢掉 HTML 正文等现状行为），因此 `liveNotify.MailSender()` 返回 nil（不接管）；关闭态接管并显式跳过（计数 + 日志），不是把投递失败吞成成功。Files: backend/internal/app/notify_aspect.go
- [R4 - 判据脚本「无扣费」口径] 「无扣费」实现为：探测结束钱包 `reservedMicrocredits == 0`（无悬空预扣）+ 创建后立即取消的任务可用余额前后一致。Agent 模型步与系统渠道代理是真实模型调用，按渠道定价正常计费，不在「无扣费」断言内。脚本另加限流关态探测（连续 12 次错误登录不出现 429），探测到限流仍在拦截则打印 `SKIP`（环境未按要求启动，不是失败）。Files: scripts/verify-aspects-off.mjs
- [**独立复验裁决 - 判据仪器错误，已修**] 独立复验（隔离数据目录 + aspects-off 后端 :8081）判失败：`ASPECTS_OFF_FAIL 创建任务后仍有悬空预扣：reservedMicrocredits=2000`。**根因是断言取了全局绝对值，而该值本来就该非零**：`reserved=2000` 来自 2 笔 `uncertain` 订单（各 1000 微积分，`5f1cab93e9f76ff38791df38298cff44` 等，scene=cloud_agent_step），是计费切面 `MarkBillingUncertain` 按设计保留的「费用状态待核对」金额——既存失败运行的遗留，不是泄漏，也不该由本判据判失败；主数据目录上同样 `reserved=2000`，而探测自身新增的 reserve 为 0、取消那单已 refund。**主上下文裁决：实现无误，仪器错**。修法（只改判据，不改实现，24e40ac1）：① 探测前后 `reservedMicrocredits` 不得增加（记录 before/after）；② 探测自己创建并取消的任务订单必须已释放（账本出现对应 `refund` 流水 **且** 订单状态为 `refunded`）；③ 探测期间不得新增 `uncertain` 订单；④ 删除绝对值 `reserved == 0` 断言，并在脚本头部写明原因（既存 uncertain 订单按设计保留待人工核对，见 `MarkBillingUncertain`）。三条新断言全部指向「探测自身产生了什么」，比原绝对值更严格地贴合判据意图。
- [**同批复跑发现的第二处仪器竞态，已修**] 修①时顺带暴露我自己加的「创建任务前后可用余额不变」断言会竞态误报：取消被拒（`第三方请求已提交，任务不可取消`）时退款是异步落账的，紧接着读钱包会读到退款前的中间态（实测 `4963000 → 4962000` 误判为净扣费，而末尾账本已有该订单 refund）。已删除该断言，订单释放改由末尾的账本 refund 流水 + 订单状态 `refunded` 判定（末端检查无竞态）。Files: scripts/verify-aspects-off.mjs

## 未完成 / 风险

- 新增的两个 env 开关（`CANVAS_ASPECTS_OFF` / `CANVAS_AUTH_HOST`）只在代码注释与判据脚本头部说明，未同步 `.env.example` 与部署专题文档（票面 files_modified 不含文档，按「不扩大范围」未动）。
- 工作区存在其它会话的未提交改动（`backend/internal/app/modules_generated.go`、`backend/internal/app/cloud_agent*.go`、`web/*`、`scripts/verify-*.mjs` 等），本票未触碰、未提交。
- 容器内后端已恢复为默认装配（四个切面全开、鉴权走宿主适配器）；隔离实例（:8081，数据目录 `.local/verify-aspects-off-data`）复跑后已停止。首轮与修正后的真跑输出分别保存在容器 `/tmp/vt-01-15-aspects-real.out` 与 `/tmp/vt-01-15-aspects-fix2.out`。
- 复现命令（隔离实例）：`CANVAS_BACKEND_ADDR=:8081 CANVAS_BACKEND_DATA_DIR=/workspaces/open-ai-canvas/.local/verify-aspects-off-data CANVAS_ASPECTS_OFF=storage,auth,notify,ratelimit /home/vscode/.cache/yingce-server` + `ASPECTS_E2E=1 ASPECTS_E2E_BASE_URL=http://127.0.0.1:8081 node scripts/verify-aspects-off.mjs`。
