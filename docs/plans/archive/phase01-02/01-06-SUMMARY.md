---
phase: "01"
plan: "01-06"
status: complete
commits: 1
duration: "3h"
requirements-completed: [REQ-04, REQ-06, REQ-09]
batch: "01-06"
batch-check-rounds: 1
---

## One-liner
Agent 契约层落地:`internal/agent/contract` 给出语言无关契约(12 个 EventKind / Event / ToolDescriptor / SessionHandle / Fence 单调代数 / Adapter 接口,零 app 依赖);Dramagon 骨架以 stdin+stdout JSONL 应答并复刻 pi 的 `settled`/`runtime_error`/`approval_wait` 合同,`runtime.go` 协议层按注册表解析 runtime(无按名字 if 分支)且 `StartBridge` 与治理层零改动;系统渠道代理新增 API Key 通道(复用既有 `hashToken`、常量时间比较、只存 hash、两级开关默认关闭、限流与 SSRF 无绕过)。

## Accomplishments
- 契约有 Go 权威类型 + 版本号(`ContractVersion = 1`),adapter 必须声明版本;Fence 用单 mutex 保证并发下代数不重复、陈旧写被拒
- Dramagon 骨架可被 Go 侧 `Run` 拉起并回 `settled`,`ReadOutput` 正确消费(端到端冒烟用 `go test -overlay` 注入,仓库零临时文件)
- `ReadOutput` 增补 `approval_wait` 且**不当作错误**——审批暂停是等待不是失败,误判会把正常审批报成运行失败
- API Key 通道与 session cookie 并存,默认关闭;cookie 路径零新增失败(13 个 handler 用例 PASS/FAIL 0)
- 三处反例/变异测试有牙:摘掉 Fence 代数校验 → FAIL;把常量时间比较换成 `==` → FAIL;`APIKeyHash` 返回明文 → FAIL

## Task Commits
- T1+T2+T3: d9c4d5a2 feat(01-06): S7 Agent 契约层 + API Key 鉴权通道

## Files
- created: backend/internal/agent/contract/{contract.go,events.go,contract_test.go}、backend/internal/agent/dramagon/{runtime.mjs,package.json,basic.test.mjs}、backend/internal/app/{apikey_auth.go,apikey_auth_test.go}
- modified: backend/internal/agent/runtime/runtime.go、backend/internal/handler/auth.go
- 本地工件(不入库): .planning/01-06-PLAN.md(files 清单同步)

## 批级检查(整批一次)

