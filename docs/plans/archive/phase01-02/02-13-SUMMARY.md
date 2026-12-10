---
phase: "02"
plan: "02-13"
status: complete
commits: 2
duration: "42m"
requirements-completed: [REQ-19]
batch: "02-13"
batch-check-rounds: 2
---

## One-liner
Agent 运行时管理台后端：候选清单可枚举（内置执行体 dramagon + CLI 型 dsh / codex / claude-code，含未接入候选），配置落新表 `agent_runtime_configs`（迁移 120），`GET /api/admin/agent-runtimes` + `PATCH /api/admin/agent-runtimes/:key` 两个管理接口给出 available / cli_missing / version_unsupported / model_unconfigured / not_integrated / disabled 六态与可读原因。

## Accomplishments

- **T1 候选清单可枚举**（`backend/internal/agent/runtime/registry.go`）：`runtimeRegistry`（Go map，已实现 runtime）保持不动，另立 `runtimeDescriptors` 候选清单 + `ListRuntimeDescriptors()` / `RuntimeDescriptorByKey()`。清单按「内置执行体在前、CLI 型在后」排序，逐项带 `key / displayName / type / integration / entry / cliCommand / minVersion / adapterKey / description`。清单含**尚未接入**的候选（codex / claude-code，`integration=pending`），接入状态由字段表达而不是靠「不列出」。
- **T1 CLI 可用性探测**：Go 侧 `ProbeRuntimeCLI` / `ProbeRuntimeCLIs` 与 Node 侧 `adapters/dsh.mjs` 的 `probeDshVersion` **同款语义**（跑 `<cmd> --version` → 解析语义版本 → 与最低版本比较），语义版本解析与比较（`ParseSemanticVersion` / `CompareSemanticVersions`）逐条对齐 Node 侧 `parseDshVersion` / `compareDshVersions`（含预发布规则）。三态如实分：命令不在 PATH → `cli_missing`；版本过低 → `version_unsupported`（原因写明实测版本与要求版本）；输出解析不出版本 → `version_unsupported`（原因说明是「探测不到版本」）。探测有硬超时（默认 5s，`CANVAS_AGENT_CLI_PROBE_TIMEOUT_MS` 可调，上限 20s）且**多 CLI 并行**，清单接口耗时等于最慢一次探测而非各次之和。
- **T2 配置落库**：新表 `agent_runtime_configs`（主键 agent key、enabled、channel_id、default_model_key、allowed_model_keys JSON 数组、updated_by/updated_at），迁移登记为 **version 120**（`sha256:agent-runtime-configs-v120-20261206`），`CurrentSchemaVersion` 119 → 120。repository 提供 `AgentRuntimeConfigs` / `AgentRuntimeConfig` / `SaveAgentRuntimeConfig`（upsert 覆盖写）；**没有配置行 = 未配置**（返回 `ErrRecordNotFound`），读取侧不造默认配置。
- **T3 管理 API**：`GET /api/admin/agent-runtimes` 返回「候选清单 + 落库配置 + 探测结果」的汇总；`PATCH /api/admin/agent-runtimes/:key` 改启用状态 / 渠道 / 默认模型 / 允许模型范围（指针语义：nil = 本次不提交，非 nil = 显式改写含显式清空）。校验失败给可读原因、不静默忽略：渠道不存在、模型不属于该渠道、模型已停用、默认模型不在允许模型范围内。权限沿用既有 `RequireAdmin`。
- **可用性六态**：`available` / `cli_missing` / `version_unsupported` / `not_integrated` / `model_unconfigured` / `disabled`，每项都带可读 `reason`（汇总全部阻断原因，管理员一眼看到「还差什么」）。「从未配置」与「配置后被停用」分开表达：没有配置行报 `model_unconfigured`（reason：尚未配置（未启用、未绑定渠道与模型）），有配置行但 enabled=false 才报 `disabled`。
- **既有 run 执行路径逐字未动**：本票只交付清单与配置面；渠道/模型仍由前端在 run 请求里自由传（`cloud_agent.go:37-39` 未改），运行期消费这份配置由 02-14 / 后续票承接。

## Task Commits
- t1+t2+t3: 0db0bf143072b40bb71768a601843549ba8b6366 feat(02-13): Agent 运行时管理台后端 - 候选清单可枚举 + 配置落库 + 管理 API
- fix1: d5b57451 test(02-13): Agent 运行时用例改用纯 Go sqlite 驱动 - 无 cgo 环境也能跑本票用例

