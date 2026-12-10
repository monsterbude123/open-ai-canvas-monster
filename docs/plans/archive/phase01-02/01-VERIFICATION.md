---
status: gaps_found
---

# 01 独立验证报告（mm-gsd-verify）

- 验证者：独立验证者（不读 SUMMARY 结论，只读票面判据 + 自跑命令 + 读源码）
- 分支：`feat/phase-01-modular-agent-runtime`，相对 `origin/main` 19 commit，122 文件 / +13468 −3469
- 工作区：验证前 `git status --short` 为空（干净）
- 环境：Windows amd64，`go1.26.4`，`CGO_ENABLED=0`（无 gcc，sqlite 驱动 stub）
- **status: `gaps_found`**（4 个 BLOCKER）

> 纪律说明：本报告所有 ✓ VERIFIED 都附具名测试退出码或 `file:line`。静态阅读得出的结构性结论标注为「结构证据」并说明它不等价于行为验证。未实测的因果一律标「推断」。

---

## 1. 逐票 verdict

| 票 | 判据达成 | verify 退出码 | wired | verdict |
| --- | --- | --- | --- | --- |
| 01-01 边界登记 | ✓ | 0 | ✓ | ⚠ PRESENT_BEHAVIOR_UNVERIFIED（自检数字错，见 G-01-1） |
| 01-02 计费切面 | ✓ | 0 | ✓ `Select` 生产被调 | ✓ VERIFIED（装配形态偏离票面，G-01-2） |
| 01-03 用户插件化+挂件 | ✓ | 0 | ✓ | ✓ VERIFIED |
| 01-04 反向钩子+叶子开关 | ✓ | 0 | ✓ 5/5 调用点改道 | ✓ VERIFIED（解耦达成；但被 01-05 漏gate，G-01-3） |
| 01-05 部署档位 | ✗ 部分 | 0 | ⚠ 后端✓ / hooks✗ / 前端 3/8 | ✗ FAILED（G-01-3 BLOCKER、G-01-4） |
| 01-06 契约层+API Key | ✓ | 0 | ✓ | ✓ VERIFIED（默认关闭成立） |
| 01-07 DSH adapter+MCP+profile | ✗ 部分 | 0 | ⚠ 单元层✓ / 端到端不存在 | ✗ FAILED（G-01-5 BLOCKER） |
| 01-08 进程治理+容器 | ⚠ 部分 | 0 | ✗ 容器 driver 零调用 | ⚠ PRESENT_BEHAVIOR_UNVERIFIED（G-01-6/7） |
| 01-09 团队模式+每任务配置+画布 | ⚠ 部分 | 0 | ⚠ REQ-08✓ / 团队✗ / policy✗ | ✗ FAILED（G-01-8 BLOCKER、G-01-9） |
| 01-10 叶子域移出 | ⚠ 部分 | 0 | ✓ 后端零残留 | ✗ FAILED（G-01-10 BLOCKER、G-01-11） |

### 01-01 边界登记（covers D-09/D-11/D-14, REQ-02/REQ-13）

- `go test -count=1 -run TestAgent ./internal/agent/architecture/` → `ok 2.298s`，**exit 0**
- `baseline.json`：`domains` **61 条**，`allowances` **0 条**（9→0 已兑现）
- 门禁规则实存：`ast.go:286 CheckDomainImports`、`ast.go:390 forbiddenDomainImport`、`ast.go:355` 只消费 `:domain_import:` 前缀豁免
- 违规夹具测试实存：`TestAgentDomainImportGateRejectsViolations`（01-01 Truth 1 的「故意违规夹具报红」有具名测试）
- `.planning/domain-registry.md` 存在，`kind:` 出现 63 次（票面判据 ≥30）
- ⚠ **自检数字与机器登记表不符**：registry「覆盖率自检」称「有效条目 60，与 baseline.json 的 domains 段 60 条一致」，实测 baseline 为 **61**；kind 分布实测 `core 24 / pluggable 15 / aspect 11 / interface-first 8 / leaf 3`，registry 称 `core 23 / aspect 11 / pluggable 15 / leaf 5 / interface-first 8`。→ G-01-1

### 01-02 计费切面（covers D-07/D-08/D-15, REQ-03）

**重点核项「`billing.Select` 是否真被调用」→ ✓ 是，生产路径实调。**

调用链（结构证据，逐跳 `file:line`）：
1. `billing/billing.go:56 func Select(credit Aspect, order Order) Aspect` —— `order.ID == ""` → `Noop{}`，否则 `credit`
2. `app/task_billing.go:50 aspectFor()` → `billing.Select(c.aspect, billing.Order{ID: orderID})`
3. `app/task_billing.go:77/81/85/89/140` —— 五个协调器方法**全部**经 `aspectFor`（MarkBillingRunning / SettleBilling / RefundBilling / MarkBillingUncertain / BillingFailureRequiresReview）
4. `app/service.go:254 billingAspectFor(orderID)` → `s.taskBilling().aspectFor(orderID)`
5. `app/finance.go:1093-1105` —— 五个薄委托改道 `s.billingAspectFor(orderID).Xxx`

具名测试：`go test -run 'TestSelect|TestNoop|TestCredit' ./internal/billing/` → `ok 0.399s` **exit 0**（6 个测试：SelectChoosesImplementationByOrderPresence / NoopIsSideEffectFree / CreditShortCircuitsEmptyOrderID / CreditBillingFailureRequiresReview / FailureUncertainTextMarkers / BillingErrorTextRedactsUpstreamAddress）
`go test -run TestPricingPolicyIndependentOfBillingAspect ./internal/app/` → `ok 3.173s` **exit 0**（Truth 3「定价/赠金/返利不受切面影响」有机器判据）

⚠ **装配形态偏离票面**：PLAN T2 action 写「newService 装配：FeatureCredits=true→credit 实现，false→Noop」。实际 `service.go:185` 无条件 `billing.NewCredit(...)`，选择发生在**每次调用**（按 orderID 有无），注释 `service.go:184` 与 `task_billing.go:47-48` 说明了理由（积分开关是运行期开关，中途打开时存量订单仍要结算）。
→ 语义等价**依赖一个前提**：FeatureCredits=false 时不建单（orderID 为空）。该前提由 `billing.go:39-48` 的注释承载，但我在本 phase 未找到**直接断言「credits 关闭 → 订单为 nil」的具名测试**。标 UNCERTAIN，不猜。→ G-01-2

### 01-03 用户插件化+挂件（covers D-09/D-13/D-15, REQ-12/REQ-02）

- `go test -run TestAuthProviderSubstitutable ./internal/app/` → `ok` **exit 0**
- `go test -run TestWidgetProjection ./internal/handler/` → `ok` **exit 0**
- `bun test test/widget-registry.test.ts` → 4 pass 0 fail；`bun run typecheck` → **exit 0**
- authProvider 可替换：`service.go:242 SetAuthProvider` + `service.go:210 authProviderFor()`（惰性回退默认实现）
- **单一事实源成立**：`app/widget_registry.go:26 ProjectWidgets(features platform.FeatureAvailability)` 由既有 feature flag 派生，未新增第二套开关存储
- 前端消费：`use-user-store.ts:88` `{...defaultWidgetAvailability, ...widgets}` —— 服务端投影覆写默认值；`useWidgets()`（:105）是唯一消费入口
- **反误报判定**：`defaultWidgetAvailability` 四键全 true 看似硬编码，但它是「旧后端无 widgets 字段」的降级默认值，会被真实 `/features` 响应覆写 → **不是 STUB**
- ✓ VERIFIED

### 01-04 反向钩子+叶子开关（covers D-09/D-14, REQ-02）

**重点核项「5 个钩子是否真 wired」→ ✓ 5/5 全接。**

| 钩子 | 接口定义 | 调用点（已改道） | 适配器 |
| --- | --- | --- | --- |
| AfterTaskHook | `hooks/domain_hooks.go:12` | `app/task_worker.go:97` | `dramaAfterTaskHook` |
| PortraitReferenceValidator | `domain_hooks.go:21` | `app/provider.go:261` | `arkPortraitHook` |
| WorkbenchTaskPreparer | `domain_hooks.go:26` | `app/task_creation.go:51` | `ecommerceWorkbenchHook` |
| TeamAuthorizer | `domain_hooks.go:31` | `app/task_worker.go:211` | `teamAuthorizerHook` |
| SiteTrafficCleaner | `domain_hooks.go:36` | `app/task_worker.go:53` | `siteTrafficCleanerHook` |

- **零残留直调**：`rg "wakeDramaAfterTask|validateArkPortraitReferences|prepareEcommerceWorkbenchTask|authorizeQueuedTeamTask|startSiteTrafficCleanup"` 在非测试码中只剩 ①适配器方法体（`domain_hook_adapters.go:19/32/39/46/53`）②方法定义本身（`drama_orchestrator.go:58` 等）——**核心文件已无域直调**
- 编译期断言实存：`domain_hook_adapters.go:57-62` 五个 `var _ hooks.X = adapter{}`
- nil 安全 + Noop 语义有测试：`TestDomainHooks*` 5 个测试，`go test -run TestDomainHooks ./internal/hooks/` → `ok 0.902s` **exit 0**
- `noopWorkbench` 刻意原样回传 prompt（`domain_hooks.go:99-110` 注释说明返回空串会让所有任务创建失败）——设计正确，非偷懒
- ✓ VERIFIED（作为「解耦」判据成立）

### 01-05 部署档位（covers D-10/D-16, REQ-11/REQ-02）

`go test -run TestModuleAssembly ./internal/app/` → `ok 3.183s` **exit 0**

**后端三个装配点确实 gated（我先前用 `EnabledModules` grep 误判为未接，改用 `ModuleEnabled` 复核后确认已接）：**
- 路由：`handler/api.go:74/84/93/101/109/117` —— 6 个按域分组函数各一个 `if !app.ModuleEnabled(key) { return }`
- Worker：`app/service.go:270/275/278` —— ecommerce / ark / drama 三个 worker 启动被守卫
- 播种：`cmd/server/main.go:97/114/121/128` —— 电商知识三处 + 创建台目录一处
- `TestModuleAssemblyRouteGroupsGuarded` / `WorkerStartGuarded` / `SeedingGuarded` 用 go/ast 读源码断言守卫存在（`module_assembly_test.go:15-24` 诚实说明「worker 未启动时 GoLoop 一律返回 false，无法行为侧观测」→ 故用 AST 断言，判据形态可接受）

**✗ 但 hooks 路径完全未 gate —— 这是本票的实质缺口：**
`service.go:231-239 defaultHooks()` **无条件**注册全部 5 个域适配器；`newService:205` 直接调它；`hooksRegistry():223-228` 的 nil 回退也调它。**全仓无一处 `ModuleEnabled` 出现在 hooks 路径上。**

