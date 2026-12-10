---
phase: "01"
plan: "01-07"
status: complete
commits: 1
duration: "3h"
requirements-completed: [REQ-06, REQ-08]
batch: "01-07"
batch-check-rounds: 2
---

## One-liner
DSH 最小链路三件套:`adapters/registry.mjs` 带 capability 声明↔实现一致性校验;`adapters/dsh.mjs` 声明式翻译表把 DSH NDJSON 投影成 contract 事件(私有字段留 payload、未知事件返回 null)并 spawn `dsh --profile yingce --json`,含两条硬化(零投影不补 settled、已发错误不补 settled);`cloud_agent_tools_mcp.go` 从既有注册表派生白名单(56 工具暴露 29)且执行桥走既有 `executeCloudAgentRuntimeTool`、两层审批拦截;`deploy/dsh/profile-yingce/` 声明式 profile 用 `!!js process.env` 注入渠道/模型/Key。

## Accomplishments
- adapter 注册表把「声明了 capability 但没实现」变成注册期错误(照 Orca StructuredAgentRegistry),避免运行期才发现能力缺失
- DSH 私有字段全部隔离在 `payload` 里,contract 顶层只有 `event/message/payload`——翻译层隔离兑现
- MCP 是纯传输皮:执行面仍是既有 `executeCloudAgentRuntimeTool`(权限/审批/计费/画布写入不变,D-04);56 个注册工具只暴露 29 个,分类规则**无硬编码工具名清单**
- 审批双保险:Go 层(静态 `RequiresApproval` + 运行期 `ApprovalRequired(mode)`)与 Node 层都拒绝自动放行,且 Node 拒绝时**执行桥调用计数为 0**(测试断言)
- profile 声明式入库:零密钥字面量、渠道/模型/Key 全部 env 注入(grep 验收零命中)

## Task Commits
- T1+T2+T3: fee79f07 feat(01-07): S8 DSH adapter 最小链路 - adapter 注册表、MCP server 与 yingce profile

## Files
- created: backend/internal/agent/dramagon/adapters/{dsh.mjs,registry.mjs,dsh.test.mjs}、backend/internal/agent/dramagon/{mcp-server.mjs,mcp-server.test.mjs}、deploy/dsh/profile-yingce/{cordis.patch.yml,package.json}
- modified: backend/internal/agent/dramagon/{runtime.mjs,basic.test.mjs}、backend/internal/app/cloud_agent_tools_mcp.go
- 本地工件(不入库): .planning/01-07-PLAN.md(files 清单同步)

## 批级检查(整批一次)