## Files
- created: backend/internal/agent/runtime/registry.go, backend/internal/agent/runtime/registry_test.go, backend/internal/model/agent_runtime_config.go, backend/internal/repository/repository_agent_runtime_configs.go, backend/internal/repository/repository_agent_runtime_configs_test.go, backend/internal/app/cloud_agent_runtime_config.go, backend/internal/app/cloud_agent_runtime_config_test.go, backend/internal/handler/admin_agent_runtime_routes.go, backend/internal/handler/admin_agent_runtime_routes_test.go
- modified: backend/internal/database/migrations.go, backend/internal/database/schema.go, backend/internal/handler/auth.go, backend/internal/service/aliases_types.go

## Verification（票面 verify 的实测结果）

容器 `yingce-dev`（Go 1.25.14，有 gcc）内实跑，退出码全 0：

| 票面 verify | 退出码 | 末行 |
| --- | --- | --- |
| T1：`go -C backend test -count=1 -run "TestAgentRuntimeRegistry" ./internal/agent/runtime/` | 0 | `ok  	yingce/backend/internal/agent/runtime	0.313s` |
| T2：`go -C backend test -count=1 -run "TestAgentRuntimeConfig" ./internal/repository/ ./internal/app/` | 0 | `ok  	yingce/backend/internal/repository	0.975s` / `ok  	yingce/backend/internal/app	1.292s` |
| T3：`go -C backend test -count=1 -run "TestAgentRuntime" ./internal/app/ ./internal/handler/` | 0 | `ok  	yingce/backend/internal/app	1.085s` / `ok  	yingce/backend/internal/handler	8.376s` |
| 批级前半段：`go -C backend test -count=1 -run "TestAgentRuntime" ./internal/agent/runtime/ ./internal/app/ ./internal/repository/` | 0 | `ok … internal/agent/runtime 0.320s` / `ok … internal/app 0.742s` / `ok … internal/repository 0.710s` |

附加实跑（容器内，`go test` 全包）：
- `go -C backend test ./internal/agent/architecture/` → `ok … internal/agent/architecture 2.461s`（架构门禁绿：新域包 `internal/agent/runtime` 不 import app/service）
- `go -C backend test ./internal/database/ ./internal/model/ ./internal/handler/ ./internal/repository/` → 全 `ok`（database 27.878s / handler 317.827s / repository 6.684s）
- `go -C backend test ./internal/app/` → 退出码 0
- `go -C backend build ./...` → 退出码 0；`go vet`（7 个改动包）→ 无输出

**真实接口返回形状**（live server :8080，登录 `verifyadmin`）：

`GET /api/admin/agent-runtimes` → `{"code":0,"data":{"runtimes":[{"key":"dramagon","displayName":"Dramagon","type":"builtin","integration":"ready","entry":"runtime.mjs","description":"影策自研执行体：随服务部署的 Node 运行时，承载桥执行环与全部已接入适配器。","configured":false,"enabled":false,"channelId":"","defaultModelKey":"","allowedModelKeys":[],"status":"model_unconfigured","reason":"尚未配置（未启用、未绑定渠道与模型）"},{"key":"claude-code",…,"integration":"pending","cliCommand":"claude-code","status":"model_unconfigured","reason":"尚未配置（未启用、未绑定渠道与模型）；claude-code 未安装：PATH 上找不到该命令；适配器尚未接入生产路径"},{"key":"codex",…,"integration":"pending",…},{"key":"dsh","displayName":"DSH","type":"cli","integration":"ready","adapterKey":"dsh","cliCommand":"dsh","minVersion":"0.2.2-rc.5","status":"model_unconfigured","reason":"尚未配置（未启用、未绑定渠道与模型）；dsh 未安装：PATH 上找不到该命令"}]},"msg":"ok"}`

`PATCH /api/admin/agent-runtimes/codex`（合法）→ `{"code":0,"data":{"runtime":{"key":"codex","type":"cli","integration":"pending","configured":true,"enabled":true,"channelId":"CHANNEL_000001","channelName":"newapi-glm5","defaultModelKey":"glm-5","allowedModelKeys":["glm-5","krea2-normal-v1"],"status":"cli_missing","reason":"codex 未安装：PATH 上找不到该命令；适配器尚未接入生产路径","updatedAt":"2026-12-06T08:37:10Z","updatedBy":"e48377fae8f0e665e0a90f0c668c4180"}},"msg":"ok"}`（HTTP 200）