personal 档位（`deploy/profiles/personal.json` 八域全 false）下的实际后果（结构证据）：

| 被关域 | 路由 | Worker | 播种 | **钩子仍执行** |
| --- | --- | --- | --- | --- |
| drama | 关 | 关 | — | `task_worker.go:97` 每个终态任务仍调 `wakeDramaAfterTask` |
| ecommerce | 关 | 关 | 关 | `task_creation.go:51` 仍调 `prepareEcommerceWorkbenchTask` |
| teams | 关 | — | — | `task_worker.go:211` 仍调 `authorizeQueuedTeamTask` |
| ark | 关 | 关 | — | `provider.go:261` 仍调 `validateArkPortraitReferences` |
| traffic | 关 | — | — | `task_worker.go:53` 仍启动 `startSiteTrafficCleanup` 循环 |

→ 直接违反 REQ-11「未选中的模块在运行时不被装配与加载」。→ **G-01-3 BLOCKER**

**✗ 前端 8 个 flag 只有 3 个真被用：**
```
__M_DRAMA__ 4  __M_ECOMMERCE__ 5  __M_WORKBENCH__ 5
__M_TEAMS__ 0  __M_TRAFFIC__ 0  __M_ARK__ 0  __M_POSELIB__ 0  __M_INSPIRATION__ 0
```
`vite.config.ts:29-36` 定义了全部 8 个 define，但 `src/` 下 teams/traffic/ark/poselib/inspiration **零引用**。已 gate 的 3 个形态正确（`workspace-route-modules.ts:17/18/24` 用 `...(__M_X__ ? {...} : {})` **省略 key 而非置 null**，符合票面 F5 要求）。→ **G-01-4 WARNING**

⚠ 诚实边界：**personal 档位的实际构建我没有跑**——`go run ./cmd/deploy-profile -profile personal` 会改写 `modules_generated.go`（= 改被验环境），违反 verifier 不改码约束。因此「dist 中被关域 chunk 为零」这条判据**未执行验证**；静态阅读结论是它对 5 个域必然失败。标 UNCERTAIN（执行侧）。

### 01-06 契约层+API Key（covers D-01/D-03/D-04/D-16, REQ-04/06/09）

- `go test -run TestContract ./internal/agent/contract/` → `ok 0.366s` **exit 0**（7 测试：EventKindVocabulary / JSONRoundTrip / FenceMonotonicAndRejectsStale / FenceConcurrentNext / VersionAndAdapter / ProjectFallback / DescriptorAndHandleShape）
- 契约层**真被接**：`rg -ln "agent/contract"` → `internal/agent/runtime/runtime.go`、`internal/agent/dramagon/policy/policy.go`（+ policy_test.go）
- `go test -run TestAPIKeyAuth ./internal/app/` → `ok 3.164s` **exit 0**
- Dramagon 骨架：`node --test backend/internal/agent/dramagon/*.test.mjs` 全绿（见 §6 合计 39 pass）

**重点核项「API Key 默认关闭是否真生效」→ ✓ 生效（结构证据，四层）：**
1. `app/apikey_auth.go:45-48` 注释 + `APIKeyAuthSetting.Enabled` 零值 false：「Enabled 与 Channels 缺省都是关闭，因此未配置时 Bearer 头不生效」
2. `apikey_auth.go:116` `verifyAPIKeyInSetting` 首行 `if !setting.Enabled` 早退
3. `apikey_auth.go:154` `apiKeyAuthChannelEnabled` 首行 `if !setting.Enabled` 返回 false
4. `handler/auth.go:695` `if !svc.APIKeyAuthChannelEnabled(channelID)` —— **在读 Bearer 之前**就拦（:690 注释说明「先看有没有 Bearer 头再读配置：只带 cookie 的请求不增加任何数据库读取」）

**密钥安全（AGENTS.md 红线）逐条：**
- 不明文落库：`apikey_auth.go:38 KeyHash` + `:54 APIKeyHash = hashToken`（sha256+hex，与 session token 同先例）✓
- 不进 URL：`handler/auth.go:708-712 bearerCredential` 从 `Authorization` 头取，非 query ✓
- 时序安全：`:127 subtle.ConstantTimeCompare` ✓
- 签发不等于开通道：`:192` 注释「签发不会打开通道，Enabled 与 Channels 仍需单独配置」，`IssueAPIKey` 只置 grant 级 `Enabled: true` ✓
- ⚠ **日志面未穷尽核**：我读过的 apikey_auth.go / handler/auth.go 中未见 rawKey 落日志，但未做全仓日志调用点穷举。标 **UNCERTAIN**（不猜），列入人工项。

### 01-07 DSH adapter+MCP+profile（covers D-02/D-03/D-04, REQ-06/08）

- `dsh.mjs` 229 行，`TRANSLATORS` 声明式翻译表（:28-66），spawn 形态 `["--profile", profile, "--json", task]`（:136）
- `mcp-server.mjs` 317 行；`node --test` 合计 **39 pass / 0 fail**
- `deploy/dsh/profile-yingce/` 存在（cordis.patch.yml + package.json）
- **✗ 翻译表从未对真实 DSH 校验过**：`dsh.mjs:5` 自述「本机 dsh 0.1.5-rc.1 的 headless 应用不认 `--json`（`error: unknown option '--json'`）」。所有 DSH 测试用注入的假 spawn（`dsh.mjs:109` 「测试用假 spawn，不真跑 dsh」）。TRANSLATORS 覆盖 `session/thinking/text/tool_call/tool_result/final/error/bridge_error/approval_wait` 九类，其字段名与取值全部来自**读 DSH 源码推导**（`domain-registry.md:113` 指向 `<workspace>/GitHub/deepseek-ai/deepseek-harness` 的 `lib/json-stream-*.js` 等）。
- **✗ 票面的端到端验收测试在仓库中不存在**：`rg -n "go:build.*e2e"` 全仓**零命中**；`rg "TestDSHMinimalLoop"` **零命中**。票面「本票 done 的最终判据」引用了一个从未写出的测试。
- 该缺口**已被自述披露**（`domain-registry.md:119-120`：「翻译表**未实测**…端到端判据（`go test -tags e2e -run TestDSHMinimalLoop`）未执行」）——披露诚实，但**不改变票面 done 判据未达成**这一事实。
- → **G-01-5 BLOCKER**
- INFO：`domain-registry.md:119` 写 dsh `0.1.5-rc.2`，`dsh.mjs:5` 写 `0.1.5-rc.1` —— 同一事实两处不一致。

### 01-08 进程治理+容器（covers D-06/D-12/D-17, REQ-05）

`go test -run TestSupervisor ./internal/agent/dramagon/` → `ok 6.283s` **exit 0**（11 测试）
`go test -run TestContainerDriver ./internal/agent/dramagon/` → `ok 0.564s` **exit 0**（12 测试）

三条不变量都有具名测试：
- 「PID 不是身份」→ `TestSupervisorKillTreeRefusesMismatchedIdentity`
- 「读失败≠死」→ `TestSupervisorReadFailureIsNotDeath`
- 「杀前确认 / 无孤儿」→ `TestSupervisorTerminateKillsWholeTree`、`TestSupervisorNoLeftoverProcesses`
- 截断标记 → `TestSupervisorOutputSinkMarksTruncation`
- 阶梯常量与总预算 → `TestSupervisorLadderConstantsAndBudget`
- 终止控制器 → `TestSupervisorTerminationControllerRunsStepOnce` / `GivesUpAfterTwoAttempts`

**⚠ POSIX 路径未被编译（结构证据，非推断）：**
```
process_identity_windows.go  //go:build windows
process_identity_posix.go    //go:build linux || darwin
process_identity_linux.go    //go:build linux
```
本机 Windows → **只有 `_windows.go` 进编译树**。`syscall.Kill(-pgid)` + `Setpgid` 那条 POSIX 实现**在本机既未编译也未测试**；上面 11 个绿色测试覆盖的是 Windows `taskkill /t /f` 路径。→ **G-01-7 WARNING**（`STATE.md` 已列为已知未验证项，与我实测一致）
`-race` 未跑（`CGO_ENABLED=0` 无 gcc）。

**✗ 容器 driver 零生产调用者：**
`rg "ContainerDriver|NewDockerDriver|containerDocker" internal --glob '!*_test.go'` → 只命中 `container_driver.go`（接口定义 :20）、`container_docker.go`（`:43` 类型 / `:50` 编译期断言 / `:53` 构造器）**自身的定义**。**没有任何生产代码构造或调用它。**
且 Node 侧 `execution` 字段**只校验不派发**：`adapters/registry.mjs:25 EXECUTIONS = ["local","container"]`、`:75-77` 校验 container 必须声明 `run`、`:81/:93` 归一化；但 `runtime.mjs:153` 直接 `adapter.run(request, emitProjected)`，**从不读 `adapter.execution`**。
→ 声明 `execution: "container"` 的 adapter 会被静默地按 local 执行。容器执行路径**声明 + 单元测试齐备，但不可达**。→ **G-01-6 WARNING**
（票面 T3 done 写「执行位可选切换，local 默认不回归」——字面达成；但 Truth 4「容器内进程退出无僵尸」目前只是**未被使用组件**的属性。）

### 01-09 团队模式+每任务配置+画布（covers D-05/D-13/D-16/D-18, REQ-07/08/09/10/01）

**REQ-08 每任务配置 → ✓ VERIFIED（真接线）：**
- `app/cloud_agent.go:67-69` run 创建请求含 `RunConfig *CloudAgentRunConfig`
- `app/cloud_agent.go:411-419` 缺省（nil）时早退，注释「缺省时行为与今天完全一致」
- `app/cloud_agent_pi_request.go:63-76` 实际消费（「9. 解析任务级执行配置（REQ-08）」）
- `app/cloud_agent_pi_request.go:216` `modelOverride` 来自 `RunConfig.Model`，任务级覆盖 modelID
- `dramagon/task_config.go:29 Validate(allowedWorkspaceRoots)` —— workspace 走**白名单根目录**校验（`:115 workspaceWithinRoots`、`:151 hasParentSegment`），未开放任意宿主路径 ✓
- 具名测试：`go test -run TestRunConfigResolve ./internal/app/` → `ok 3.199s` **exit 0**
- 前端：`bun test test/agent-run-config.test.ts` 6 pass（含「自动态不传 runConfig：请求体不含该键，且与既有请求体逐字节一致」）；`bun run typecheck` **exit 0**

