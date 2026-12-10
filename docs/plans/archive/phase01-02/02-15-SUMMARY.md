---
phase: "02"
plan: "02-15"
status: complete
commits: 2
duration: "46m"
requirements-completed: [REQ-19, REQ-11]
batch: "02-15"
batch-check-rounds: 1
---

## One-liner

管理台配好的执行 Agent 配置**真的被 run 消费**：点名已配置执行 Agent 的 run 由配置定渠道与模型、越界请求被拒并给可读原因、没带模型就用配置默认模型；顺带修掉一个**真实产品缺陷**——任务级模型下拉选出来的「渠道::模型」编码形态此前会被运行时模型校验直接拒掉，导致面板里选任意任务级模型整轮 run 必失败。

## Accomplishments

- **T1 后端绑定（`backend/internal/app/cloud_agent_runtime_binding.go`，新增 229 行）**
  - `applyAgentRuntimeBinding`：在 `cloud_agent.go` 的请求校验**之前**挂钩。
  - 判定顺序：① 任务级模型与逻辑模型互斥 → 拒绝；② **没有配置行 → 只做模型归一，不绑定渠道/范围**（未配置的执行 Agent 行为逐字不变）；③ 已停用 / 未绑渠道与默认模型 → 拒绝；④ 逻辑模型 → 拒绝。
  - 模型来源优先级：任务级模型 > 请求里的渠道模型键 > 配置默认模型。
  - 允许范围检查 + `repo.ChannelModelByKey(channelID, resolved)` 的归属与启用检查（渠道停用 / 模型不属于该渠道都拒）。
  - 写回 `req.ChannelID` / `req.ChannelModelKey` / `req.Model` / `req.LogicalID=""`。
- **T2 任务级模型归一（真缺陷修复）**：前端选项的编码形态 `CHANNEL_000001::glm-5` 在服务端归一成运行时认的**裸模型键** `glm-5`，并落到请求的渠道模型键上。此前编码形态会被 Pi `/model` 桥的模型标识校验直接拒掉（实测报错 `Pi 模型标识与运行配置不一致: got "CHANNEL_000001::glm-5", want "glm-5"`）。
  - `writeCloudAgentTaskModel` 写的是 `RunConfig` 的**副本**，不改调用方指针（防副作用外溢）。
- **T3 前端范围收窄（`web/src/lib/agent-runtime.ts` + `canvas-cloud-agent-panel.tsx`）**：模型下拉按「本轮运行渠道 + 执行 Agent 允许范围」两道收窄；切换执行 Agent 后落在新范围外的选择会被清掉。
- **T4 单一事实源（`web/src/lib/channel-model.ts` 新增）**：渠道模型编码规则（`::` 分隔、编解码、名称）下沉到 lib，`stores/config-model-options.ts` 与 lib 共用同一份来源，不再各写一份。

## Task Commits

- t1..t4: 11e759ee feat(02-15): 执行 Agent 配置的生产消费 - run 按配置定渠道/模型 + 任务级模型归一
- 迁移清单补漏（**由门禁打回**，同票范围）: 9aa6e270 fix(migrate): agent_runtime_configs 补进 sqlite→postgres 迁移清单 - 迁移覆盖门禁报错

## Files

- created: `backend/internal/app/cloud_agent_runtime_binding.go`、`backend/internal/app/cloud_agent_runtime_binding_test.go`、`web/src/lib/channel-model.ts`
- modified: `backend/internal/app/cloud_agent.go`（绑定挂钩）、`backend/cmd/migrate-sqlite-postgres/main.go`（补 `agent_runtime_configs`）、`web/src/lib/agent-runtime.ts`（范围函数）、`web/src/stores/config-model-options.ts`（改用 lib 单一来源）、`web/src/components/canvas/canvas-cloud-agent-panel.tsx`（下拉收窄 + 切换清理）、`web/test/agent-runtime-console.test.ts`（11 → 15 条）

## Verification（票面 verify 的实测结果）

| 判据 | 退出码 | 结果 |
| --- | --- | --- |
| `go -C backend test -count=1 -run "TestAgentRuntimeBinding" ./internal/app/`（容器内，gcc 可用） | 0 | `ok yingce/backend/internal/app 0.630s` · **9 条具名用例全 PASS** |
| `bun test web/test/agent-runtime-console.test.ts` | 0 | `15 pass` / `0 fail` |
| `node --test --test-reporter=tap web/test/agent-runtime-console.test.ts`（容器 Node 24） | 0 | `# pass 15` / `# fail 0` |
| `cd web && bun run typecheck` | 0 | （无输出） |

9 条后端用例（逐条 `-v` 实测）：未配置保持原行为 / 用配置默认模型 / 允许范围内的模型被接受 / 越界模型被拒 / 配置渠道优先 / 停用与未绑被拒 / 逻辑模型被拒 / 任务级模型归一 / 跨渠道任务级模型被拒。

**实机 A/B（curl，非单测）**：同一轮 run，编码形态 `CHANNEL_000001::glm-5` → 运行时报 `Pi 模型标识与运行配置不一致: got "CHANNEL_000001::glm-5", want "glm-5"`（失败）；归一后发裸键 `glm-5` → 整轮跑完。**这是本票要修的真缺陷，不是单测里编出来的场景。**

**迁移覆盖门禁**：`TestMigrationListCoversSchemaModels` 在 `agent_runtime_configs` 未登记时红 → 补进 `backend/cmd/migrate-sqlite-postgres/main.go`（9aa6e270）后转绿。该门禁是**仓库自带的机器判据**，不是新写的。

## Deviations

- **D1（票外文件）**：`backend/cmd/migrate-sqlite-postgres/main.go` 不在原票面 `files_modified` 内——但迁移覆盖门禁直接打回，不补就红 → 补入并单独提交（9aa6e270），已如实登记。