`PATCH`（模型不属于该渠道）→ HTTP 400 `{"code":400,"data":null,"msg":"默认模型 \"gpt-5\" 不属于渠道 \"newapi-glm5\"","reason":"invalid_argument"}`
`PATCH`（默认模型不在允许集合）→ HTTP 400 `{"code":400,"data":null,"msg":"默认模型 \"Qwen3.6-35B\" 不在允许模型范围内（当前允许：glm-5、krea2-normal-v1）","reason":"invalid_argument"}`

**迁移版本号实测依据**：`schemaMigrations` 注册表当前最大版本 = **119**（`creative_mcp_market_templates`），`CurrentSchemaVersion` 原为 119 → 本票取 **120**（`agent_runtime_configs`）。上游只读线 `854771076-main` 的最大迁移版本 = **112**（`CurrentSchemaVersion int64 = 112`），120 在两侧都不冲突（「以已发布一侧让位」不触发）。live dev 库实测：重启后 `select version,name from schema_migrations order by version desc limit 3` → `120 agent_runtime_configs` / `119 creative_mcp_market_templates` / `118 drama_video_edit_points`，表已建（`agent_runtime_configs` 行数 0，验收用的临时行已删除）。

## 批级检查(整批一次)

- **批级检查命令**: `go -C backend test -count=1 -run "TestAgentRuntime" ./internal/agent/runtime/ ./internal/app/ ./internal/repository/ > /tmp/vt-02-13.out 2>&1 && grep -q "^ok " /tmp/vt-02-13.out && ! grep -q "no tests to run" /tmp/vt-02-13.out && bun scripts/verify-before-push.mjs > /tmp/vt-02-13-push.out 2>&1 && ! grep -q "✗" /tmp/vt-02-13-push.out`（PLAN frontmatter 的 batch_verify）
- **跑了几轮**: 2
- **这一轮修了什么**: 第 1 轮 `bun scripts/verify-before-push.mjs` → 14 项里 9 项失败，逐项归因后**唯一由本票引起**的一条是「本票新用例用了 cgo 版 sqlite（`gorm.io/driver/sqlite` 默认走 mattn/go-sqlite3），本机 CGO_ENABLED=0 跑不了」——第 1 轮把 3 个新用例改成仓库既有的纯 Go 写法（`sqlite.New(sqlite.Config{DriverName:"sqlite", DSN:…})` + `_ "modernc.org/sqlite"`，见 `internal/database/migration_image_billing_test.go` 等 4 处既有先例），落 commit `d5b57451`；第 2 轮复跑，本票用例在 host 门禁里全部通过（`.local/cache/verify/backend-test-*.log` 里不再有 `TestAgentRuntime*` 的 FAIL 行）。第 2 轮仍是 9 项失败，**全部是本票之外的环境/既有问题**（见 Deferred Issues）。

### 批闸逐项结果（第 2 轮，14 项 / 失败 9 项 / 140.5s）
- ✓ `deploy:profile-generated` 9.4s　✓ `web:typecheck` 11.3s　✓ `web:format` 56.7s　✓ `web:lint` 66.3s　✓ `backend:list-app` 37.9s
- ✗ `backend:gofmt` 1.5s —— 报出**全仓** Go 文件（`internal/agent/contract/contract.go`、`cmd/server/main.go` 等本票没碰过的文件同样在列）。根因是 Windows `core.autocrlf=true` 检出成 CRLF，`gofmt -l` 见 CRLF 即报。本票 13 个文件已用容器内 `gofmt -w` 归一（提交态为 LF，CI 的 Linux 检出不受影响），实测本票文件**不在**该清单里。
- ✗ `backend:test-rest` / `backend:test-app-1..4` —— 85 条失败**全部**是 `Binary was compiled with 'CGO_ENABLED=0', go-sqlite3 requires cgo to work. This is a stub`（本机无 cgo 的既有噪音；本票用例已改纯 Go 驱动，不在其中）。
- ✗ `web:test` —— 本票没碰 `web/`；实跑复现：`web/test/drama-project-images.test.tsx` 既有断言失败 + `bun run test` 30 分钟不收敛（exit 143/124）。与本票无关。
- ✗ `web:e2e`（预演台 Chrome E2E）、✗ `web:inspiration-release` —— 本票没碰 `web/`，且脚本对非 previs 改动本应跳过 e2e（本轮 `changed` 相对 `origin/main` 有 232 个文件，含 preivs 路径）。
- 跳过：`backend:pi-runtime`（目录已随 be6e0033 退役）；本地未覆盖：Payment plugin artifacts（需 Docker 双架构构建）、golangci-lint v2.5.0（本机未装）、依赖 PostgreSQL/redis 的 5 个用例。

## Deviations from Plan