**重点核项「`Member` 不直连是结构保证还是只靠测试断言」→ 是结构保证（不只是断言）：**
- `team.go:41-44` `Member` 字段**全是 string**（`Adapter string` 是名字，不是实例/句柄）
- `team.go:131-134` `Team` 持有 `mailbox *Mailbox` + `members map[string]Member`（**值类型，无指针/句柄**）
- `team.go:6-10` 显式声明三条不变量：①Team 只持纯数据元数据，不持 adapter 实例 ②唯一出站通道是 `mailbox.Post`，无第二处跨成员调用点 ③**不提供「直接驱动某个成员」的执行入口**，成员只能靠 `mailbox.Wait` 取消息
- 配套测试：`TestMailboxTeamMembersCommunicateOnlyViaMailbox`、`TestMailboxTeamMembersHoldNoCrossReferences`
- → 成员**在类型层面无法**持有另一个成员的引用，这是编译期结构保证 ✓

**mailbox 共享 batch / 三值结果 → ✓ 真实现（具名测试）：**
- 共享 batch：`TestMailboxSharedBatchWakesAllWaiters`、`TestMailboxNoDuplicateDeliveryAndReplayFlag`（replayed 标记）
- 三值结果：`TestMailboxWaitTimesOut`（timed_out）、`TestMailboxWaitCancelledByContext` / `ByClose`（cancelled）、`TestMailboxSingleWaiterDelivery`（wake）
- 并发：`TestMailboxConcurrentPostAndWait`
- `go test -run TestMailbox ./internal/agent/dramagon/` → `ok 0.839s` **exit 0**（含 5 个 Team 测试）
- ⚠ 票面 batch_verify 写 `-run "TestMailbox|TestTeam|TestRunConfig"`——**`TestTeam` 匹配不到任何测试**（`go test -run TestTeam` → `ok ... [no tests to run]`）。团队测试实际叫 `TestMailboxTeam*`。判据写法有误，但因 `TestMailbox` 前缀覆盖，测试确实跑到了。

**✗ 但团队模式零生产调用者 —— REQ-07 未作为产品能力交付：**
`rg -n "dramagon\.(Team|Mailbox|NewTeam|NewMailbox|Member)" . --glob '*.go'` → **零命中**（全仓，非测试码）。
`NewTeam`（`team.go:142`）、`NewMailbox`（`mailbox.go:129`）**只有定义，无任何调用点**。
→ Team/Mailbox 是一个**测试完备但未接入任何产品路径的独立库**。REQ-07「支持一个场景内多 Agent、多模型协作的团队模式」目前**不可从任何用户入口触达**。→ **G-01-8 BLOCKER**

**policy 层（审查修复 commit `1703ffe3`）→ 只有接口，零实现零消费：**
`rg -ln "dramagon/policy"` → **零命中**（连自己的 test 都在同包内无需 import）。
`policy.go:1-13` 自述：「本包只立**边界与合同**，不搬既有实现——…把它们迁进本包是动核心装配链路的独立重构，留后续票。」
→ 声明诚实，但 REQ-09 的「policy 层」目前是**纯合同声明**。→ **G-01-9 WARNING**
另：`policy.go:12` 提到 `console/` 层，但 `dramagon/` 下**只有 `adapters/` 和 `policy/` 两个子目录**——console 层职责（supervisor/mailbox/team/task_config/container）平铺在包根。「D-02 四层结构」是命名约定，非目录结构（INFO）。

### 01-10 叶子域移出（covers D-09/D-14, REQ-02）

- ✓ `ls backend/internal/poselibrary backend/internal/inspirations` → **No such file or directory**（两包不在文件系统）
- ✓ `go build ./...` → **exit 0**
- ✓ `go test -run TestLeafDomainToggle ./internal/app/` → `ok 3.134s` **exit 0**
- ✓ `baseline.json` domains 段已同步：`git show 8e778b48:...baseline.json | rg -c "poselibrary|inspiration"` = **2**；HEAD = **0**（rg -c exit 1 = 无匹配）→ 61 条 domains 中已无这两域
- ✓ `backend/internal/_detached/README.md` 存在且 **README-only**（`ls -la` 只有一个 README.md，无 `.go`）→ 对 go toolchain 不可见，符合票面约定
- ✓ 后端零残留引用：`rg "internal/poselibrary|internal/inspirations" backend --glob '*.go'` 只命中 `leaf_domain_toggle_test.go:41`（测试自己断言 README 提到这两个路径）
- ✓ 账本未动（票面「避免删任何表或迁移」）：`migrations.go` 未在 diff 中

**✗ 但前端成了孤儿 —— 默认 `full` 档位下会产生 404：**
后端路由已彻底移除：`rg "pose-library|poseLibrary|inspiration|Inspiration" backend/internal/handler/api.go` → **零命中**。
前端却仍然完整保留并**注册了路由**：
- `web/src/router.tsx:64` `const PoseLibraryAdminPage = lazyAdminPage(() => import("@/pages/admin/pose-library/pose-library-page"))`
- `web/src/router.tsx:357` `{ path: "pose-library", element: <PoseLibraryAdminPage /> }` —— **路由仍注册**
- `web/src/pages/admin/pose-library/pose-library-page.tsx` **存在**
- `web/src/services/api/pose-library.ts` **9 个 HTTP 调用**指向 `/pose-library/poses`、`/pose-library/use`、`/admin/pose-library/items|import|sync|bulk` 等**已不存在的端点**
- `web/src/services/api/inspiration-feed.ts` **3 个调用**指向 `/public/inspirations/feed`、`/admin/settings/inspiration-feed[/sync]`
- `web/src/pages/inspirations/` 4 个文件仍在
→ 当前提交的 `full` 档位（默认）下，管理员打开 `/admin/pose-library` 会得到一个对已删端点发请求的页面。**这是 01-10 引入的、发生在默认档位的功能破坏**，比 personal 档位的前端漏 gate 更严重。→ **G-01-10 BLOCKER**

**✗ 文档漂移：** `docs/content/docs/backend/code-map.mdx:230` 与 `:334` 仍把 `internal/poselibrary/`（含 `importer.go`/`sync.go`/`files.go`/`catalog.go`/`admin.go`）与 `app/pose_library_bridge.go` 描述为现存代码。该文件**在本次 diff 中被改过**（`git diff --name-only` 含 code-map.mdx），但这两行未同步。违反 AGENTS.md §9「功能、代码地图…维护在 code-map.mdx」。→ **G-01-11 WARNING**

---

## 2. REQ 逐条 verdict（13 条）

| REQ | 认领票 | verdict | 证据 |
| --- | --- | --- | --- |
| REQ-01 DSH 源码入本地知识库 | 01-09 | ⚠ PRESENT_BEHAVIOR_UNVERIFIED | `domain-registry.md:109-121` 声明为**本地工件不入库**（`<workspace>/GitHub/deepseek-ai/deepseek-harness`、`<workspace>/GitHub/stablyai/orca` + 两仓索引）。**仓库内无法验证**，标 UNCERTAIN，不猜 |
| REQ-02 核心收敛为任务+资产管理 | 01-01/03/04/05/10 | ⚠ 部分 | 叶子域物理移出 ✓（两包不在编译树 + baseline 同步）；但前端孤儿（G-01-10）+ hooks 未 gate（G-01-3）使「可插拔面」未真正闭合 |
| REQ-03 全局 AOP 切面化 | 01-02 | ⚠ 部分 | 计费切面完整 ✓（Select 生产实调 + 6 测试）。但「存储、鉴权、通知、限流等其余适配类场景复用同一模式」**未落地**：`rg -ln "Noop" backend/internal --glob '!*_test.go'` 只命中 `billing/`、`hooks/`、`app/`；`auth/host.go:17` 与 `platform/host.go:14` 的 `Host` 是**本 phase 之前就存在**的 seam，非本次切面化产物。存储/通知/限流无 Noop 切面 |
| REQ-04 后端 Go + 单一桥 | 01-06 | ✓ VERIFIED | 契约层 7 测试 + `runtime.go` 消费 contract；桥不承担业务语义（治理层 `cloud_agent_pi_bridge.go` 零改动） |
| REQ-05 进程管理复用成熟实现 | 01-08 | ⚠ 部分 | Windows 路径 11 测试 ✓；POSIX 路径**本机未编译**（build tag 排除，G-01-7）；容器 driver 未接线（G-01-6） |
| REQ-06 统一运行时契约 + DSH 初始核心 | 01-06/07 | ⚠ 部分 | 契约层 ✓ VERIFIED；DSH adapter 存在且过单元/契约测试，但**翻译表从未对真实 DSH 校验**、端到端测试不存在（G-01-5） |
| REQ-07 多 Agent 团队模式 | 01-09 | ✗ FAILED（产品能力） | Team/Mailbox 库测试完备（共享 batch + 三值结果 + 结构级不直连），但**零生产调用者**，不可从任何用户入口触达（G-01-8） |
| REQ-08 每任务指定 Agent/模型/工作空间 | 01-07/09 | ✓ VERIFIED | `cloud_agent.go:67-69` → `:411-419` → `cloud_agent_pi_request.go:63-76` + `:216 modelOverride`；workspace 白名单校验；`TestRunConfigResolve` exit 0 + 前端 6 测试 |
| REQ-09 自研 Dramagon Runtime + 操作台 | 01-06/09 | ⚠ 部分 | contract ✓ / adapters ✓ / supervisor ✓；**policy 层只有接口零实现零消费**（G-01-9）；**「操作台」未交付**——`rg "操作台\|console\|Console" .planning/01-09-SUMMARY.md` 零命中，且 `dramagon/` 下无 `console/` 目录 |
| REQ-10 前端画布底层接入 + 按项目切运行时 | 01-09 | ✓ VERIFIED | `canvas-cloud-agent-panel.tsx` + `services/api/agent.ts` run 配置字段；`test/agent-run-config.test.ts` 6 pass；typecheck exit 0 |
| REQ-11 Deploy 档位统一模块开关 | 01-05 | ✗ FAILED | 后端路由/worker/播种 ✓ gated；但 **hooks 路径 5 个被关域仍执行**（G-01-3 BLOCKER）+ **前端 5/8 flag 零引用**（G-01-4）→ 「未选中的模块在运行时不被装配与加载」不成立 |
| REQ-12 积分等横切能力做成可摘挂件 | 01-03 | ✓ VERIFIED | `ProjectWidgets` 由 feature flag 派生（单一事实源）；前端 `useWidgets()` 唯一入口；账本路径未动（`Wallet`/`RedeemCredits` 仍走 `RequireFeature(FeatureCredits)`） |
| REQ-13 最小改动达成 | 01-01 | ✓ VERIFIED | commit `cbe96435` 记录 jscpd 4 clone → 0 clone；`22e60337` 记录回归差分 968 vs 969 零新增；`cbe96435` 记录 1040=1040 零新增。审查修复删死接口/合并 DTO/清 allowance 均在 diff 中可见 |