- **批级检查命令**: go -C backend build ./... && go -C backend test -count=1 -v ./internal/agent/... && node --test backend/internal/agent/dramagon/*.test.mjs
- **跑了几轮**: 1(三任务各自落地后集成验证一次全绿;各任务内部另有反例/变异验证)
- **这一轮修了什么**: None — 集成门禁(build/vet/contract 7 用例/dramagon 8 node 测试/architecture 门禁/T3 断言 6 PASS+3 SKIP)首次即全绿

## Deviations from Plan
- [R4 - approval_wait 处置] 预审 W2 要求「`ReadOutput` 增补 `approval_wait` 或 adapter 映射到 `bridge_error`」。实装**在 `ReadOutput` 增补且不当作错误**(只 `slog.Debug` 记录,不写 `lastError`)——审批等待是暂停等批准,当作错误会让正常审批被报成运行失败。契约层把 `approval_wait` 保留为独立 kind(不映射),映射决定权留给 adapter 边界。Files: runtime/runtime.go, contract/events.go / Commit: d9c4d5a2
- [R4 - runtime/adapter 命名空间] 骨架首版让内部注册表也按 `runtime` 字段解析,导致 Go 发 `runtime:"dramagon"` 时报 `unknown adapter: dramagon`。冒烟抓到后改为**骨架只认 `adapter` 字段、不解释 `runtime`**(Go 用 runtime 选入口文件,骨架用 adapter 选内部注册表),并加回归用例。Files: dramagon/runtime.mjs
- [R4 - API Key 存储机制] 票面要求「照 assistant token 的哈希先例」,但仓库**不存在 assistant token 表**;先例是 `auth.HashToken`(sha256+hex,`internal/auth/auth.go:579`),`APIKeyHash` 直接复用零自创算法。存储用现有 `SystemSetting`(JSON 存 keyHash→userId 映射),因 files 清单禁止改 model/repository/migrations 无法新建表。Files: app/apikey_auth.go / Commit: d9c4d5a2
- [R4 - 凭据解析位置] 票面说改 `proxySystemRequestPath` 的凭据解析处,但该函数签名是 `(c, svc, user *model.User, channel, path)`——`user` 在进入前已解析完。实际凭据解析在**两个调用方**(`RegisterSystemProxyRoutes` L272、`SystemProxyNoRouteHandler` L296)的 `currentUser(c, svc)`,已在这两处换成 `systemProxyCurrentUser`,`proxySystemRequestPath` 本体零改动。Files: handler/auth.go
- [R2 - files 清单同步] PLAN files_modified 缺 `apikey_auth_test.go` 与 `dramagon/basic.test.mjs`,按预审 W9 同步
- 其余 None — Truth 1(契约有独立类型 + 共享测试)、Truth 2(骨架能应答 settled)、Truth 3(Key 通道与 cookie 并存)、Truth 4(StartBridge 对外行为不变)全部达成

## Known Stubs

- `backend/internal/agent/dramagon/runtime.mjs` 的 `dsh` adapter **只声明未实现**(三成员齐备但无 `run` 钩子,调用它返回 `runtime_error: declared but not implemented`)——这是票面要求「本票只到能被 Go 拉起、能回 settled,不实现任何真实 CLI 调用」的刻意边界,DSH 真实接入归 01-07
- `internal/agent/yingceagent/client.go` 仍固定拉起 pi(`server.mjs` 写死 `/app/agent-runtime/agent-runtime.mjs`),会忽略请求里的 `runtime` 字段——不在本票范围,记 Deferred

## Deferred Issues

- 远程路径 `yingceagent/client.go` 未按 runtime 注册表选择实现(见 Known Stubs 第二条)
- `contract/events.go` 里「ReadOutput 当前不认 approval_wait」的注释已过期(本票后已认)——契约包在 T1 硬约束内未动,留后续票清理
- `internal/app` 全量套件本机 1005 条 cgo 既存失败(纯净 HEAD 与改动后同为 1005 条,双向 comm 空)
- `docs/content/docs/backend/code-map.mdx` 未加 contract/dramagon/apikey_auth 行(文档同步归文档线)

## Threat Flags

- **API Key 是新的认证路径**:`IssueAPIKey` 签发后明文只返回一次、落库只存 sha256;校验用 `subtle.ConstantTimeCompare` 全量遍历不提前返回(防时序攻击);`bearerCredential` 放在 `APIKeyAuthChannelEnabled` **之前**,保证只带 cookie 或无凭据的请求不新增任何 DB 读取(未认证路径成本与现状一致)
- **Key 不外泄**:不进日志(`apiCallLog` 只收 target/body/contentType)、不进 URL(query 里的 key/api_key/access_token/token 被剥离)、**不转发上游**(`newUpstreamRequest` 不透传客户端 Authorization)
- **默认关闭需两级显式打开**:总开关 `enabled` + 渠道位 `channels[channelID]`,缺配置/空 map/渠道未列出都回落 cookie 错误;错误码与文案零变化
- **限流与 SSRF 无绕过**:Key 通道解析出的真实 `user.ID` 走同一个 `enforceRateLimit(c, "system-proxy:"+user.ID, …)` 与 `RequireUserChannelAccess`;`internal/outbound` 未动

## Issues Encountered

- T1 叶子主动修正设计稿注释与接口能力不符(设计稿写 Adapter「声明版本、事件投影、会话句柄」但接口只有 3 方法无 SessionHandle 返回),改为如实描述
- T2 的 `runtime` vs `adapter` 命名空间冲突是**端到端冒烟抓到的**,静态检查发现不了——证明 wiring 票必须做真实拉起验证
- T3 叶子发现票面基线 `/tmp/fails_0104_base.txt` 口径与验证命令 `-run` 不匹配(167 条 Ark/Drama vs 13 条 security),自建 `git archive HEAD` 纯净副本采同口径基线后证明零新增失败——**基线口径必须与验证命令完全一致**(与 01-05 同一教训)

## Next Phase Readiness

- 01-07(DSH adapter 最小链路)前提已满足:契约层有 `Adapter` 接口 + `ContractVersion`、骨架有 adapter 注册表且 `dsh` 槽位已占;只需给 `dsh` adapter 补 `run` 钩子(真实 CLI 调用)并让模型流量走影策系统渠道代理
- **API Key 通道是 D-03 的实现前置已兑现**:DSH 可用 `dsh-llm-pi-ai` 的 `api: openai-completions` 指向系统渠道代理,凭 `Authorization: Bearer yck-...` 鉴权(需先在 `SystemSetting.system_proxy_api_key_auth` 打开总开关 + 渠道位)
- 契约层的第一版边界:只做事件 + handle + fence,tombstone/方向游标/有界负载三态在 deferred(票面已定)
- 01-08(进程治理)可直接复用 `SessionHandle{Transport,NativeID,ResumeCursor}` 的三段式与 `Fence` 的单调代数语义

## Self-Check: PASSED
<!-- key files 在盘(contract 3 + dramagon 3 + apikey 2 + runtime.go + auth.go ✓);commit d9c4d5a2(git log 实测 1);提交态 build/vet/architecture 门禁/contract 7 用例/dramagon 8 node 测试/T3 断言全绿 ✓ -->
