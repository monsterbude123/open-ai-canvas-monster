---
phase: "02"
plan: "02-06"
status: complete
commits: 1
duration: "60m"
requirements-completed: [REQ-18]
batch: "02-06"
batch-check-rounds: 2
---

## One-liner

S4：系统渠道 API Key 有了管理台（`/admin/system-channel-api-keys` 签发 / 吊销 / 列出 + 通道开关）——明文只在签发那一次响应里出现、服务端只存哈希、列表响应既不含明文也不含哈希、**默认关闭语义不变**（未显式开启时 Bearer 头不生效），逐 Key 的「绑定渠道」与「调用频次上限」在 app 层这个入口内判定（`svc.APIKeyAuthUser(ctx, rawKey, channelID)`，既有 `svc.APIKeyAuthChannelEnabled(channelID)` 那一行逐字未动）；系统渠道各失败分支现在带机器可读原因码（`system_proxy_*`），**uncertain 仍然留在待核对态**，只把「上游真的不确定」与「宿主侧读/写失败」区分开；票面三条 verify 退出码全 0。

## Accomplishments

- **app 层的管理面能力**（`backend/internal/app/apikey_auth.go`）：`APIKeyAuthGrant` 增加「绑定渠道集合」与「逐 Key 每分钟频次上限」两个字段（空集合 = 跟随全局渠道开关，`0` = 沿用按 `user.ID` 的既有统一限流）；新增五个服务方法——`AdminListAPIKeys`（只回元数据：`id`/`label`/`userId`/`channels`/`enabled`/`createdAt`/`lastUsedAt`/`rateLimitPerMinute`）、`AdminIssueAPIKey`（明文只在返回值里出现一次）、`AdminRevokeAPIKey`（置为不可用 + 写审计）、`AdminSetAPIKeyAuthEnabled`（总开关）、`AdminSetAPIKeyChannelEnabled`（渠道位）。列表与审计载荷里**没有明文、也没有哈希**（审计载荷只放归属用户与绑定渠道）。
- **Bearer 准入的业务判定落在 app 层**：`APIKeyAuthUser` 的签名从 `(rawKey)` 改成 `(ctx, rawKey, channelID)`——「这把 Key 是否绑定本次渠道」与「这把 Key 自己的频次上限」都在这一层判定；频次上限复用既有协调面（`svc.AllowRequest`），**没有另立限流器**；缺省（0）仍走代理路径既有的按 `user.ID` 统一限流面。`handler/auth.go` 里 `if !svc.APIKeyAuthChannelEnabled(channelID) {` 那一行逐字未动（默认关闭语义不变）。
- **管理路由**（新建 `backend/internal/handler/apikey_admin.go`，在 `handler/api.go` 注册）：`GET/POST /admin/system-channel-api-keys`、`PATCH /admin/system-channel-api-keys/settings`、`PATCH /admin/system-channel-api-keys/channels/:channelId`、`POST /admin/system-channel-api-keys/:id/revoke`。handler 层只做入参、鉴权（`service.RequireAdmin`）、调 service、返回统一响应；业务判断全在 app 层。
- **uncertain 的原因码（T2）**：`system_proxy_stream.go` 现在把「上游读失败」「写回客户端失败」「超过响应上限」分成三个可 `errors.Is` 区分的哨兵错误；`auth.go` 的系统渠道失败分支逐个带上机器可读原因码（`system_proxy_connect_failed` / `system_proxy_upstream_read_failed` / `system_proxy_client_write_failed` / `system_proxy_response_too_large` / `system_proxy_upstream_524` / `system_proxy_settle_failed` / `system_proxy_log_write_failed` / `system_proxy_refund_failed`），备注形如「原因码: 人话原因」。**没有任何一条把 uncertain 算成 settled**：订单终态仍是 `uncertain`，只区分原因。
- **前端（T3）**：`web/src/services/api/auth.ts` 加管理台客户端（列表走**白名单投影**——服务端多发的字段例如哈希也进不了界面）；新建 `web/src/pages/admin/settings/system-channel-api-key-page.tsx`（通道总开关 + 逐渠道开关、Key 列表、签发弹窗、吊销二次确认、**明文只显示一次并给复制提示**、界面不展示哈希、明文只存在组件 state 里不落任何持久存储）；`router.tsx` 加一条懒加载管理页路由；`admin-shell.tsx` 在「模型与渠道」分组加了导航项。
- **R18 的核对入口覆盖面核实（本票不新建入口，留痕给 02-12 前置复核）**：人工核对入口**已存在**——`GET /admin/billing-orders` 默认 `status=review` 的过滤条件含 `BillingStatusUncertain`（`repository/finance_billing.go`）、`POST /admin/billing-orders/:id/resolve` 与 `POST /admin/billing-orders/batch-resolve` 都在；前端 `/admin/credit-operations`「积分运营」面板默认筛 review，表格有「核对原因」列（绑定订单 `error` 字段）→ **本票的原因码在既有面板直接可见**，不需要改前端核对面（也不在票面文件清单里）。
- **文档**：`docs/content/docs/backend/http-api.mdx` 补「管理员渠道 API Key」一节（五个接口的请求/响应形状与明文/哈希边界）与计费订单原因码清单（人读文档，不含票号、日期与机器路径）。