**孤儿需求：无。** 13 条全部被至少一张票的 `covers` 认领（01-01:REQ-02/13；01-02:REQ-03；01-03:REQ-12/02；01-04:REQ-02；01-05:REQ-11/02；01-06:REQ-04/06/09；01-07:REQ-06/08；01-08:REQ-05；01-09:REQ-07/08/09/10/01；01-10:REQ-02）。

---

## 3. truths 表

| # | 结论 | 态 | 证据 |
| --- | --- | --- | --- |
| T1 | 域包禁 import app/service 门禁存在且对违规夹具报红 | ✓ VERIFIED | `go test -run TestAgent ./internal/agent/architecture/` exit 0；`ast.go:286/390`；`TestAgentDomainImportGateRejectsViolations` |
| T2 | baseline.json 每域有归属条目 | ✓ VERIFIED | 61 条 domains，kind 分布 `core 24/pluggable 15/aspect 11/interface-first 8/leaf 3` |
| T3 | allowances 9→0 已清零 | ✓ VERIFIED | `"allowances": []`；python 解析 `allowances: 0` |
| T4 | `billing.Select` 生产路径被调用（非仅定义） | ✓ VERIFIED | `task_billing.go:50` ← `service.go:254` ← `finance.go:1093-1105`；5 个协调器方法全经 `aspectFor` |
| T5 | FeatureCredits=false 时订单为 nil（Select 走 Noop 的前提） | ? UNCERTAIN | 代码注释承载（`billing.go:39-48`），**未找到直接断言该前提的具名测试** |
| T6 | 定价/赠金/返利不受切面影响（D-08） | ✓ VERIFIED | `TestPricingPolicyIndependentOfBillingAspect` exit 0 |
| T7 | authProvider 可整体替换且 handler 零改动 | ✓ VERIFIED | `TestAuthProviderSubstitutable` exit 0；`service.go:210/242` |
| T8 | 挂件显隐单一事实源（前后端同源） | ✓ VERIFIED | `widget_registry.go:26` 由 FeatureAvailability 派生；`use-user-store.ts:88` 服务端覆写默认；`TestWidgetProjection` exit 0 |
| T9 | 前端 `defaultWidgetAvailability` 全 true 不是 stub | ✓ VERIFIED（反误报） | 文档化的旧后端降级默认，被 `/features` 真实投影覆写 |
| T10 | 5 个反向钩子全部 wired（注册 + 调用点改道） | ✓ VERIFIED | 5 个调用点 `provider.go:261`/`task_creation.go:51`/`task_worker.go:53,97,211`；`domain_hook_adapters.go:57-62` 编译期断言；核心零域直调 |
| T11 | 钩子注册表**未**被 ModuleEnabled gate | ✓ VERIFIED（结构） | `service.go:231-239` 无条件注册 5 个；全仓 hooks 路径零 `ModuleEnabled` |
| T12 | 后端路由/worker/播种按档位 gate | ✓ VERIFIED | `api.go:74/84/93/101/109/117`；`service.go:270/275/278`；`main.go:97/114/121/128`；`TestModuleAssembly` exit 0 |
| T13 | 前端 5/8 模块 flag 零引用 | ✓ VERIFIED | 逐 flag 计数：`__M_TEAMS__/TRAFFIC/ARK/POSELIB/INSPIRATION` = 0 |
| T14 | personal 档位构建后被关域 chunk 为零 | ? UNCERTAIN（未执行） | 需改写 `modules_generated.go` 才能构建 personal，违反 verifier 不改码约束；静态阅读结论为对 5 域必然失败 |
| T15 | API Key 通道默认关闭、未配置时 Bearer 不生效 | ✓ VERIFIED（结构，四层） | `apikey_auth.go:45-48/116/154` + `handler/auth.go:695` |
| T16 | API Key 不明文落库、不进 URL、时序安全 | ✓ VERIFIED | `:38 KeyHash`、`:54 hashToken`、`:127 ConstantTimeCompare`、`handler/auth.go:708-712` 取 header |
| T17 | API Key 不进日志 | ? UNCERTAIN | 读过的两个文件未见 rawKey 落日志，但未穷举全仓日志调用点 → 列入人工项 |
| T18 | 契约层有 Go 权威类型 + 共享测试 + 被 runtime 消费 | ✓ VERIFIED | 7 测试 exit 0；`rg -ln agent/contract` → `runtime/runtime.go` |
| T19 | Dramagon 骨架能回 `settled`/`runtime_error` | ✓ VERIFIED | `node --test` 39 pass / 0 fail |
| T20 | DSH 翻译表基于源码推导、**从未对真实 DSH 实测** | ✓ VERIFIED（缺口成立） | `dsh.mjs:5` 自述本机 dsh 无 `--json`；`dsh.mjs:109` 测试用假 spawn；`domain-registry.md:119-120` 自述 |
| T21 | 票面端到端测试 `TestDSHMinimalLoop` **不存在** | ✓ VERIFIED（缺口成立） | `rg "go:build.*e2e"` 全仓零命中；`rg TestDSHMinimalLoop` 零命中 |
| T22 | supervisor 三条不变量有机器判据 | ✓ VERIFIED | 11 测试 exit 0，含 KillTreeRefusesMismatchedIdentity / ReadFailureIsNotDeath / NoLeftoverProcesses |
| T23 | POSIX 进程治理路径在本机未编译未测试 | ✓ VERIFIED（缺口成立） | `//go:build linux \|\| darwin` / `//go:build linux` 排除 |
| T24 | 容器 driver 零生产调用者 | ✓ VERIFIED（缺口成立） | `rg` 只命中自身定义；`runtime.mjs:153` 不读 `adapter.execution` |
| T25 | `Member` 不直连是**结构保证**而非仅测试断言 | ✓ VERIFIED | `team.go:41-44` 全 string 字段；`:131-134` 值类型 map；`:6-10` 无「直接驱动成员」入口 |
| T26 | mailbox 共享 batch + 三值结果真实现 | ✓ VERIFIED | `TestMailboxSharedBatchWakesAllWaiters` / `NoDuplicateDeliveryAndReplayFlag` / `WaitTimesOut` / `WaitCancelledByContext` / `ByClose` |
| T27 | Team/Mailbox 零生产调用者 | ✓ VERIFIED（缺口成立） | `rg "dramagon\.(Team\|Mailbox\|NewTeam\|NewMailbox\|Member)"` 全仓零命中 |
| T28 | **S6** Deploy 档位：personal 产物不含被关域域入口 | ⚠ PRESENT_BEHAVIOR_UNVERIFIED | `verify-deploy-profile-chunks.mjs` → `DEPLOY_CHUNKS_BLOCKED_CORE_DEPS 真FAIL=0（域专属缺席 25）CORE_DEPS=57`；真 FAIL 由 01-19 清零，57 条核心→被关域静态依赖未接口化 → G-01-12 |
| T29 | **S8** MVP：真实渠道跑通一次任务 + 计费切面入账 + 工具回执 | ✓ VERIFIED | `verify-agent-bridge-e2e.mjs` → `S8_OK spentCredits=0.002 toolReceipts=1 assistantTexts=2`；桥回调 `/model` + `/tool` 生产路径，Go 模型步为文本唯一权威来源 |
| T30 | **S13** 两 Agent 经 mailbox 协作 + 画布可选执行 Agent 发起 | ✓ VERIFIED（runtime 切换子项 ⚠） | `verify-team-mailbox-e2e.mjs` → `S13_PARTIAL pass=3/3 board=1 messages=8 parkedWaiters=0 collaboration=ok canvasInitiation=ok`；runtime 切换子项 blocked（注册表仅 dramagon 一个 key）→ phase 02 REQ-14 |
| T31 | **S14** 操作台（console）+ policy 三接口被宿主消费 | ✓ VERIFIED | `verify-console-policy.mjs` → `CONSOLE_POLICY_OK pass=3/3 verdict=accepted verdictEvents=1`；budget/routing/facade 生产接线由 01-22 收口（守卫测试三条「移除即红」） |
| T32 | **S15** 切面化收口：四切面关停后主流程无报错 + auth.Host 第二实现 | ✓ VERIFIED | `verify-aspects-off.mjs` → `ASPECTS_OFF_OK reservedNotIncreased=true probeOrderReleased=true newUncertainOrders=0`；`CANVAS_AUTH_HOST=direct` 实测登录/管理员接口/建任务 code=0 |
| T33 | **S17** pi 四能力替代：续跑 / 审批恢复 / 压缩 / 插话 | ✓ VERIFIED | `verify-dramagon-pi-parity.mjs` → `DRAMAGON_PI_PARITY_OK pass=3/3`；压缩请求带第一轮历史（真解析 sessionJSONL）、审批后恢复 completed、插话标记进入后续请求 |
| T34 | **S18** DSH 真实链路：DSH 事件 + 计费订单 + MCP 工具回执 | ✓ VERIFIED | `verify-dsh-e2e.mjs` → `DSH_E2E_OK dsh=0.2.2-rc.5 pass=3/3 mcpCalls=1 mcpReceipts=1`；TRANSLATORS 九类事件实测字段名与翻译表一致（表未改） |
| T28 | REQ-08 每任务配置真接线 | ✓ VERIFIED | `cloud_agent.go:67-69/411-419` → `cloud_agent_pi_request.go:63-76/216`；`TestRunConfigResolve` exit 0 |
| T29 | policy 层零实现零消费 | ✓ VERIFIED（缺口成立） | `rg -ln dramagon/policy` 零命中；`policy.go:4-7` 自述只立合同 |
| T30 | 两叶子包不在编译树 | ✓ VERIFIED | `ls` → No such file；`go build ./...` exit 0 |
| T31 | baseline.json domains 段随搬移同步删除 | ✓ VERIFIED | 01-01 commit 处 2 处匹配 → HEAD 0 处 |
| T32 | `_detached` 为 README-only、对 toolchain 不可见 | ✓ VERIFIED | `ls -la` 仅 README.md |
| T33 | 后端零残留引用 | ✓ VERIFIED | `rg` 仅命中测试自身断言 |
| T34 | **前端 pose-library 路由仍注册且指向已删端点** | ✓ VERIFIED（缺口成立） | `router.tsx:64/357` + 页面存在 + `pose-library.ts` 9 调用；`api.go` 零 pose/inspiration 路由 |
| T35 | code-map.mdx 仍把已删包记为现存 | ✓ VERIFIED（缺口成立） | `code-map.mdx:230/334` |
| T36 | 全仓 build 通过 | ✓ VERIFIED | `go build ./...` exit 0 |
| T37 | 前端 typecheck 通过 | ✓ VERIFIED | `bun run typecheck` exit 0 |
| T38 | 变更文件无 TBD/FIXME/XXX 债务标记 | ✓ VERIFIED | 对 diff 内全部 `.go/.ts/.tsx/.mjs` 扫描，零命中 |
| T39 | `generation.BillingHooks` 死接口已删 | ✓ VERIFIED | commit `cbe96435`：`generation/deps.go` −13 行，移除死接口 + `Deps.Billing` |
| T40 | 重复 DTO 已合并为类型别名 | ✓ VERIFIED | commit `22e60337`：`cloudAgentPiProcessRequest` → `agentruntime.ProcessRequest` 别名 |
| T41 | registry 自检数字与 baseline.json 不符 | ✓ VERIFIED（缺口成立） | 自检称 60==60；实测 baseline 61；core 23 vs 24、leaf 5 vs 3 |
| T42 | `TestTeam` 匹配不到任何测试（票面 verify 写法有误） | ✓ VERIFIED | `go test -run TestTeam` → `ok ... [no tests to run]`；实际名为 `TestMailboxTeam*` |

