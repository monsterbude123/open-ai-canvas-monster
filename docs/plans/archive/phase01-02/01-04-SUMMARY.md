---
phase: "01"
plan: "01-04"
status: complete
commits: 1
duration: "2h"
requirements-completed: [REQ-02]
batch: "01-04"
batch-check-rounds: 2
---

## One-liner
核心与四个非叶子域经 `internal/hooks` 反向钩子解耦:四接口(AfterTask/PortraitReferenceValidator/WorkbenchTaskPreparer/TeamAuthorizer)+ `Registry`(nil 字段=该域关闭走 Noop),四处硬调用改经钩子且参数返回值逐字未变;pose_library/inspiration_feed 装配收拢为布尔开关(默认 true=现状)+ 15 处 nil 短路,startSiteTrafficCleanup 改经第五钩子。

## Accomplishments
- 核心文件零域直调:task_worker/provider/task_creation 不再硬引用 drama/ark/ecommerce/teams 实现,域实现在装配时注册(形态照 auth.Host,hooks 包零 app/service 依赖,架构门禁绿)
- 方舟素材授权校验 fail-closed:类型断言失败返回错误而非静默放行——静默放行等于绕过素材授权,是安全边界
- 叶子域可被关闭而不崩:两个 bridge 共 15 个委托方法加 nil 短路,`TestLeafDomainToggle` 4 用例断言关闭态逐方法返回值(非 doesNotThrow)
- 01-10(叶子域物理移出)铺平:开关关闭即不装配,物理搬走时无需再改核心

## Task Commits
- T1+T2+T3: ba592078 feat(01-04): S4+S5 叶子域开关与非叶子域接口化 - 反向钩子解耦核心与域

## Files
- created: backend/internal/hooks/{domain_hooks.go,domain_hooks_test.go}、backend/internal/app/{domain_hook_adapters.go,leaf_domain_toggle_test.go}
- modified: backend/internal/app/{service.go,task_worker.go,provider.go,task_creation.go,pose_library_bridge.go,inspiration_feed_bridge.go}、backend/internal/agent/architecture/baseline.json
- 本地工件(不入库): .planning/01-04-PLAN.md(files 清单同步)

## 批级检查(整批一次)

- **批级检查命令**: go build ./... && go test -count=1 -v ./internal/app/ -run 'TestPose|TestInspiration|TestArk|TestTeam|TestDrama|TestEcommerce'
- **跑了几轮**: 2(Wave1 落地后一轮 + T3 落地后一轮;每轮都做双向差分对拍)
- **这一轮修了什么**: (R1) nil-hooks 让字面量构造的 Service 走 Noop → 2 个电商用例在有 cgo 的 CI 上会红 → 加 `hooksRegistry()` 惰性默认注册表(照 `taskBilling()` 既有模式);修后 232 行 PASS/FAIL 全量 diff IDENTICAL

## Deviations from Plan
- [R4 - 契约设计] PLAN 写 `PortraitReferenceValidator` 校验方舟引用,但其参数 `canvasGenerationInput` 是 app 私有类型,hooks 包不能引用(门禁会拦)。实装用 `any` 承载 + app 侧适配器类型断言,断言失败 fail-closed 返回错误。Files: hooks/domain_hooks.go, app/domain_hook_adapters.go / Commit: ba592078
- [R1 - bug] Wave 1 落地后 `s.hooks` 为 nil 的字面量 Service(测试常用)全部走 Noop → 电商提示词改写与回执写入失效,2 个用例在有 cgo 环境会红。修法:`hooksRegistry()` 惰性回退 `defaultHooks()`(全域注册=既有行为),显式装配才表达关闭态。Files: app/service.go / Commit: ba592078
- [R4 - Noop 语义] 契约草案里 `noopWorkbench` 返回 `("", nil)` 会让 `task_creation.go:92` 的 `prompt == ""` 校验拒绝所有任务创建。执行者纠错为原样回传 prompt(与原 `prepareEcommerceWorkbenchTask` 对非电商任务的行为一致),批准。Files: hooks/domain_hooks.go
- [R2 - 第五钩子] PLAN 只列四个钩子,T3 的 `startSiteTrafficCleanup` 需要第五个 → 追加 `SiteTrafficCleaner` 接口与 `Registry.SiteTraffic` 字段(Wave 1 文件 append-only,已有四接口与字段零改动)。Files: hooks/domain_hooks.go, app/domain_hook_adapters.go
- [R2 - files 清单同步] PLAN files_modified 缺 5 个实际必改文件(domain_hooks_test.go、domain_hook_adapters.go、provider.go、leaf_domain_toggle_test.go、baseline.json),按预审 W9 同步
- 其余 None — Truth 1(关掉后 build/test 绿)与 Truth 2(域经钩子解耦)按图纸达成

