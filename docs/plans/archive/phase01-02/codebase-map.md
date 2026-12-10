# Codebase Map(入口级)

> 生成:2026-12-03,服务 phase 01 拆票/预审/执行/verify。入口级轻量,过期丢掉重做。
> 依据:CodeGraph 索引(4,168 文件)+ 本 phase 调研(01-CONTEXT.md specifics F1–F13)。

## 目录入口

| 单元 | 入口 | 说明 |
| --- | --- | --- |
| `backend/cmd/server/main.go` | 主服务启动 | 12 个 `Ensure*` 播种(:86-124);`RegisterCanvasAPI`(:144);`StartWorker`(:157) |
| `backend/internal/handler/api.go` | 全部路由注册 | 76 行 / 54 个 Register*;`:66-68` 短剧 feature 门 |
| `backend/internal/app/service.go` | 组合根 | `newService`(:165);域字段(:54-93);worker 启动(:212-223);5 个 task coordinator(:56-60) |
| `backend/internal/agent/runtime/runtime.go` | Agent 桥契约(协议层) | `Bridge`(:29) `ProcessRequest`(:35) `Run`(:63) `StartBridge`(:163) `ReadOutput`(:204) `acquireAgentProcess`(:345) |
| `backend/internal/app/cloud_agent_pi_runtime.go` | 唯一 runtime 分叉点 | `runCloudAgentPi`(:35),`:45` 判 `YINGCE_AGENT_URL` |
| `backend/internal/app/cloud_agent_pi_bridge.go` | 治理层(零改动) | `cloudAgentPiTool`(:320) `cloudAgentPiEvent`(:566) |
| `backend/internal/app/cloud_agent_pi_model.go` | 治理层(零改动) | `cloudAgentPiModel`(:86) |
| `backend/internal/app/finance.go` | 计费稳定面 | `taskBillingOrder`(:495) 五个薄委托(:1089-1106) |
| `backend/internal/app/task_terminal.go` | 计费 seam | `taskBillingLifecycle`(:32) 终态协调器(:17) |
| `backend/internal/auth/host.go` | 认证插件缝 | `Host`(:17) `nopHost`(:31) |
| `backend/internal/agent/architecture/` | 架构门禁 | `check.go:77` `ast.go` `baseline.json`(S0 落点) |
| `backend/internal/database/migrations.go` | 迁移链 | `CurrentSchemaVersion`(:16) 账本不可删条目(apply 拆 on/off 例外) |
| `web/src/lib/workspace-route-modules.ts` | 前端 import 站点(唯一) | 17 个 `preloadableLazy` 条目(S6 gate 落点) |
| `web/src/router.tsx` | 前端路由 | `:11` StudioOpening 静态 import;`:126-143` devRoutes 摇树模板 |
| `web/vite.config.ts` | 构建 | define(:20-26) codeSplitting(:51-85) |
| `yingce-agent/` | Node 容器运行时 | `server.mjs` spawn(:87-156);与 runtime 松耦合(仅 stdin/stdout NDJSON) |
| `backend/agent-runtime/pi/` | 现有 Node runtime | 549 行;DSH adapter 落地后降为 adapter |

## 关键入口符号(名字即可)

- 任务链:`CreateTask` → `taskWorkerCoordinator` → `processClaimedTask` → `taskRouteExecutor.execute` → `taskTerminalCoordinator` / `taskLifecycleCoordinator`;repo 层 `ClaimNextTask`/`RenewTaskLease`/`ReleaseTaskLease`
- 资产链:`assets.ResolveAccess` / `assets.CollectDocumentResourceReferences` / `deleteUserAssetWithResources` / 三个资源 worker / `storage.PutOSSObject`
- 切面:`taskBillingLifecycle`(4 方法)/ `taskBillingRepository`(7)/ `auth.Host`(11)/ `platform.Host`
- Agent:协议层 5 符号(runtime.go)/ 治理层 3 符号(app)/ coordinator Bridge 构造(:388)
- 前端 feature:`RequireFeature`(router 13 处)/ `use-user-store.features`(14 键)/ `require-feature.tsx`(FeatureKey 仅 8 键,与后端 14 键不一致)

## 禁区清单

`.worktrees/` `node_modules/` `web/dist/` `plugin-packages/*.yingce-plugin`(构建产物) `.local/` `.codegraph/` `vendor/` `backend/internal/third_party/`
git 历史慎触:`docs/`(doc1201 线独立演进);迁移链(migrations.go 账本条目禁删,见 CONTEXT D-11/F9)

## 工具优先级

1. `mcp__codegraph__codegraph_explore`(或 CLI `codegraph explore/node/callers -p .`)
2. 定向 Read(带 offset/limit)
3. `rg` 定向 glob(带 path 与条目上限)
4. 全目录 grep:禁
