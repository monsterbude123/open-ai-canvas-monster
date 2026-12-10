---
phase: 01
plan: 01-17
status: complete
commits: 5
duration: "50m"
requirements-completed: [REQ-06, REQ-09]
batch: "01-17"
batch-check-rounds: 3
---

## One-liner
dramagon 补齐 pi 的四个能力：新增 `session.mjs`（会话续跑 / 审批恢复）与 `compaction.mjs`（上下文压缩），`bridge-loop.mjs` 接线会话快照、压缩生命周期与三条插话路径；S17 四条判据落成环境门脚本 `scripts/verify-dramagon-pi-parity.mjs`，实测 `DRAMAGON_PI_PARITY_OK pass=3/3`。

## Accomplishments

- **会话续跑**：`request.sessionJSONL` 解析回运行时消息（首轮不再只有提示词一条），本轮新增的 user / assistant / toolResult / compactionSummary 按 Go 侧 `cloudAgentPiTurnSettled` 与 `cloudAgentInheritablePiSession` 认的形状写回 JSONL（每行 `{type:"message", message:{...}}`，assistant 带 `stopReason`）。每步结束、暂停前、收尾前各投一条 `session_snapshot`（只走桥回调），`settled` 的 `sessionFile` / `entries` 不再写死空值。
- **审批恢复**：暂停前把挂起的调用写成占位工具结果（`操作正在等待用户审批。`）并落快照；恢复的 run 带会话与恢复提示词进来，历史与挂起的调用都接得上（Go 侧 repair 用批准后的真实回执替换占位）。
- **上下文压缩**：按 `request.compaction` 的 `reserveTokens` / `keepRecentTokens` 估算历史规模，越线时发 `compaction_start` → 用 `purpose=compaction` 且不带 tools 的 `/model` 求摘要 → 老消息折叠成 `compactionSummary` 消息 → 发 `compaction_end`（带 `tokensBefore` / `estimatedTokensAfter` / `hasResult`）。切点吸附到「工具调用与结果不被劈开」的干净边界；压缩失败先发 `compaction_end(hasResult=false)` 再让本轮响亮失败，**不静默继续**；上游超窗标记就地压缩后重做同一步。
- **插话全覆盖**：本步送达的 `steeringMessages` 在「有工具结果」「本步无工具调用即收尾」「本步暂停」三条路径上都不再被吞（收尾路径改为再走一步，暂停路径写进快照）。
- **判据可执行化**：`scripts/verify-dramagon-pi-parity.mjs`（`PI_PARITY_E2E=1` 门）在同一画布连跑两轮（第一轮要求模型调需审批的写入工具并暂停，审批通过后第二轮带会话续跑），断言四条并打印 `DRAMAGON_PI_PARITY_OK pass=N/3`。

## Task Commits

- T1: `0dcd3328` feat(dramagon): 会话续跑 - 新增 session 模块解析并回写会话快照
- T2: `76ec5812` feat(dramagon): 上下文压缩 - 新增 compaction 模块按压缩策略折叠老消息
- T1+T2 接线: `d37017c2` feat(dramagon): 审批恢复与插话 - 桥执行环接线会话快照、压缩与三条插话路径
- T1+T2 用例: `99db1630` test(dramagon): 四个能力 - 桥执行环补具名用例并对齐会话快照事件断言
- T3: `2f0f3e9f` test(agent): S17 判据 - 新增 pi 能力四项判据环境门脚本

## Files

- created: `backend/internal/agent/dramagon/session.mjs`、`backend/internal/agent/dramagon/session.test.mjs`、`backend/internal/agent/dramagon/compaction.mjs`、`backend/internal/agent/dramagon/compaction.test.mjs`、`scripts/verify-dramagon-pi-parity.mjs`
- modified: `backend/internal/agent/dramagon/bridge-loop.mjs`、`backend/internal/agent/dramagon/bridge-loop.test.mjs`、`backend/internal/agent/dramagon/runtime_bridge.test.mjs`（偏差，见下）

## 批级检查（整批一次）