## Known Stubs

None — 本票无占位实现。`hooksRegistry()` 的惰性回退是**兼容既有测试字面量**的设计(注释已写明 nil ≠ 关闭态),不是占位;关闭态靠显式装配表达。

## Deferred Issues

- 叶子域开关的默认值写死在 `newService`(true),未接 feature_availability 或部署档位——档位接线归 01-05(S6 Deploy 档位),本票只保证「可关闭」
- 四个非叶子域的适配器已注册但**未按 feature 开关动态选 Noop**:关闭域 feature 时核心仍会调域实现(行为与改动前一致)。票面明确「本票只解耦不裁剪,裁剪归 S6」,留 01-05
- `poseLibraryDomain()` / `inspirationFeedDomain()` 的惰性构造已移除(否则 nil 永远不等于关闭)——若其它代码依赖其惰性创建需回归,当前 build/test 全绿
- `docs/content/docs/backend/code-map.mdx` 未加 hooks 包行(文档同步归文档线)
- 167 条 cgo 既存失败 + 1 条既存 panic(`电商技能许可校验失败：xianyu110/ecommerce-image-skills`,栈在 ecommerceskills.loadManagedCatalog,不经钩子)与本票零交集

## Threat Flags

- `hooks.PortraitReferenceValidator` 用 `any` 承载 app 私有类型:适配器的类型断言是**安全边界**——若未来有人把断言失败改成 `return nil`,方舟素材授权校验会被静默绕过。已在代码注释标注 fail-closed 约束
- 新增 `internal/hooks` 一级包:成为核心→域反向依赖的唯一通道,后续域接入必须走它,不得在核心文件恢复直调

## Issues Encountered

- Wave 1 执行者主动纠正契约草案的 Noop 空串问题(会导致所有任务创建失败),体现叶子自查价值
- Wave 1 自建同口径基线(`git archive HEAD` 导出纯净副本)做双向差分,比主上下文预抓的基线更可靠——主上下文基线口径不匹配时被叶子识别并纠正
- 契约冲突(私有类型承载)在派活前由主上下文裁决,避免叶子踩坑

## Next Phase Readiness

- 01-05(S6 Deploy 档位)接线点已就位:`hooks.Registry` 的 nil 字段=域关闭、`poseLibraryEnabled`/`inspirationFeedEnabled` 开关、01-02 的 `billing.Select`、01-03 的 `AuthProvider`/widgets 投影——档位 profile 只需决定这些开关的取值
- 01-10(叶子域物理移出)前提已满足:开关关闭后 build/test 绿,搬走时删包 + 删装配分支即可
- 核心文件新增域直调会被 01-01 门禁拦(域包不得 import app/service),但**核心→域的反向直调门禁不覆盖**——靠本票的 hooks 约定与 code review 守,后续若要机器化可给 `internal/app` 加「禁止 import 域包」的门禁规则(01-01 的 CheckDomainImports 可扩展)

## Self-Check: PASSED
<!-- key files 在盘(hooks 2 + app 8 + baseline.json ✓);commit ba592078 是当前分支 HEAD(git rev-list 实测 1);提交态 build/vet/hooks 自测/架构门禁/TestLeafDomainToggle 4 用例全绿,167 条基线差分双向空 ✓ -->