## Task Commits

- 61bad38b feat(02-06): 计费运维面 - 系统渠道 API Key 管理面 + uncertain 原因码（13 文件，+1407/-61）
  —— 新增 3（`handler/apikey_admin.go`、管理台页面、对应用例）+ 改 10

## Files

- modified: `backend/internal/app/apikey_auth.go`（grant 扩展 + 五个管理面服务方法 + 准入判定 + 最近使用时间）
- modified: `backend/internal/app/apikey_auth_test.go`（既有断言随签名更新；新增 `TestAPIKeyAdminManageIssueAndRevoke`、`TestAPIKeyAdminManageEnforcesPerKeyRateLimit`；测试库换成纯 Go 的 modernc 驱动）
- modified: `backend/internal/handler/api.go`（注册 `RegisterAdminAPIKeyRoutes`）
- modified: `backend/internal/handler/auth.go`（Bearer 准入调用点 + 失败分支原因码；`:695` 的既有判定逐字未动）
- modified: `backend/internal/handler/system_proxy_stream.go`（三个可区分的哨兵错误）
- modified: `backend/internal/handler/system_proxy_stream_test.go`（追加 `TestSystemProxyUncertainReasonCodes`）
- added: `backend/internal/handler/apikey_admin.go`（管理路由）
- modified: `web/src/services/api/auth.ts`（管理台客户端 + 白名单投影）
- added: `web/src/pages/admin/settings/system-channel-api-key-page.tsx`（管理页，default export）
- modified: `web/src/router.tsx`（一条懒加载路由）
- modified: `web/src/pages/admin/components/admin-shell.tsx`（一个导航项）
- added: `web/test/admin-system-channel-api-key.test.ts`（前端契约测试）
- modified: `docs/content/docs/backend/http-api.mdx`（新接口与原因码）
- 未改: 两个入库生成物（`backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts` 保持 full，`git status --short` 里不出现）、`backend/internal/app/modules_generated.go` 之外的部署档位相关文件；`web/src/pages/admin/components/credit-operations-panel.tsx`（既有「核对原因」列直接显示原因码，无需改）
- **无票面清单外的文件**：13 个改动/新增文件全部在 PLAN 的 `files_modified` 里。

## Verification

| 验收项 | 退出码 | 末行 / 实测 |
| --- | --- | --- |
| 票面 verify ①（原文照跑，宿主）：`go -C backend test -count=1 -v -run "TestAPIKeyAdminManage" ./internal/app/ …` | **0** | `--- PASS: TestAPIKeyAdminManageIssueAndRevoke (0.01s)` / `ok yingce/backend/internal/app 3.372s` |
| 票面 verify ②（原文照跑，宿主）：`go -C backend test -count=1 -v -run "TestSystemProxyUncertainReasonCodes" ./internal/handler/ …` | **0** | `--- PASS: TestSystemProxyUncertainReasonCodes (2.65s)` / `ok yingce/backend/internal/handler 6.037s` |
| 票面 verify ③（原文照跑，宿主）：`bun test web/test/admin-system-channel-api-key.test.ts …` + typecheck | **0** | `1 pass` / `0 fail` / `15 expect() calls`；typecheck 末行 `$ tsc --noEmit`（见 Deviations：原文的 `bun --cwd web run typecheck` 在本机 bun 下不可用，改 `cd web && bun run typecheck`，同一脚本同一口径） |
| PLAN batch_verify 的 Go 段（原文照跑）：`go -C backend test -count=1 -v -run "TestAPIKeyAdminManage\|TestSystemProxyUncertainReasonCodes" ./internal/app/ ./internal/handler/ …` | **0** | `--- PASS: TestAPIKeyAdminManageIssueAndRevoke` + `--- PASS: TestSystemProxyUncertainReasonCodes` + 两个 `ok ` |
| PLAN batch_verify 的 web 段 | **0** | `1 pass` / `0 fail`（用例名含「管理台可签发与吊销渠道 API Key」） |
| `cd web && bun run typecheck` | **0** | `$ tsc --noEmit`（无输出） |
| `cd web && bun run lint` | **0** | `$ eslint src test`（无输出） |
| 全量后端 `go test -count=1 ./...`（容器内，gcc 可用） | **1** | **3 条失败，全是既存音频计费**：`TestResolveAudioOrderFromPersistedOutput` / `TestAudioSettlementFromStagedDelivery` / `TestMeasureCompleteAudioOrigin`（票面已知、与本票无关；本票未动音频与计费结算逻辑）。其余包全绿（含 `internal/app`、`internal/handler`） |
| 全量前端 `bun test`（容器内 LF 克隆 + 拷贝本票 5 个 web 文件） | **0** | `4056 pass` / `0 fail` / `98645 expect() calls`（4056 tests across 578 files，270.94s） |
| `node scripts/verify-deploy-profile-generated.mjs` | **0** | `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8` |
| `git status --short` | 0 | 两个入库生成物**不出现**（工作树里另有一批并行票的改动，不属本票） |

