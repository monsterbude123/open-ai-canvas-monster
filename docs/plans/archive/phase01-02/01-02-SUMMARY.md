---
phase: "01"
plan: "01-02"
status: complete
commits: 2
duration: "3h"
requirements-completed: [REQ-03]
batch: "01-02"
batch-check-rounds: 2
---

## One-liner
计费生命周期抽成可插拔切面:新增 `internal/billing`（Aspect 5 方法 / Repository 7 / ErrorJudge 注入式判定器 / Noop / Credit / Select），app 侧 coordinator 改为持有切面、5 个切面方法委托、4 个宿主内部订单能力不动，5 个薄委托改道切面对外签名不变；装配按「有无计费订单」逐次选实现，与迁移前 `orderID==""` 短路逐字等价。

## Accomplishments
- 计费从「横跨所有域的底座」降级为可插拔切面，形态确立为「接口 + Noop 默认实现 + 宿主装配点」（D-07/D-15），后续 01-03 鉴权、01-04 存储、01-05 部署档位照此复用
- `internal/billing` 与 app 无 import 依赖（架构门禁零违规），app 私有的 provider 错误类型判定经 `ErrorJudge` 注入，不让 billing 反向依赖 app
- 钱路径语义零变化：`BillingFailureRequiresReview` 五步判定顺序、`billingFailureUncertain` 八个文本标记与判定位置、errorText 脱敏三类替换 + 1000 截断、空订单短路，逐条对照迁移前后确认等价
- 定价倍率、注册赠金、邀请返利独立于切面获得机器判据（T3 断言 A 组 4 条 PASS）
- `internal/billing` 补 6 个单测，覆盖选型、无副作用、空订单短路、判定顺序、文本标记、脱敏

## Task Commits
- T1+T2+T3: 6ece3f35 feat(01-02): S1 切面机制 - 计费降级为可插拔切面(Noop 默认)
- 补登: e4ba33f7 fix(01-02): 补登 internal/billing 域 - 01-01 门禁注册表漏入提交

## Files
- created: backend/internal/billing/{billing,noop,credit}.go、backend/internal/billing/billing_test.go、backend/internal/service/aliases_billing.go、backend/internal/app/finance_billing_aspect_test.go
- modified: backend/internal/app/{task_billing,task_terminal,provider_errors,service,finance}.go、backend/internal/agent/architecture/baseline.json
- 本地工件(不入库): .planning/01-02-PLAN.md(清单同步)、.planning/domain-registry.md(61 域登记)

## 批级检查(整批一次)

- **批级检查命令**: go build ./... && go test -count=1 -v -run 'TestBilling|TestTask|TestFinance' ./internal/app/ ./internal/billing/
- **跑了几轮**: 2(第一轮跑完收集全部失败 → 一次性修完 → 第二轮复查)
- **这一轮修了什么**: (F1) 错误文本标记表在 app 与 billing 两处重复 → 收敛为 `internal/billing` 唯一一份，app 侧改薄封装（既有断言继续复用）；(F2) `baseline.json` 两处 evidence 指向已迁走的旧位置 → 改为新包实文件行号；(F3) `internal/billing` 缺单测 → 补 6 个。另修 `baseline.json` 未列入 files_modified 导致注册表漏入提交（见偏差区）

## Deviations from Plan
- [R4 - 装配口径] PLAN 写「newService 按 FeatureCredits=true→credit,false→Noop 装配」。实装改为**按有无计费订单逐次选实现**（`billing.Select`）。理由：`FeatureCredits` 是运行期开关（`feature_availability` 表每次现读），启动时装配会导致「关→开」后**已建订单永不结算/退款**（真金白银回归），且违反真相 2「行为与改动前完全一致」。改为按 D-07 原话「有计费场景触发切面逻辑，无计费场景走正常业务流程」，与迁移前 `orderID==""` 短路逐字等价。Files: app/service.go, app/task_billing.go, internal/billing/billing.go
- [R4 - 实现位置] PLAN 写「taskBillingCoordinator 整体搬为 credit.go 的实现」。实装为**接口下沉、实现留在 app**：coordinator 依赖 3 个 app 私有错误类型（`providerTaskTerminalError`/`providerHTTPError`/`routeDispatchUncertainError`），整体搬入会形成 app→billing→app 环。解法：`ErrorJudge` 注入式判定器，app 侧 `providerErrorJudge` 实现，billing 不认识 app 任何类型。Files: internal/billing/billing.go, app/task_billing.go
- [R2 - files 清单同步] PLAN 的 files_modified 漏 4 个实际必改文件（`provider_errors.go`、`baseline.json`、两个测试文件），按预审 W9「施工时同步 plan 级清单」补入。其中 `baseline.json` 漏项曾导致 01-01 门禁注册表未随首个提交入库（`internal/billing` 未被认领 → CI 上 `domains:uncovered:billing`），已由第二个提交补齐
- [R2 - 测试文件更名] PLAN 的 T3 文件名 `finance_price_tier_test.go` 已被既有测试占用（两个无关用例），覆盖会毁掉既有覆盖 → 另起 `finance_billing_aspect_test.go`
- 其余 None — 真相 1/2/3/4 均按图纸达成，方法签名与语义零改动

