---
phase: "01"
plan: "01-22"
status: complete
commits: 1
duration: "38m"
requirements-completed: [REQ-09]
batch: "01-22"
batch-check-rounds: 1
---

## One-liner

console 操作台的 budget / routing / facade 三处职责获得真实生产调用者，G-01-13 从「存在+测试绿+零消费」降为「已接线 + Supervisor spawn 路径显式 deferred」。

## Accomplishments

- **T1 console/budget.go**：步数上限归一化与判超算术迁入 console（准入归一化与三处闸同源，口径不漂移）。
- **T2 console/routing.go**：执行路由判定（受管模型齐备 → 桥形态 / 否则 adapter 形态）迁入，并真实拒绝矛盾输入（adapter 与团队编排同时声明 / 无模型无 adapter / adapter 未注册）。
- **T3 console/console.go + app/service.go**：装配面承载预算与路由；组合根（`app/service.go`）装配操作台一次（照 `defaultHooks` / `taskBilling` 的宿主装配形态）。**Supervisor 的生产 spawn 路径本票显式 deferred 到 phase 02**（登记在 registry/deferred）。
- **T4 app/cloud_agent_run_admission.go**：run 准入接线——准入逻辑只移不抄，避免两份真相。

## Task Commits

- t1..t4: 3dbc0af3 feat(01-22): G-01-13 收口 - console budget/routing/facade 生产接线

## Files

- created: `backend/internal/agent/dramagon/console/admission_test.go`（154 行，三条守卫测试）
- modified: `backend/internal/agent/dramagon/console/budget.go`、`backend/internal/agent/dramagon/console/routing.go`、`backend/internal/agent/dramagon/console/console.go`、`backend/internal/app/cloud_agent_run_admission.go`

## Verification（票面 verify 的实测结果）

| 判据 | 退出码 | 末行 |
| --- | --- | --- |
| `go -C backend test -count=1 -run "TestConsoleWiring\|TestCloudAgentPolicy" ./internal/app/` | 0 | `ok` |
| `go -C backend test -count=1 ./internal/agent/dramagon/console/` | 0 | `ok` |
| `go build ./...`（backend 全量） | 0 | （无输出） |

- `go -C backend test ./internal/app/` 全量：仅剩 **3 个既存音频计费失败**（`TestMeasureCompleteAudioOrigin` / `TestResolveAudioOrderFromPersistedOutput` / `TestAudioSettlementFromStagedDelivery`）——本票未触碰音频测量代码，已在基提交 `46b453c7` 复现同样失败 → 既存环境噪音，待用户对计费口径拍板（D-25 / E4）。

## 守卫测试（「移除即红」）

| 守卫 | 移除什么会红 |
| --- | --- |
| `TestConsoleWiringFacadeAssembledAtCompositionRoot` | 组合根装配点 |
| `TestConsoleWiringBudgetAdmissionFollowsFacadePolicy` | 准入预算调用 |
| `TestConsoleWiringRouteAdmissionRejectsAdapterTeamConflict` | 准入路由调用 |

## Deviations

- **D1（用户拍板）**：G-01-13 收口方式选「接线」而非「记录降级」——用户 2026-12-06 拍板 A。Supervisor spawn 路径是本票唯一的 deferred 分项，已在 console.go 内显式标注。