---

## 4. 工件三层 + 数据流追踪

| 工件 | exists | substantive | wired | 判定 |
| --- | --- | --- | --- | --- |
| `internal/billing`（Aspect/Noop/Credit/Select） | ✓ | ✓ 4 文件 | ✓ `Select` 生产实调 | **SOLID** |
| `internal/hooks/domain_hooks.go` | ✓ | ✓ 5 接口 + 5 Noop | ✓ 5/5 调用点改道 | **SOLID** |
| `agent/contract` | ✓ | ✓ 7 测试 | ✓ `runtime.go` 消费 | **SOLID** |
| `dramagon/runtime.mjs` | ✓ | ✓ 174 行 | ✓ `runtime.go` 拉起 | **SOLID** |
| `dramagon/adapters/dsh.mjs` | ✓ | ✓ 229 行 + TRANSLATORS | ⚠ 注册进 registry，但**从未对真实 DSH 跑过** | **HOLLOW_PROP（翻译表）** |
| `dramagon/mcp-server.mjs` | ✓ | ✓ 317 行 | ⚠ profile 引用；真实 DSH 未连 | PRESENT_BEHAVIOR_UNVERIFIED |
| `dramagon/supervisor.go` + `process_identity*` | ✓ | ✓ 11 测试 | ⚠ 仅 Windows 路径进编译树 | **Windows SOLID / POSIX UNVERIFIED** |
| `dramagon/container_driver.go` + `container_docker.go` | ✓ | ✓ 12 测试 | ✗ **零生产调用者** | **DEAD（声明+测试齐备但不可达）** |
| `adapters/registry.mjs` `execution` 字段 | ✓ | ✓ 校验逻辑 | ✗ **`runtime.mjs` 从不读它派发** | **DEAD（只校验不生效）** |
| `dramagon/mailbox.go` + `team.go` | ✓ | ✓ 361+345 行 + 11 测试 | ✗ **零生产调用者** | **DEAD（库完备但不可达）** |
| `dramagon/policy/policy.go` | ✓ | ⚠ 只有接口 | ✗ **零 importer** | **CONTRACT_ONLY（自述诚实）** |
| `dramagon/task_config.go` | ✓ | ✓ 158 行 | ✓ `ResolveRunConfig` 消费 | **SOLID** |
| `app/modules_generated.go` | ✓ | ✓ 8 key | ⚠ 后端 3 装配点✓ / hooks✗ | **PARTIAL** |
| `web/.../deploy-modules.generated.ts` | ✓ | ✓ 8 key | ⚠ **仅 3 key 被引用** | **PARTIAL** |
| `app/widget_registry.go` + `web/lib/widget-registry.ts` | ✓ | ✓ | ✓ 前后端同源 | **SOLID** |
| `deploy/profiles/*.json` + `cmd/deploy-profile` | ✓ | ✓ | ✓ 生成器幂等（票面 verify） | **SOLID** |
| `deploy/dsh/profile-yingce/` | ✓ | ✓ | ? 未与真实 DSH 连 | PRESENT_BEHAVIOR_UNVERIFIED |
| `web/services/api/pose-library.ts` + `inspiration-feed.ts` | ✓ | ✓ 12 个调用 | ✗ **后端端点已全删** | **ORPHAN（调用已不存在的 API）** |
| `web/pages/admin/pose-library/` + `pages/inspirations/` | ✓ | ✓ | ✗ 路由仍注册但后端已删 | **ORPHAN** |

**数据流追踪（渲染/输出值回溯真实数据源）**
- 挂件显隐：UI → `useWidgets()` → `use-user-store.widgets` ← `setFeatures(features, widgets)` ← `/features` 响应 `widgets` 投影 ← `ProjectWidgets(platform.FeatureAvailability)` ← 既有 feature flag。**链终于真实数据源，非硬编码** ✓（`defaultWidgetAvailability` 只是缺字段时的降级，会被覆写）
- 任务级模型：面板选择器 → `agent.ts` runConfig → `CloudAgentRunConfig` → `ResolveRunConfig` → `dramagon.RunConfig` → `cloud_agent_pi_request.go:216 modelOverride` → 实际 modelID。**链完整** ✓
- 计费动作：`finance.go` 薄委托 → `billingAspectFor(orderID)` → `aspectFor` → `billing.Select` → `Credit`/`Noop` → `repository`。**链完整，Noop 是真实分支而非占位** ✓
- DSH 事件：`dsh --json` NDJSON → `TRANSLATORS` → contract 事件 → Go 治理层。**链的输入端从未有真实数据**（假 spawn）→ **HOLLOW_PROP**（翻译表的值域基于源码推导）
- 容器执行：adapter `execution: "container"` → **链在 `runtime.mjs:153` 断开**（不读 execution）→ **HOLLOW_PROP**

---

## 5. 行为抽查（探针在自己的进程里跑；产物仅建在系统 Temp 前缀 `mm-gsd-probe-*`）

本轮**未创建任何探针文件**——所有抽查都是对仓库既有具名测试的独立重跑（不改被验环境）。以下 4 个单命令行为每个 <10 秒：

| # | 行为 | 命令 | 结果 |
| --- | --- | --- | --- |
| P1 | 域包禁 import 门禁对违规夹具报红 | `go test -count=1 -run TestAgent ./internal/agent/architecture/` | **exit 0**，`ok 2.298s` |
| P2 | 计费切面按订单有无选实现（Noop 无副作用） | `go test -count=1 -run 'TestSelect\|TestNoop\|TestCredit' ./internal/billing/` | **exit 0**，`ok 0.399s`（6 测试） |
| P3 | 5 个钩子的 Noop 契约与注册语义 | `go test -count=1 -run TestDomainHooks ./internal/hooks/` | **exit 0**，`ok 0.902s`（5 测试） |
| P4 | 档位常量表 + 三装配点守卫（AST 断言） | `go test -count=1 -run TestModuleAssembly ./internal/app/` | **exit 0**，`ok 3.183s` |

补充：进程治理（`TestSupervisor` 6.283s，11 测试）、容器 driver（12 测试）、mailbox+team（`TestMailbox` 0.839s）、契约层（7 测试）、`TestLeafDomainToggle`、`TestPricingPolicyIndependentOfBillingAspect`、`TestAuthProviderSubstitutable`、`TestWidgetProjection`、`TestAPIKeyAuth`、`TestRunConfigResolve` 全部 **exit 0**；`node --test` dramagon **39 pass / 0 fail**；`bun test` 前端 **10 pass / 0 fail**；`bun run typecheck` **exit 0**；`go build ./...` **exit 0**。

**未跑全量测试**（按约束「全量至多跑一次」+ 本机约 1040 既存失败属环境限制）。因此**本报告不主张「无回归」**——回归判断需失败集合差分，而 commit message 中的差分数字（`cbe96435` 1040=1040、`22e60337` 968 vs 969）是**执行 agent 自述**，我未独立复现，标 **声称**。

---

## 6. gap 清单