## Known Stubs

- backend/internal/app/task_billing.go:145 — `billingFailureUncertain` 在 app 侧保留同名薄封装（转发 `billing.FailureUncertainText`）：`agent_model_failure_test.go` / `provider_declarative_text_stream_test.go` 按名调用它，删掉会破坏整个 app 测试包编译。标记表已唯一化，不是两份实现
- backend/internal/app/task_terminal.go:33 — `taskTerminalBilling` 保留 4 方法窄接口（`task_terminal_test.go` 的 stub 只实现旧 4 方法 seam），并以 `var _ taskTerminalBilling = (billing.Aspect)(nil)` 编译期钉住切面覆盖度

## Deferred Issues

- 脱敏正则（URL / 网络操作前缀 / IPv4 三类 + 占位符）在 `internal/billing` 与 `internal/app/upstream_address_redaction.go` 各一份：本票为打破 app→billing 反向依赖不得不复制，语义已逐条对齐。根治办法是下沉到 `internal/kernel` 被两侧共用 —— 属 01-04 存储/通知切面形态复用时的清理项
- `docs/content/docs/backend/code-map.mdx` 未加 `internal/billing` 行：AGENTS.md 要求代码地图随模块变化同步，本票未改（文档同步归文档线）
- `internal/app/finance_billing_aspect_test.go` 的 B 组 2 条（注册赠金门控、返利不经切面）需真实 DB，本机无 gcc 被正确 skip；CI 有 cgo 会真跑
- 5 个既存 panic 用例（与本票零交集）未处理
- 仓库级 CRLF（`core.autocrlf=true`）：`gofmt -l` 列出全仓文件是检出噪音，本票文件已确认 CRLF 归一后 gofmt 干净

## Threat Flags

- 新增稳定门面导出 `service.BillingAspect`：对外暴露了切面接口类型，后续切面形态复用时该门面会继续扩大
- 新增 `internal/billing` 一级包：成为计费语义的唯一权威处（标记表、脱敏、判定顺序），后续改动需同时看 app 与 billing 两侧

## Issues Encountered

- Wave 3 集成验证叶子首次上报停在 parked（自建后台进程未收干净），经主上下文独立复核（build/vet/gofmt/三道测试门禁 + 三重失败集合对拍）确认结论成立，未采信其自述
- 子代理 Token Plan 配额在 01-02 期间中断过一次（Wave 1 执行者不可达），3 个方法的契约补齐由主上下文直接完成

## Next Phase Readiness

- 01-03（鉴权插件化）照本票形态复制：`internal/auth` 已是现成 seam（`auth.Host` + `nopHost`），只需把切面接口 + Noop 下沉到独立包，app 侧注入宿主语义。**关键教训**：切面实现若依赖宿主私有类型，必须走注入式判定器，不能整体搬家（会成环）
- 01-04（存储/通知切面）注意 `internal/kernel` 是当前唯一安全的公共依赖落点（billing 用了 `kernel.TruncateRunes`），脱敏正则应一并下沉，避免第三个包复制
- 计费口径已固化：切面选择依据是「有无计费订单」，不是 `FeatureCredits` 开关。后续任何按开关装配的改法都要先确认在途订单的结算路径
- 钱路径改动必须带失败集合对拍（本机 959 个 cgo 失败是基线，不是回归）

## Self-Check: PASSED
<!-- key files 在盘（internal/billing 4 文件 + app 6 文件 + 门面 + 测试 ✓）；commit 6ece3f35 与 e4ba33f7 均为当前分支祖先（git rev-list 实测 2）；提交态 build/vet/gofmt/三道测试门禁全绿 ✓ -->