### 用户层：未验（原因）

管理页是本票新建的真实页面，但**没有做浏览器验收**（本轮不起 dev server、无浏览器环境）。已验到的只到：前端真实客户端的契约测试（签发回明文、列表不回明文与哈希、吊销后鉴权失败）、typecheck / lint / 全量前端测试，以及后端 app 层与 handler 层的真跑断言。**明文「只显示一次」目前是组件 state 级保证**（关闭弹窗即清空、不落任何持久存储），服务端不保存明文这一侧由后端断言守住；页面渲染效果、空态、弹窗与明暗主题未在真实浏览器里看过。

## Deviations from Plan

- **[范围补充] 管理面多了「通道开关」两个接口（总开关 + 渠道位）**——PLAN 的 T1/T3 只列了签发/吊销/列出，但**签发出来的 Key 在默认关闭语义下永远不生效**（总开关与渠道位此前只能改库，管理台没有入口）：那样交付出来是「管理员能签发、但签完不能用」。依据是 PLAN 自己的 rollback 原文——「渠道 API Key 的**开关与凭据**回到今天的状态：默认关闭、只能改库」：回退说明把「开关」与「凭据」并列，说明开关进管理面是本票的一部分。**默认关闭语义没有放宽**：缺省仍是关闭，未显式开启时 Bearer 头不生效；两个开关都写管理员审计（`apikey.toggle_auth` / `apikey.toggle_channel`）。
- **[调用点] `handler/auth.go` 的 app 层调用点改了**：`svc.APIKeyAuthUser(rawKey)` → `svc.APIKeyAuthUser(c.Request.Context(), rawKey, channelID)`。逐 Key 的渠道绑定与频次上限必须在 app 层判定，而判定需要「这把 Key + 本次渠道 + 请求上下文」三样；既有 `svc.APIKeyAuthChannelEnabled(channelID)` 只拿得到 channelID，拿不到 rawKey，**该行逐字未动**（PLAN 的 auto_decision 说的「调用点保持不变」指的是这一行）。PLAN 说「T1 不改 handler/auth.go」，实际 T1 必须改（该文件本就在票面清单内、且 T2 本来就要改它）。
- **[频次超限的可见性] 逐 Key 频次超限返回 429（`reason=rate_limited`）**，其余 Bearer 失败沿用 cookie 路径的既有错误码与文案（`handler/auth.go` 注释里的既有约定「保持既有错误码与文案不变」）。既有 Key（频次上限 0）行为完全不变；只有显式配了上限的新 Key 才会看到 429。
- **[公开句柄] 列表里的 `id` 由哈希单向派生**（`sha256("canvas-system-channel-api-key-id:" + 存储哈希)` 截断 12 字节）：它**不是明文、不是存储的哈希本身**，不能反推哈希、也不能用于鉴权。这样历史授权记录（没有单独 ID 字段）同样能被管理面定位与吊销，不必回填、不在 GET 里写库。
- **[最近使用时间单独存]**：`system_proxy_api_key_usage:<id>` 前缀的独立 SystemSetting 行，按分钟节流写入。与授权记录分开存的原因：授权记录是一整行 JSON blob，高频回写使用时间会覆盖掉管理面刚写入的吊销结果；拆开后写使用时间碰不到授权记录。
- **[PLAN batch_verify 有一段没跑]**：`bun scripts/verify-before-push.mjs` 按本轮指令**未跑**（宿主 CRLF 检出 → 格式类检查满屏假失败；主上下文在容器内 LF 检出统一跑）。PLAN batch_verify 的 Go 段与 web 段都跑了，退出码 0。
- **[verify 口径微调]**：票面第三条 verify 里的 `bun --cwd web run typecheck` 在本机 bun 下不可用（bun 把 script 名当文件路径），改用 `cd web && bun run typecheck`——同一脚本、同一口径。
- **[测试基建]**：`backend/internal/app/apikey_auth_test.go` 的测试库从 cgo sqlite（宿主无 gcc 时整文件跳过）换成纯 Go 的 modernc 驱动：这样票面 verify 的 `TestAPIKeyAdminManageIssueAndRevoke` 在**宿主与容器都能真跑出 `--- PASS:`**。既有断言一条未删（只随 `verifyAPIKeyInSetting` 返回值从 `string` 改成 grant、`APIKeyAuthUser` 加参数而更新调用点）。