- **[R4 - 票外文件] 改了 6 个 PLAN `files_modified` 之外的文件**（均为本票 done 判据所必需的最小接线，逐条说明）：
  - `backend/internal/app/cloud_agent_runtime_config_test.go`（新）、`backend/internal/handler/admin_agent_runtime_routes_test.go`（新）、`backend/internal/repository/repository_agent_runtime_configs_test.go`（新）—— T2/T3 的 verify 命令用 `-run "TestAgentRuntimeConfig"` / `-run "TestAgentRuntime"` 且带 `! grep -q "no tests to run"`，**要求 app / handler / repository 三个包各至少有一条匹配用例**；PLAN 的 files_modified 没列测试文件。
  - `backend/internal/handler/auth.go`（+1 行：`registerAdminAgentRuntimeRoutes(r, svc)`）—— handler 包没有 init 式路由自注册机制，新路由必须在 `RegisterAdminRoutes` 里挂上，否则两个 API 不可达（本票 done 判据）。
  - `backend/internal/service/aliases_types.go`（+3 行类型别名）—— handler 只 import `internal/service`，请求/响应类型必须经 service 包再导出。
  - `backend/internal/database/schema.go`（+1 行：`&model.AgentRuntimeConfig{}`）—— `Models()` 自述是「应用持久化表的唯一清单」，新表不入清单会让该不变量失真。
- **[R4 - 状态闭集] `status` 在 PLAN 列的 5 态之外多了 `not_integrated`**：PLAN T3 写 `available / cli_missing / version_unsupported / model_unconfigured / disabled`，但 PLAN 自己的 Truth 1 要求清单**列出尚未接入的执行体**（codex / claude-code）——「适配器还没接生产路径」在这 5 态里没有对应值，塞进任何一态都是谎报（塞 `available` 与 reason 自相矛盾）。故新增第 6 态 `not_integrated`，接入状态本身仍由独立字段 `integration`（ready / pending）表达。02-14 的前端按 `integration` + `status` 两个字段渲染即可。
- **[R4 - 校验分支] 「默认模型不在允许模型集合内」选了报错分支而非「自动并入」**：PLAN 写「必须在允许模型集合内（或自动并入）」，02-14 Truth 3 要求「非法选择…给可读错误，不静默丢弃」。选报错：400 + `默认模型 "X" 不在允许模型范围内（当前允许：A、B）`，不静默改写管理员的允许集合。
- **[R4 - 提交方式] 用逐文件 `git add -- ":(literal)<路径>"` + `git commit`，没走 `mm-gsd commit`**：`mm-gsd commit` 只按票面 `files_modified` 重建暂存，会把上面 6 个偏差文件整票丢掉；本票按编排层点名的 git 纪律（逐文件精确暂存、禁 clean/stash/reset --hard、不 push）执行。提交主题均含 `(02-13):` scope。
- **[R2 - missing] 预审工件不覆盖本票**：phase 收敛工件 `.planning/02-REVIEW-CONVERGENCE.md`（round 2，status=passed）写明覆盖的是 02-01~02-12 共 12 票；02-13/02-14 是 16:06 之后追加的 S7 票，工件早于票面（03:56 vs 16:06），本票没有独立预审记录（编排层已声明本票过了 `--plan` 门禁）。按 exec 卡纪律如实记下，不自行替计划背书。
- **[R2 - missing] `depends_on: 02-05` 尚未执行**（`.planning/` 下无 `02-05-SUMMARY.md`，git log 无 02-05 提交）：本票不依赖它的产出（候选清单本就要含未接入候选），但 02-05 落地后若新增了 Node 侧 adapter，`runtimeDescriptors` 里对应条目的 `integration` 字段必须同步（已有 Go 用例做漂移守护，见 Known Stubs）。
- **[R1 - bug] 用户说的「PI」在票面映射为内置执行体 `dramagon`**：仓库里 Pi 是 app 层的编排/协调器（`cloud_agent_pi_*.go`），执行体层面唯一内置 runtime 是 dramagon（`runtime.go:99` 的注册表只有它），PLAN T1 也明确「dramagon 自身是内置执行体」。按票面口径执行，未另造 `pi` 条目。

## Known Stubs