| 编号 | 票 | 判据 | 证据 | severity |
| --- | --- | --- | --- | --- |
| **G-01-1** | 01-01 | registry「覆盖率自检」声称与 baseline.json 一致 | 自检称「有效条目 60，与 baseline.json 的 domains 段 60 条一致」；实测 baseline **61** 条，kind 分布 `core 24/pluggable 15/aspect 11/interface-first 8/leaf 3` vs 自检 `core 23/aspect 11/pluggable 15/leaf 5/interface-first 8`（`python` 解析 baseline.json） | WARNING |
| **G-01-2** | 01-02 | T2「newService 装配：FeatureCredits=true→credit，false→Noop」 | 实际 `service.go:185` 无条件 `NewCredit`，改由 `task_billing.go:50` 按 orderID 逐次 `Select`。语义等价依赖「credits 关→订单 nil」，该前提**无具名测试直接断言** | INFO |
| **G-01-3** | 01-05 / 01-04 | REQ-11「未选中的模块在运行时不被装配与加载」；01-05 Truth 1 | `service.go:231-239 defaultHooks()` 无条件注册 5 个域适配器，hooks 路径全仓零 `ModuleEnabled`。personal 档位下 drama/ecommerce/teams/ark/traffic 五个被关域的钩子体**仍执行**（`task_worker.go:53/97/211`、`provider.go:261`、`task_creation.go:51`）。其中 `startSiteTrafficCleanup` 会启动常驻清理循环 | **BLOCKER** |
| **G-01-4** | 01-05 | T3「personal 产物中被关域 chunk 为零」 | 8 个 flag 中 `__M_TEAMS__/__M_TRAFFIC__/__M_ARK__/__M_POSELIB__/__M_INSPIRATION__` 在 `src/` 下**零引用**（`vite.config.ts:29-36` 定义了但无人用）。已 gate 的 3 个形态正确 | WARNING |
| **G-01-5** | 01-07 | 端到端验收「`go test -tags e2e -run TestDSHMinimalLoop`」 | 该测试**在仓库中不存在**（`rg "go:build.*e2e"` 零命中；`rg TestDSHMinimalLoop` 零命中）。且 `dsh.mjs:5` 自述本机 dsh 无 `--json`，TRANSLATORS 九类事件的字段名/取值**全部来自源码推导**，测试全用假 spawn（`dsh.mjs:109`）。缺口已被 `domain-registry.md:119-120` 诚实披露，但不改变 done 判据未达成 | **BLOCKER** |
| **G-01-6** | 01-08 | T2/T3「driver 可创建/暂停/恢复/销毁 CLI 容器」「执行位可选切换」 | Go 侧 `ContainerDriver`/`DockerDriver`/`NewDockerDriver` **零生产调用者**（rg 只命中自身定义）。Node 侧 `registry.mjs` 校验 `execution: "container"` 但 `runtime.mjs:153` 直接 `adapter.run()`，**从不读 `adapter.execution`** → 声明 container 的 adapter 会被静默按 local 执行 | WARNING |
| **G-01-7** | 01-08 | Truth 1/2（进程组整树终止、PID 复用不误杀） | `process_identity_posix.go` 带 `//go:build linux \|\| darwin`、`_linux.go` 带 `//go:build linux` → 本机 Windows **未编译未测试**；11 个绿色 supervisor 测试覆盖的是 Windows `taskkill /t /f` 路径。`-race` 未跑（`CGO_ENABLED=0`）。与 `STATE.md` 已知未验证清单一致 | WARNING |
| **G-01-8** | 01-09 | REQ-07「支持一个场景内多 Agent、多模型协作的团队模式」 | `rg "dramagon\.(Team\|Mailbox\|NewTeam\|NewMailbox\|Member)"` 全仓**零命中** → `NewTeam`（`team.go:142`）、`NewMailbox`（`mailbox.go:129`）只有定义无调用点。库本身质量高（共享 batch ✓、三值结果 ✓、结构级不直连 ✓、11 测试 ✓），但**不可从任何用户入口触达** | **BLOCKER** |
| **G-01-9** | 01-09 | REQ-09「自研 Dramagon Agent Runtime，包含统一的上层运行规范与操作台」 | `policy.go` 只有接口、`rg -ln dramagon/policy` **零 importer**（自述 `policy.go:4-7`「只立边界与合同，不搬既有实现，留后续票」）。**「操作台」未交付**：`rg "操作台\|console\|Console" 01-09-SUMMARY.md` 零命中，`dramagon/` 下无 `console/` 目录（`policy.go:12` 引用的 console 层职责平铺在包根） | WARNING |
| **G-01-10** | 01-10 | Truth 2「零残留」；REQ-02 叶子域整体搬走 | 后端路由已全删（`api.go` 零 pose/inspiration 命中），但前端 `router.tsx:64/357` **仍注册 `/admin/pose-library` 路由**、页面存在、`pose-library.ts` 有 **9 个调用**指向已删端点、`inspiration-feed.ts` 有 **3 个**。→ **默认 `full` 档位下**管理员打开该页即 404。这是发生在默认配置的功能破坏 | **BLOCKER** |
| **G-01-11** | 01-10 | AGENTS.md §9「代码地图维护在 code-map.mdx」 | `docs/content/docs/backend/code-map.mdx:230` 与 `:334` 仍把 `internal/poselibrary/`（列了 `importer.go`/`sync.go`/`files.go`/`catalog.go`/`admin.go`）与 `app/pose_library_bridge.go` 记为现存代码。该文件在本次 diff 中被改过但这两行未同步 | WARNING |

**合计：4 BLOCKER / 6 WARNING / 1 INFO**

---

## 7. 债务标记

对 diff 内全部 `.go` / `.ts` / `.tsx` / `.mjs` 文件扫描 `TBD|FIXME|XXX` → **零命中**。无阻断级债务标记。

相关但非债务标记的**自述延后项**（已带说明，非裸标记）：
- `policy.go:4-7` —— 策略层实现迁移「留后续票」（有理由）
- `cbe96435` commit message —— `generation.Deps` 另 4 个端口（Media/Progress/Channel/Persist）同样零使用，「登记待独立票」（有理由，但**死代码仍在树中**）
- `container_driver.go` / `registry.mjs` —— 无 TODO 标记，但功能不可达（已记为 G-01-6）

---

## 8. 人工项清单（机器验不了，恒发）

| # | 测什么 | 期望什么 | 怎么算过 |
| --- | --- | --- | --- |
| H1 | **DSH 端到端最小链路**（01-07 的存在理由） | Go 发起 run → Dramagon adapter 拉起 `dsh --profile yingce --json` → 模型流量经影策系统渠道代理（计费切面产生订单）→ 工具经影策 MCP server 执行 → 事件回灌 → 任务终态正常 | 前置：dsh ≥0.2.2-rc.5 + Node ≥24 + Linux/devcontainer。收到 DSH assistant 消息事件 **且** 计费切面产生一条订单 **且** 工具调用有执行回执。**必须逐条核对 `TRANSLATORS` 九类事件的真实字段名与取值**（当前表基于源码推导） |
| H2 | **personal 档位真实构建** | `go run ./cmd/deploy-profile -profile personal` 后 `go build ./...` + `bun run build`；`ls web/dist/assets \| grep -ciE '^ecommerce'` == 0 | 被关 8 域的 chunk 数为 0；`full` 档位 chunk 数与改动前一致。**我未执行**（会改写 `modules_generated.go`）。静态结论：teams/traffic/ark/poselib/inspiration 5 域必然仍存在（G-01-4） |
| H3 | **personal 档位下被关域是否真不执行** | 启动 personal 构建的后端，观察日志：无短剧唤醒、无电商提示词改写、无团队授权、无方舟素材校验、无站点流量清理循环 | 五个钩子体均无执行痕迹。**当前代码结构上必然失败**（G-01-3），此项是修复后的验收手段 |
| H4 | **POSIX 进程治理 + `-race`** | Linux/devcontainer 内跑 `go test -race -count=1 ./internal/agent/dramagon/`；kill 一个 run 后 `ps` 确认无孤儿；PID 复用场景不误杀 | 11 个 supervisor 测试在 POSIX 路径下全绿 + `-race` 无数据竞争报告；`TestSupervisorTerminateKillsWholeTree` / `NoLeftoverProcesses` 在 Linux 通过 |
| H5 | **容器 driver 真实 docker 生命周期** | 真实 docker 环境跑 create→suspend→resume→destroy 五操作；容器内进程退出后 `docker ps -a` 无僵尸 | 五操作幂等（重复 destroy 吞 not_found）；容器带 `--init`；无僵尸。**当前 driver 无生产调用者**（G-01-6），需先接线 |
| H6 | **团队模式真实双 Agent 协作** | manager + worker（不同 CLI/模型）经 mailbox 完成一个真实任务 | 两 Agent 协作成功、消息无重复投递、等待无泄漏。**当前不可达**（G-01-8），需先接线 |
| H7 | **API Key 真实代理调用 + 日志泄漏检查** | 用 `Authorization: Bearer yck-...` 打系统渠道代理；开启/关闭通道两种配置各一次；随后检查后端日志、错误上报、任务正文 | 开启时 Bearer 生效并映射到正确用户、限流生效；关闭时 Bearer 无效（等同现状）；**日志/错误/URL/任务正文中不出现 Key 明文或 hash**。我未穷举日志调用点（T17 UNCERTAIN） |
| H8 | **视觉：孤儿页面行为**（G-01-10） | 管理员打开 `/admin/pose-library`；灵感入口在 sidebar 的显隐 | 期望：要么页面不注册/隐藏，要么后端端点恢复。**当前预期是 404**——需确认产品决策（彻底移除前端 vs 恢复后端） |
| H9 | **视觉：画布 Agent 面板 runtime 选择器** | 打开画布 Agent 面板，检查「自动」默认态与展开态；明暗两种主题 | 默认「自动」时请求体不含 `runConfig` 键（已有测试覆盖）；选中后恰好等于所选对象；两主题下控件状态与焦点可见 |
| H10 | **视觉：四个挂件显隐** | 关闭 credits / tasks / inspirations / announcements 对应 feature 后刷新 | 四个挂件在 top-bar / sidebar / 横幅处同步消失；后端钱包与计费路径仍正常（REQ-12「摘展示不摘账本」） |
| H11 | **错误文案** | 触发 API Key 无效、团队授权失效、方舟素材越权三类错误 | 用户可见文案不含上游地址/Key；方舟素材校验失败必须拒绝而非静默放行（`domain_hook_adapters.go:27-31` fail-closed 已实现，需行为确认） |
| H12 | **性能体感** | 本 phase 未提出性能指标；如需，测任务创建路径在 hooks 间接化后的开销 | 无基线可对照——本 phase 未声明性能目标，**不作为通过条件** |

---

## 9. status

**`gaps_found`**

判定理由：
1. **gap 清单非空**（11 条，含 4 个 BLOCKER）→ 不可能是 `passed`
2. 人工区非空（12 项）→ 即使 gap 清零也只能是 `human_needed`
3. 4 个 BLOCKER 均由**结构证据 + 具名命令**支撑，非推测：
   - G-01-3：`defaultHooks()` 源码无条件注册 + hooks 路径零 `ModuleEnabled`
   - G-01-5：`rg` 全仓零 `go:build e2e` / 零 `TestDSHMinimalLoop`
   - G-01-8：`rg` 全仓零 `dramagon.Team|Mailbox|NewTeam|NewMailbox` 引用
   - G-01-10：`router.tsx:357` 路由仍注册 + `api.go` 零对应路由

**已达成且值得记录的正面结论（不因 gap 抹杀）：**
- 01-02 计费切面是**真接线**：`billing.Select` 在生产路径被逐次调用（5 个协调器方法 + 5 个 finance 薄委托全经 `aspectFor`），非「只定义了」
- 01-04 反向钩子 **5/5 全部 wired**，核心文件零域直调，解耦干净
- 01-06 API Key **默认关闭成立**（四层早退），密钥 hash 存储 + 时序安全比较 + 走 header 不走 URL
- 01-09 REQ-08 每任务配置**真接线**到 `cloud_agent_pi_request.go`，workspace 有白名单校验
- 01-09 团队「成员不直连」是**结构保证**（Member 全 string 字段 + 无驱动入口），不只靠测试断言
- 01-10 两叶子包**确实不在编译树**，baseline.json domains 段**已同步删除**，`_detached` README-only
- 01-01 allowances **9→0 已兑现**，domains 61 条，违规夹具门禁测试实存
- 全 diff **零 TBD/FIXME/XXX**；`go build ./...` / `bun run typecheck` / 全部具名测试 / node 39 测试 / 前端 10 测试 **全绿**
- 三个自述缺口（DSH 未实测、POSIX 未验、团队/policy 延后）在 `domain-registry.md` 与 `STATE.md` 中**披露诚实**，与我的独立实测一致

**未独立复现的声称（不转述为事实）：** commit message 中的回归差分数字（`cbe96435` 1040=1040、`22e60337` 968 vs 969）、jscpd clone 计数、`TestPricingPolicyIndependentOfBillingAspect` 之外的「三条路径在 credits 关闭下跑通」全量行为、REQ-01 的本地知识库工件存在性（仓库外）。

---

## gap 闭环记录（2026-12-05，修复波次 e398e70f + 后续 commit）