- **批级检查命令**：PLAN 的 `batch_verify` 两段（dramagon 测试 + parity 脚本）。第一段按本机可用形态跑 glob（见偏差 R4）。
- **跑了几轮**：3（首轮 parity 因画布上已存在同名节点导致模型不调写入工具 → 改唯一节点 id；次轮因日志层截断与「模型压缩后重发写入调用」各修一次；末轮全绿）。
- **这一轮修了什么**：
  1. 判据脚本首跑 1/1 绿后连跑 3 次全红：第一轮失败原因是画布已存在上一轮创建的 `parity-node-ALPHA-7`，模型不再调用写入工具 → 节点 id 改为每轮唯一。
  2. 第二轮 1/3：① 的边界判定用了「第一条带插话标记的请求」，而恢复后首个请求的报文被日志层截断（>128 KiB 追加截断标记、JSON 不再合法）导致误判 → 证据改为原始报文子串 + 以 `approval_decided` 事件的服务端时间戳划第二轮起点。
  3. 同一轮 1/3：压缩后模型把已执行过的写入调用重发一遍（压缩请求里带的是审批占位结果）→ 插话标记文本补上「节点已创建完成，不要再调用写入工具」，该插话正好是压缩后保留下来的近期消息。
- **最终实测输出**：
  - `node --test "backend/internal/agent/dramagon/**/*.test.mjs"` → `# tests 103 / # pass 102 / # fail 0 / # skipped 1`
  - `PI_PARITY_E2E=1 node scripts/verify-dramagon-pi-parity.mjs` → `DRAMAGON_PI_PARITY_OK pass=3/3`；每轮事件含 `context_compaction_requested` + `context_compacted`，模型请求 5 次（第一轮 2 次 + 第二轮 3 次：恢复首步 / 压缩 / 压缩后会话步），三轮 run 均 `completed`、审批各 1 次。

## Deviations from Plan

- [R4 - 命令形态] PLAN 的 `batch_verify` 第一段 `node --test backend/internal/agent/dramagon/` 在本机 Node v22.14.0 上失败（目录参数被当成模块加载，报 `Cannot find module .../dramagon`），与本票代码无关；可用形态是 glob：`node --test "backend/internal/agent/dramagon/**/*.test.mjs"`（01-11 已有同名记录）。票面命令未改，仅记录。
- [R1 - 测试] `runtime_bridge.test.mjs`（**不在票面 files_modified**）断言治理层投递事件恰为 `["tool_call","tool_result"]`，本票新增 `session_snapshot` 后失败 / Fix：过滤 `session_snapshot` 后仍断言原两事件，并新增「会话快照必须投给桥回调面」断言 / Files：`backend/internal/agent/dramagon/runtime_bridge.test.mjs` / Commit：`99db1630`。
- [R2 - 判据口径] 判据 ① 的证据通道是管理端上游调用日志的 `requestBody`（真正发给模型的那份报文）；日志层对 >128 KiB 的报文追加截断标记，JSON 不再合法，因此证据一律走原始报文子串，解析出的 `messages` 只用于诊断输出。
- [R2 - 环境配置] 压缩触发需要小窗口：脚本在受管渠道上注册一个「同上游模型、4096 上下文窗口」的渠道模型（`glm-5-parity`）供本次运行使用、跑完删除。压缩线因此落在约 2048 token，一条 4000 字插话就能确定性地把历史推过线，压缩是否触发不取决于模型随机性。渠道模型能力是环境配置，不是被验代码。
- [R2 - 判据口径] ① 额外要求「运行时自建的压缩请求带着第一轮历史」：压缩请求只由运行时用自己的会话历史拼出，只有真的解析了 `sessionJSONL` 才可能带上第一轮的工具调用——这一条把 ① 从「服务端历史兜底也能满足」收紧为「运行时确实接上了会话」。
- [R3 - 已知语义] 压缩摘要请求里带的是审批占位工具结果（Go 侧只对会话请求做 repair，压缩请求不做），摘要可能记成「调用仍在等审批」；会话请求不受影响（Go 侧会用真实回执替换占位）。与 pi 的会话形状一致，本票未改。

## Known Stubs

- `backend/internal/agent/dramagon/bridge-loop.mjs`（`/model` 请求体 `contextUsage` 仍为 `null`）——运行时估算只用于压缩触发与压缩事件，不冒充 pi SDK 的会话读数；前端 `context_pressure` 仍无来源。属事实陈述，阻不阻碍目标由 mm-gsd-verify 判。
- `backend/internal/agent/dramagon/compaction.mjs`（token 估算按 UTF-8 字节数 / 4）——只用于触发压缩，不用于对外读数；真实占用仍由 Go 侧与上游判定。

## Deferred Issues

- 01-11 记录的 stub「`steeringMessages` 只在有 toolCalls 的步后回灌」已由本票 T2 收口（收尾与暂停两条路径补齐）。
- 压缩请求里的审批占位结果（见 R3）若要换成真实回执，需要 Go 侧对压缩请求也走 `repairRuntimeUnansweredCalls`——属治理层改动，本票不认领。