## Known Stubs

- 管理页**未经浏览器验收**（见「用户层」一节）：渲染效果、空态、明暗主题、弹窗交互未在真实浏览器里看过。
- `web/test/admin-system-channel-api-key.test.ts` 是**客户端契约测试**：传输层被替换成一个按契约实现的假后端（只存哈希、吊销后鉴权 401），因此「服务端真的按契约执行」由 Go 侧的 `TestAPIKeyAdminManageIssueAndRevoke` 背书，前端这条只证明客户端不泄露明文/哈希、吊销调用打到正确路由。
- 本票**没有改 uncertain 的人工核对入口**（入口已存在，核实结论见 Accomplishments）；订单的「原因码 → 人工处置动作」的映射策略留给 02-12。
- **文档站没有构建脚本可跑**：本仓库状态下 `docs/` 下没有 `package.json`（只有 `content/`、`design/`、`adr/` 等内容目录），所以 AGENTS.md 里写的 `cd docs && bun run types:check` / `bun run build` 无法执行；本次只改了既有 `.mdx` 里的一节纯 Markdown（表格 + 行内代码，花括号都在反引号内，MDX 安全）。

## Threat Flags

- 新增了两个**开关写入口**（总开关 / 渠道位）：都只管理员可改、都写审计、缺省仍是关闭；面被显式打开才会让 Bearer 生效，与「默认关闭」语义不冲突。
- 逐 Key 的频次上限**复用既有协调面**（`svc.AllowRequest` → platform coordinator），没有另立限流器；缺省（0）不产生任何额外计数。
- 吊销走的是「同一行设置 blob 的读改写」，与既有签发同样的形态——多进程部署下并发覆盖的**既有**风险本票未扩大（这是把「最近使用时间」拆到独立键的原因：高频写不再碰授权行）。
- 明文与哈希都不进列表响应、日志、错误文案与审计载荷；但**明文会出现在签发那一次的网络响应体里**——这是签发语义本身，界面已按「只显示一次 + 复制提示 + 关闭即清空」处理。

## Self-Check: PASSED

（13 个改动/新增文件全部在盘，且全部在 PLAN 的 `files_modified` 里；两个入库生成物 `git status --short` 里不出现、`verify-deploy-profile-generated.mjs` 报 `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8`；票面三条 verify 与 PLAN batch_verify 的 Go/web 两段在最终状态上原文照跑，退出码全 0；全量前端 `bun test` 4056 pass / 0 fail；全量后端 `go test ./...` 的 3 条失败全是既存音频计费失败，与本票无关；按指令未 `git add` / `git commit` / `git stash`，本 SUMMARY 按纪律不 commit；本票没有新建临时文件——容器内 `/tmp/verify-lf-0206` 是前端全量测试用的 LF 检出（gitignore 之外的容器临时目录，宿主工作树无残留）。）

**开发环境三处的当前状态与还原方法**（沿用 02-05 / 02-16 登记，本票未改动）：

1. 开发库 `system_proxy_api_key_auth` 设置：本票**只读**未写（`enabled=true`、`channels={"CHANNEL_000001":true}`、一把给 verifyadmin 的 Key 只落哈希）。本票的管理面接口未在开发库上跑过任何写操作。还原：无需还原。
2. 管理台里 DSH 执行体的允许模型：未动。还原：PATCH `/api/admin/agent-runtimes/dsh` 改回 `allowedModelKeys:["glm-5"]`。
3. 容器后端 `/home/vscode/.cache/yingce-server`：**未重建、未重启**（本票只用 `go test` 编译临时二进制，没有干扰并行票在用的共享后端）。还原：无需还原。

上下文占用自报：约 60%（读 PLAN / RESEARCH / SUMMARY 模板 + 后端 app/handler 关键位置与前端 admin 壳子；测试输出只取末行与失败摘要，没有把整段日志灌进上下文）。