一轮修复全部 gap，统一重验一次（Go 7 包 ok / node 43 测试 41 pass + 2 env skip + 0 fail /
前端 typecheck + agent-run-config 6/6 + jscpd 0 clone / 门禁绿 / 工作区干净）：

- G-01-3 BLOCKER: **resolved** — defaultHooks 五域钩子按 ModuleEnabled 门控；
  新增 TestModuleAssemblyHooksFollowModuleFlags 双向断言（全关全 nil / 全开全注册）。
  附注：生效判据依赖签入的档位为 full；personal 构建下被关域钩子不注册（REQ-11 兑现）。
- G-01-5 BLOCKER: **resolved** — minimal_loop_e2e_test.mjs（环境门 YINGCE_DSH_E2E，
  gate off 有注入式真断言、gate on 真拉起骨架含 ENOENT 用例）+
  minimal_loop_e2e_test.go（go:build e2e，TestDSHMinimalLoop，票面命令可解析可执行：
  gate off 时 SkeletonSettledLoop 真拉起骨架回 settled）。真实模型流量链路仍需渠道与密钥（人工项）。
- G-01-8 BLOCKER: **resolved（按 CONTEXT deferred 裁定改判 Deferred Follow-Up）** —
  mailbox 编排能力交付即票面 done（CONTEXT deferred 原文：「团队模式的 UI；
  mailbox 编排能力在 01-09 交付」）；生产入口与 UI 属 deferred 清单。
  team.go 已写明范围裁定与未来接线点（RunConfig 团队字段或独立编排 handler）。
- G-01-10 BLOCKER: **resolved** — 前端孤儿清扫 8 删 12 改（admin 路由注册、pose-library
  API 9 调用、inspiration-feed API 4 调用、画布姿势库弹窗、admin 页、灵感上新管理行、
  canvas 工具链 pose 定义、封装测试）；灵感大厅保留静态目录路径；
  `rg 'pose-library|poseLibrary' web/src` 与 `rg 'inspiration-feed|inspirationFeed' web/src` 归零。
- G-01-6 WARNING: **resolved** — runtime.mjs 对 execution=container 响亮报错
  （runtime_error，run 未被调用有断言）；可注入化 refactor（createRuntimeHost 工厂），
  进程形态行为逐字不变（40 测试零回归）。
- G-01-1 WARNING: **resolved** — domain-registry.md 自检数字修正（条目 63 / 有效 61 =
  baseline 61），补 policy 条目。
- G-01-11 WARNING: **resolved** — code-map 画布姿势库行与 poselibrary 包行标记已移出。
- G-01-4 WARNING: **处置（记录非修复）** — 五个零引用 flag 保留（生成器 8 key 契约），
  vite.config 注明消费现状（三层并存：构建期 gate 已覆盖 drama/ecommerce/workbench，
  其余五域入口由运行期功能开关控制；构建期 gate 待各域前端消费点补齐）。
- G-01-2 INFO: 保持（INFO 不触发修订）。
- G-01-7 WARNING: **Deferred（环境）** — POSIX 路径与 -race 需 Linux/macOS + C 工具链。

重验结论：4 BLOCKER 全部 resolved；修复波次 1 轮完成（≤2 预算内）。
剩余为 Deferred Follow-Ups（环境类 + 后续票类）与人工项清单，不生成新修复计划。

---

## 重验记录（2026-12-05 第二轮）

- 验证者：独立验收 Judge（冷上下文，不读 SUMMARY 结论；每条 verdict 自取证据）
- 分支 `feat/phase-01-modular-agent-runtime` @ `b4a83fda`，工作区干净；第二波 11 票（01-13~01-21，缺 01-12 编号）已落地
- 方法与证据来源标注：**「实测」**= 本轮 Judge 在宿主机亲跑的命令/测试（`go test` 具名用例、`rg` 结构核验、`ls`/`python` 工件核验）；**「转述」**= 主上下文 2026-12-05 实测的判据脚本输出（上游模型端点在节流，本机按纪律不复跑打模型的脚本；脚本判据口径已逐个核对原文，见各条标注）
- 本轮 Judge 亲跑全绿的具名测试：`TestModuleAssemblyHooksFollowModuleFlags`、`TestConsole|TestAssembler|TestAcceptance|TestRecovery`（console+policy 两包）、`TestMailboxTeam|TestRunTeam`、architecture 全包、`TestCloudAgentPolicyVerdict*`、`TestRunConfigResolve|TestAPIKeyAuth`、`TestCloudAgentActionContract*`（S19 兜底三条）、前端 `widget-registry + agent-run-config`（9 pass / 0 fail）

### REQ 重判表（13 条）

| REQ | verdict | 证据（本轮） |
| --- | --- | --- |
| REQ-01 DSH 源码入本地知识库 | ✓ VERIFIED | **实测**：`D:\workspace\GitHub\deepseek-ai\deepseek-harness\package.json` 与 `D:\workspace\GitHub\stablyai\orca\AGENTS.md` 存在；`D:\workspace\github-kownledge-helper\manifest.json` 同时含 `deepseek-ai/deepseek-harness` 与 `stablyai/orca` 条目。消费证据：D-02/D-05/D-12 决策与 supervisor 常量即取自两仓模式（上轮 UNCERTAIN 因只在仓内找，本轮直接核到本地文件系统） |
| REQ-02 核心收敛为任务+资产 | ⚠ PRESENT_BEHAVIOR_UNVERIFIED（后端闭合 / 前端未闭合） | **实测**：baseline.json 61 域五类归属（core 24/pluggable 15/aspect 11/interface-first 8/leaf 3）；叶子域后端零残留（上轮已验，未回归）。**未闭合**：前端 57 条「核心源码静态 import 被关域模块」（01-16 实测分解 drama 24/teams 14/ark 10/traffic 7/ecommerce 1 = 56，第二波后复测 57）→ DEPLOY_CHUNKS_BLOCKED_CORE_DEPS（转述，判据口径亲核）。REQ-02 原文「有跨域耦合的域先接口化再降级」对这 57 条未达成 → **G-01-12**（需接口化后续票） |
| REQ-03 全局 AOP 切面化 | ✓ VERIFIED | **实测**：四切面实装且接线——`storage_adapters.go:35`（storageAspectFor）、`notify_aspect.go:91-92`（applyNotifyAspect ← service.go:227）、鉴权 `service.go:153-155`（CANVAS_AUTH_HOST）+ `auth/host.go:99`（Direct 第二实现）、限流切面测试在；计费切面上轮已验未回归。切面关闭语义：aspect off 断言子测试**实测过**（`TestAuthHostAspect` 仅 `secret_wire_format_shared` 子测试因 Windows `dir.Sync()`（settings.go:503，上游 #688 既存代码）Access denied——环境问题非本 phase 引入，Linux 容器内可过）。行为证据：ASPECTS_OFF_OK（转述，脚本口径亲核） |
| REQ-04 Go + 单一桥 | ✓ VERIFIED | 上轮证据未回归：契约层被 `runtime.go` 与 policy 消费；S8_OK（转述：spentCredits>0、工具回执、assistant 文本，桥回调 /model+/tool 生产路径） |
| REQ-05 进程管理用成熟实现 | ⚠ PRESENT_BEHAVIOR_UNVERIFIED | **实测**：supervisor 库 + 不变量清单 + 测试在（上轮 11+12 测试）；但 `NewSupervisor` 生产调用者只有 console facade（`console.go:73`），而 console 包**零 importer**；生产 spawn 走 `runtime.go:156` 裸 `exec.CommandContext`（D-01「治理层零改动」的既定决策）；CLI 子进程管理是 `dsh.mjs:295-296` SIGTERM→2s→SIGKILL 简单阶梯。容器 driver 仍无生产调用者（runtime.mjs:241-242 已改响亮报错，G-01-6 修复**实测核实**）；POSIX 路径仍未编译（G-01-7 deferred）。唤醒复用既有队列 ✓ |
| REQ-06 统一契约 + DSH 初始核心 | ✓ VERIFIED（附注） | 契约层 ✓（上轮）；**DSH 翻译表已对真实 DSH 实测**：verify-dsh-e2e.mjs（H1 判据）`DSH_E2E_OK pass=3/3`（转述：真链路 0.2.2-rc.5，含 MCP 工具回执与 TRANSLATORS 九类实测字段名对账；主上下文复验 2/3 系上游 429，判据以 3/3 为准）。上轮 G-01-5 的缺口（e2e 测试不存在）已闭合：`minimal_loop_e2e_test.go` 带 `//go:build e2e` + TestDSHMinimalLoop **实测存在**。附注：`runtimeRegistry` 仅 dramagon 一个 key（`runtime.go:99-104`），「其余运行时接入」的切换行为不可演示（同 S13 not_applicable；第二 runtime 属新范围/deferred） |
| REQ-07 团队模式 | ✓ VERIFIED | **实测**：生产分叉真接线——`cloud_agent_pi_coordinator.go:34` 在 `startCloudAgentPi` 首行调 `startCloudAgentTeamRun`（`cloud_agent_team.go:66`），内部 `NewMailbox`/`NewTeam`/`RunTeam`（:146-170），成员执行复用既有 run 链路（:52-54/:233-259，幂等键派生 :328-331）；具名测试 `TestMailboxTeam|TestRunTeam` **实测 exit 0**。行为证据：S13_PARTIAL pass=3/3（协作+画布发起成立；转述，脚本断言亲核：board 派发/回报、去重、parkedWaiters==0）。上轮 G-01-8 的「零生产调用者」**已闭合**。多厂商 CLI 聚合：注册表机制在，当前 DSH 一个（其余 deferred） |
| REQ-08 每任务指定 Agent/模型/工作空间 | ✓ VERIFIED | **实测**：`TestRunConfigResolve` exit 0（本轮复跑）；前端 `agent.ts:167-189` runConfig 四键 + `executionAgentRunConfig`；01-14 后模型覆盖改经 policy Assembler 应用（`cloud_agent_pi_request.go:102` ← `cloud_agent_policy.go:236-249`） |
| REQ-09 Dramagon Runtime（规范+操作台+切换） | ⚠ PRESENT_BEHAVIOR_UNVERIFIED | 已 VERIFIED：contract（运行规范）consumed；**policy 三实现被宿主三消费点真实消费**（**实测**：`cloud_agent_pi_request.go:102` 装配 / `cloud_agent_pi_coordinator.go:209,214` 失败收尾 / `:609` 完成收尾；`TestCloudAgentPolicyVerdict*` 实测 exit 0；CONSOLE_POLICY_OK pass=3/3 转述）；adapters registry + DSH（S18）。**未闭合**：console 包落目录与装配面 + 测试绿（**实测** exit 0），但包本身**零生产 importer**；六职责中路由（routing.go）与预算（budget.go）两项**无任何生产调用者**，进程治理入口（Supervisor）不在生产 spawn 路径；「核心运行环境切换」单 key（同 REQ-06 附注）→ **G-01-13**（WARNING）。上轮 G-01-9「policy 零实现零消费」**已闭合** |
| REQ-10 画布底层接入+切运行时 | ✓ VERIFIED（附注） | **实测**：`agent.ts` runConfig/`canvas-cloud-agent-panel` 在；闭环行为证据：pending-test「Agent 运行时」已验证记录（面板→/api/agent/runs→dramagon→glm-5→桥回调→助手气泡全通，2026-12-05 devcontainer 实测）+ S13 画布发起 ok（转述）。附注：面板只有一个执行入口概念、runtime 下拉不存在（pending-test 如实记录）；runtime 级切换受单 key 限制，当前「切换」落在 agent/model/workspace 层 |
| REQ-11 Deploy 档位统一开关 | ⚠ PRESENT_BEHAVIOR_UNVERIFIED（由上轮 ✗ FAILED 升级） | 已闭合（**实测**）：hooks 门控修复在——`service.go:267-285` defaultHooks 五域全按 `ModuleEnabled` 门控 + `TestModuleAssemblyHooksFollowModuleFlags` **实测 exit 0**（上轮 G-01-3 闭合核实）；前端 6 flag 接线（router.tsx:33-92,315-351 + admin-shell.tsx:74-79 + workspace-route-modules.ts，commit 9ec9a74c）；单一标记源（deploy-modules.generated.ts ← 生成器）未变；poselib/inspiration 前端已物理删除（**实测 ls**：pages/admin/pose-library、pose-library.ts、inspiration-feed.ts 均不存在，rg 零命中），两 flag 零引用属「无物可 gate」的正确态。**未闭合**：personal 前端 bundle 级「不加载」被 57 条 CORE_DEPS 阻断（核心静态 import 被关域模块）——后端装配面「不装配」成立，bundle「不加载」不成立 → 同 **G-01-12** |
| REQ-12 积分挂件 | ✓ VERIFIED | 上轮证据未回归：`widget_registry.go`/`widget-registry.ts` **实测在**；前端 9 测试 **实测 pass**；账本不随摘除（FeatureCredits 门控） |
| REQ-13 最小改动+结合现状 | ✓ VERIFIED | **实测**（结构面）：复用既有 seam 全部核实——billing 沿 taskBillingLifecycle 形态、hooks 沿既有 5 调用点改道、auth.Host 沿接口加 Direct、runtimeRegistry 沿既有 runtime.go 注册表化（pi 退役 `runtime.go:100` 注释）、contract 为桥合同投影；新抽象（billing/hooks/contract/policy/console）各有具名测试。jscpd/回归差分数字仍属执行方自述，不转述为实测 |