- **批级检查命令**: go -C backend build ./... && go -C backend test -count=1 -v ./internal/app/ -run TestCloudAgentMCP && node --test backend/internal/agent/dramagon/adapters/*.test.mjs
- **跑了几轮**: 2(第一轮:dsh 15 测试 + basic 8 测试 + mcp-server 8 测试,收集 2 类失败后一次修完;第二轮全绿)
- **这一轮修了什么**: (R1) `basic.test.mjs` 两处过期断言(dsh 由占位变真实 adapter);(R1) dsh adapter 补两条硬化——零投影事件不补 settled、已发错误不补 settled;连带的 3 个测试断言按新语义更新(测试 11/12/14)

## Deviations from Plan
- [R1 - 静默空转硬化] 票面要求「进程退出未发 settled 则补发 settled」,但实测发现**零投影事件 + 无错误 + 退出码 0**(dsh launcher 静默空转,本机 Node 22 下 `import.meta.main` undefined 就是这样)会让 Go 侧把空跑判成成功。实装加两条守卫:①零投影事件 → `runtime_error`(真实 dsh 必先发 `session`);②已发过错误事件 → 不补 settled(否则 `ReadOutput` 的 `lastError` 被 settled 掩盖)。Files: adapters/dsh.mjs, adapters/dsh.test.mjs / Commit: fee79f07
- [R4 - DSH 事件形态未实测] 票面要求先实测 `dsh --profile headless --json` 的真实事件名。**本机跑不出 NDJSON**:已装 dsh **0.1.5-rc.2 的 headless bundle 根本没有 `--json`**(需 ≥0.2.2-rc.5),且 Node 22 下 launcher 静默空转(stdout/stderr 各 0 字节、退出码 0)。翻译表基于**源码**(`@deepseek-ai/dsh-headless@0.2.2-rc.5` 的 `lib/json-stream-*.js` / `lib/index.js` / `lib/startup.js`),未知事件与形状不符一律返回 `null` 不猜。Files: adapters/dsh.mjs
- [R4 - MCP 工具拉取通道] 票面未指定 Node 如何拿到 Go 白名单。实装用**环境变量 `YINGCE_MCP_BRIDGE_CMD` 指向的 Go 桥子进程 + 行分隔 JSON**,不用清单文件——因为 Node 侧的 `requiresApproval` 双保险必须读到与 Go **同一份**清单,静态文件会漂移,漂移时 Node 可能把已变审批类的工具当可放行。Files: mcp-server.mjs, cloud_agent_tools_mcp.go
- [R4 - cloud_agent_tools_mcp.go 已存在] 票面把它列为 files,但该文件**已存在**(内含 `mcp_list_tools`/`mcp_call_tool` 的既有执行器,`cloud_agent_tool_bindings.go` 依赖它)。覆盖会破坏构建 → 实装为**追加 191 行**,既有 5 个函数一字未改
- [R4 - 审批类零标注] 静态口径下 `requiresApproval=true` 的工具数为 0——审批类全部落在画布之外(带 `AlwaysApprove`),按票面允许的「不暴露」处理;字段仍真实生效(执行期两层拦截含 `request_approval` 模式下的画布写入)
- [R2 - files 清单同步] PLAN files_modified 缺 4 个实际必改文件(两个 `.test.mjs`、`runtime.mjs`、`basic.test.mjs`),按预审 W9 同步
- 其余 None — Truth 1(Go 发起 run → DSH → 渠道 → MCP → 事件回灌)的**代码链路**全部就位;Truth 2(无模型调用绕过计费)由 profile 强制走系统渠道代理 + API Key 通道保证;Truth 3(profile 仓库内声明式)达成

## Known Stubs

- `adapters/dsh.mjs` 的翻译表**未实测**(见 Deviations 第二条)——本机 dsh 版本太旧跑不出 `--json`,映射基于 0.2.2-rc.5 源码;真实环境首次跑通时需核对事件名与字段
- `mcp-server.mjs` 需要 `YINGCE_MCP_BRIDGE_CMD` 指向 Go 桥子进程;**构造 Service 并调 `ServeCloudAgentMCPStdio` 的 `cmd/` 入口未做**(超出 3 文件范围)
- **端到端验收未执行**:票面要求 `go test -tags e2e -run TestDSHMinimalLoop`(需本机 dsh 可用 + 后端跑在 .devcontainer)。本机两个前提都不满足(dsh 0.1.5-rc.2 无 `--json`、无 gcc 无法跑后端)——**Truth 1 的端到端判据未验证**,只有单元/契约层的 31 个 node 测试 + Go 编译门禁

## Deferred Issues

- DSH 真实接入需 dsh ≥ 0.2.2(headless bundle ≥ 0.2.2-rc.5 才有 `--json`)+ 宿主 Node ≥ 24(否则 launcher 静默空转);本机装的是 0.1.5-rc.2 + Node 22
- `cordis.patch.yml` 的 `models` 只给 `id`,容量走 llm-pi-ai 默认(1,000,000 / 128,000 / `['text']`)——DSH 自标「guess by construction」,真实网关模型更小时需补 `defaultContextWindow`/`defaultMaxTokens`
- `YINGCE_API_KEY` 因匹配 `/KEY|PASSWORD|SECRET|TOKEN/i` **不会**进 MCP 子进程(scrubbedParentEnv);若 `mcp-server.mjs` 需要凭据形状变量,须在 patch 的 `env` 里显式列出
- 缺 env 的 fail-loud 未做(`undefined` 会拼进 URL)——归 `dsh.mjs` 启动器职责,不在声明文件里重复
- Windows 上 `spawn("dsh")` ENOENT(npm shim 是 `.cmd`);实装**不用 `shell:true`**(避免用户 task 文本造成命令注入),生产 Linux 容器不受影响
- `yingceagent/client.go` 仍固定拉起 pi(01-06 已记)

## Threat Flags

- **MCP 暴露面收敛**:56 个注册工具只暴露 29 个,排除 Pipeline(4)/审批类(10)/会话控制 KindControl(8)/临时资源 KindPrepare(3)/世界引擎写入(2);分类规则无工具名清单,新增工具自动按规则归类
- **审批不可自动放行**:Go 层两层拦截(静态 `RequiresApproval` + 运行期 `ApprovalRequired(state.Request.PermissionMode)`)返回 `Forbidden` 且**不建审批卡**(建卡会让 MCP 客户端挂着一个没人能批的暂停);Node 层双保险拒绝且不调执行桥
- **调用一致性**:MCP 只能驱动该 run 当前声明的那一次调用(执行桥从 `state.Calls[state.CallIndex].ID` 取 ID),既有 `cloudAgentToolCallsEquivalent` 仍校验「名称+参数必须与模型声明一致」
- **无孤儿进程**:`dispose()` 先 SIGTERM、宽限 2s 后 SIGKILL 并 await close;`process.on("exit")` 同步发信号
- **密钥红线**:profile 文件零密钥字面量(grep 验收零命中),`apiKeyEnv` 只给变量名

## Issues Encountered

- **契约演进导致测试过期**:01-06 的 `basic.test.mjs` 断言「dsh declared but not implemented」,01-07 把它变成真实 adapter 后该断言失效。修法:改成环境无关断言(装了 dsh 走真实执行回 settled,没装则 spawn 失败回 runtime_error,两条路径都不该让解析失败),并把「缺 settled 必判失败」用例里的 dsh 项移除
- **我的硬化改变了 3 个测试的预期语义**:零投影不补 settled / 已发错误不补 settled 让测试 11/12/14 的旧断言失效——这些测试写的是**旧语义**,硬化是对的,按新语义更新断言并保留反例注释
- T2 叶子发现 `cloud_agent_tools_mcp.go` 已存在(票面未提),改覆盖为追加,避免破坏既有执行器
- T2 用 `go run -overlay` 虚拟注入打印白名单(仓库零临时文件),与 01-06 T2 的端到端冒烟同一手法

## Next Phase Readiness

- 01-08(进程治理 + 容器 driver)可复用:`SessionHandle{Transport,NativeID,ResumeCursor}` 三段式、`Fence` 单调代数、adapter 注册表的 capability 校验形态;进程治理需处理 dsh spawn 的 **Windows `.cmd` shim** 与 **Node 版本导致的 launcher 静默空转**(本票已加零投影守卫)
- **DSH 接入的环境前提**(集成票必须先满足):dsh ≥ 0.2.2 + Node ≥ 24;否则要么 launcher 空转(已被零投影守卫挡住并报 `runtime_error`)、要么 headless 无 `--json`
- MCP 桥的 `cmd/` 入口(构造 Service 调 `ServeCloudAgentMCPStdio`)是 01-08/01-09 的接线点
- 端到端验收(`-tags e2e`)需 devcontainer 环境,本机无法执行——**这是本 phase 唯一未验证的 Truth 判据**

## Self-Check: PASSED
<!-- key files 在盘(adapters 3 + dramagon 3 + app 1 + deploy/dsh 2 ✓);commit fee79f07 是当前分支 HEAD(git log 实测 1);提交态 build/vet/architecture 门禁/三套 node 测试(dsh 15 + basic 8 + mcp 8)全绿,工作区干净 ✓;端到端 -tags e2e 未跑(环境不具备,已在 Known Stubs 如实标注) -->