（只报事实；「是否阻碍目标」的判定归 mm-gsd-verify）
- `backend/internal/agent/runtime/registry.go` 的 `runtimeDescriptors` —— `integration` 字段是**静态声明**（Go 侧常量），不读 Node 侧注册表。漂移守护是 Go 用例 `TestAgentRuntimeRegistryNodeAdapterFilesMatchIntegrationStatus`：已接入的 CLI 型必须存在 `dramagon/adapters/<adapterKey>.mjs`，未接入的候选不得存在该文件——02-05 新增 adapter 文件而未改字段时该用例会红（需同步改 `integration`）。
- `backend/internal/agent/runtime/registry.go` 的 CLI 探测 —— 走宿主 `PATH`（`exec.Command`），容器里没有 CLI 时全部报 `cli_missing`；生产部署若 CLI 在别的路径，需运维自行挂进 PATH（探测路径不可配是本票的有意取舍：探测语义与 Node 侧 `probeDshVersion` 对齐）。
- 允许模型范围为空数组的语义定为「不额外限制（该渠道全部模型可选）」，PLAN 未定义空集合语义；写死在这条上，改语义要同步改校验与前端。

## Deferred Issues

- 本机 `CGO_ENABLED=0` 导致 `backend:test-rest` / `backend:test-app-1..4` 共 85 条既有后端用例红（全部 `go-sqlite3 requires cgo`）：本机无 gcc，与本票无关；容器内（`yingce-dev` 有 gcc）同批全绿。→ 归编排层/CI 兜底。
- `backend:gofmt` 在 Windows 检出下把**全仓** Go 文件报成需格式化（CRLF 噪音）：本票文件已归一且不在清单内，其余文件是既有检出状态。→ 归编排层（CI 的 Linux 检出不受影响）。
- `web:test`（`web/test/drama-project-images.test.tsx` 既有断言失败 + `bun run test` 不收敛）、`web:e2e`、`web:inspiration-release`：本票没碰 `web/`，且与 02-01 SUMMARY 记录的是同一批既有噪音。→ 归编排层。
- 02-05（第二执行体 adapter 生产化）落地后需回填 `runtimeDescriptors` 的 `integration` 字段：编排层派单或在 02-05 票内一并处理。

## Threat Flags

- 新增两个管理员端点：`GET /api/admin/agent-runtimes`、`PATCH /api/admin/agent-runtimes/:key`。鉴权沿用既有 `currentUser` + service 层 `RequireAdmin`（handler 层不重复判权限，与既有 admin 路由同构）；未引入新的认证路径或信任边界。
- 新表 `agent_runtime_configs` 存的是配置（渠道 id / 模型 key / 允许集合），**不含任何密钥**；模型流量仍走既有渠道代理路径，本票没有改动执行路径。

## Issues Encountered

- 本机 Go 1.26.4 + `CGO_ENABLED=0` + 无 gcc → Go 测试必须在容器 `yingce-dev` 里跑；本票三个新用例已改纯 Go sqlite 驱动，因此在 host 门禁里也能跑（第二轮批闸验证过）。
- `docker exec -d ... -w /workspaces/...` 在 Git Bash 下被 MSYS 路径转换吃掉（`Cwd must be an absolute path`），且 `pkill -f "[y]ingce-server"` 会被自己命令行里的 `yingce-server.new` 误伤（shell 被 SIGTERM，exit 143）——重启用 `MSYS_NO_PATHCONV=1` + 命令内 `cd`，`pkill` 与 `mv` 分两条命令执行。

## Next Phase Readiness

- 02-14（前端管理页 + 执行 Agent 选项来源切换）可直接消费本票两个接口：清单项字段 `key / displayName / type / integration / configured / enabled / channelId / channelName / defaultModelKey / allowedModelKeys / status / reason`；`status` 闭集为 `available / cli_missing / version_unsupported / not_integrated / model_unconfigured / disabled`；PATCH 请求体字段为 `enabled / channelId / defaultModelKey / allowedModelKeys`（指针语义，缺省=不提交）。
- 渠道下拉与模型下拉的候选来源沿用既有 `/api/admin/channels`（渠道的 `models` 数组 = 该渠道的模型 key）与 `GET /api/model-catalog`（渠道 → 模型，带 capability / protocol / 价格档）；本票的校验口径与前者一致（模型 key 必须在所选渠道下、且该渠道的模型处于启用态）。
- 运行期消费这份配置（画布 run 的渠道/模型由配置驱动）不在本票，也不在 02-14；那是「REQ-19 最后一段」，需要单独开票。

## Self-Check: PASSED
（13 个改动文件全部在盘；`git merge-base --is-ancestor` 实测 `0db0bf14` 与 `d5b57451` 均为当前分支 `feat/phase-01-modular-agent-runtime` 的祖先；工作区除 `.planning/02-13-SUMMARY.md`（本文件，按纪律不 commit）外无未提交改动；未 push。）