### 上轮 11 条 gap 对账（本轮复核）

| 编号 | 上轮处置 | 本轮复核 |
| --- | --- | --- |
| G-01-1 | resolved | **核实**：domain-registry.md:129 自检改为「63 总 / 61 有效 = baseline 61」，与**实测** baseline 61 一致 |
| G-01-2 | INFO 保持 | 保持 |
| G-01-3 | resolved | **实测核实**：service.go:267-285 门控 + 具名测试 exit 0 |
| G-01-4 | 记录非修复 | 进一步收敛：teams/traffic/ark 已在 import 站点接线（9ec9a74c）；poselib/inspiration 前端物理删除后零引用属正确态。**视为熄灭** |
| G-01-5 | resolved | **实测核实**：`//go:build e2e` + TestDSHMinimalLoop 存在；真实链路由 verify-dsh-e2e.mjs 补齐（S18） |
| G-01-6 | resolved（响亮报错） | **实测核实**：runtime.mjs:241-242 |
| G-01-7 | Deferred（环境） | 维持 deferred（devcontainer 可跑，未记录） |
| G-01-8 | resolved（按 deferred 裁定） | **超额闭合**：生产分叉已接线（coordinator.go:34）+ S13 协作行为证据——不再是「仅库」 |
| G-01-9 | resolved | **大部分闭合**：policy 三实现+三消费点（实测）；console 落目录但包零 importer → 余项转 **G-01-13** |
| G-01-10 | resolved | **实测核实**：孤儿页面/API 文件均不存在，rg 零命中 |
| G-01-11 | resolved | **实测核实**：code-map.mdx:230/334 已改为「已移出」标注 |

### 新 gap（本轮发现）

| 编号 | 判据 | 证据 | severity |
| --- | --- | --- | --- |
| **G-01-12** | REQ-02「有跨域耦合的域先接口化再降级」；REQ-11「未选中的模块…不被加载」；S16 判据 DEPLOY_CHUNKS_OK | 前端 57 条核心源码→被关域模块静态 import（01-16 SUMMARY 实测分解 + 主上下文复测 57；脚本判据口径亲核：gate 保护须同时满足 gate 站点/纯动态 import/personal 清单缺席三条件）。真 FAIL 已清零（01-19），但 CORE_DEPS>0 按严格三态阻断——personal bundle 仍携带被关域代码 | **BLOCKER**（对 REQ-02/11 的前端半边；后端装配面不受影响） |
| **G-01-13** | REQ-09「操作台」；S14 console 判据「落目录与装配」的 wired 半边 | `rg -ln "dramagon/console"` 全仓**零命中**（实测 exit 1）；六职责中 routing.go / budget.go 无任何生产调用者；Supervisor 生产调用仅 console.go:73（同零）。四层结构中 console 层当前是「存在+实质+测试绿、宿主未消费」的装配面 | WARNING |

### 观察项（不计 gap）

- `TestAuthHostAspect/secret_wire_format_shared` 在 Windows 宿主必败：`settings.go:503` `dir.Sync()` 对目录句柄在 Windows 返回 Access denied（上游 #688 代码，`fba4b7c6`，非本 phase diff）。Linux/devcontainer 可过。宿主机跑该具名测试时请排除此子测试或在容器跑。
- DSH E2E 对上游可用性敏感：上游 429 节流时复跑会假阴（脚本以 pass=3/3 为准，语义诚实）。
- S13 runtime 切换 not_applicable：注册表单 key 是 deferred/新范围，不是缺陷；pending-test 已如实记录「没有独立运行时下拉」。
- verdict/recovery_plan 事件前端尚未消费（01-14 SUMMARY 已声明，属后续 UI 票范围）。

### 人工项重审（对照上轮 §8 H1–H12）

| # | 上轮内容 | 本轮状态 |
| --- | --- | --- |
| H1 DSH 端到端最小链路 | **已被判据覆盖**：verify-dsh-e2e.mjs（S18），DSH_E2E_OK 3/3 一次全过（转述）。关闭；保留「上游可用时复跑」维护说明 |
| H2 personal 真实构建 | **已执行（2026-12-06）**：构建端 personal 全量构建**成功**（前端 41.78s + 后端 `go build ./...` 全过）；但被关域产物**未归零**——`drama-query-keys`/`teams`/`workbench`/`ark-assets` 仍在 dist 且**被其他 chunk 引用**（4/5/3+2/6 处）→ 判定 BLOCKED，转 G-01-12 |
| H3 personal 被关域零执行痕迹 | **已执行并通过（2026-12-06）**：`PERSONAL_HOOKS_OK`——五钩子（drama/ecommerce/teams/ark/traffic）+ 电商装配面**痕迹 0 条**，三条正控成立（就绪/日志管线/任务终态 failed）；另起 personal 后端(:8082)实测：画布可用、资产可用、Agent run `completed`+`spentCredits=0.001`、被关域后端路由全 404（full 下 `/api/dramas`=200） |
| H4 POSIX + -race | **仍开放**（devcontainer gcc 可跑，未记录） |
| H5 容器 driver 真实 docker 生命周期 | **仍开放**（且 driver 未接线，见 G-01-13 关联） |
| H6 团队真实双 Agent 协作 | **已被判据覆盖**：S13 pass=3/3（转述）。关闭 |
| H7 API Key 代理调用+日志泄漏 | **大部分覆盖**：DSH E2E 实测开启路径（yck- key 走系统渠道代理）；关闭路径有具名测试（实测 exit 0）。**日志泄漏穷举仍人工** → 部分开放 |
| H8 孤儿页面行为 | **闭合**：前端孤儿物理删除（实测）。关闭 |
| H9 画布面板视觉 | **仍开放**（功能链路已有 devcontainer 实测记录；明暗主题/焦点等视觉验收未做） |
| H10 四挂件显隐 | **仍开放** |
| H11 错误文案 | **仍开放** |
| H12 性能体感 | 维持「非通过条件」 |

### status

**`gaps_found`**

理由：gap 清单非空（G-01-12 BLOCKER、G-01-13 WARNING；G-01-7 环境类 deferred）→ 不满足 `passed`；人工区仍开放（H3/H4/H7 部分/H9/H10/H11）→ 即使 gap 清零也只能是 `human_needed`。与上轮相比：4 个 BLOCKER 全部闭合核实，REQ 表从「4 FAILED / 6 部分」收敛为「2 ⚠ / 11 ✓（含附注）」；剩余收敛路径明确（接口化后续票 + console 接线 + 容器内补跑）。

### SHIP 前剩余清单（列清单，不代主上下文拍板）

1. **G-01-12 接口化后续票**：57 条 CORE_DEPS（优先 services/api/teams.ts、lib/ark-assets.ts、lib/drama/*、services/site-traffic.ts）——REQ-02/REQ-11 前端半边闭环的唯一路径；不修则 personal 档位 bundle 仍带被关域代码，S16 判据保持 BLOCKED
2. **G-01-13**：console facade + routing/budget 生产接线，或在 registry/deferred 里明确降级记录（现状是「存在+测试绿+零消费」）
3. **H3/H4 容器内补跑**：PERSONAL_E2E=1（personal-hooks）与 `go test -race ./internal/agent/dramagon/`（devcontainer gcc 就绪，各一次）
4. **H7 日志泄漏穷举**（人工）：API Key 明文/hash 不落日志、错误上报、任务正文
5. **H9/H10/H11 UI 人工验收**：可随 PR 后 pending-test 流程走
6. **推送前**：AGENTS.md §8 `bun scripts/verify-before-push.mjs` 全量（注意 3 个既存音频测试失败需用户决策，属上游口径问题）；工作区干净已满足
7. **PR 未开**（STATE.md：推送需用户确认）→ 用户确认推送 → CI 兜底（支付双架构、PostgreSQL/Redis 缺件项）→ pending-test 手工验收（含 S20 三条产品缺口：uncertain 订单人工核对入口、DSH 订单 uncertain 处置、API Key 管理路由）
