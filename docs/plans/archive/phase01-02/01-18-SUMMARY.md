---
phase: "01"
plan: "18"
status: complete
commits: 1
duration: 35m
requirements-completed:
  - REQ-01
batch: 01-18
batch-check-rounds: 1
---

> 状态更正：本票的阻碍目标已由 01-21 关闭（本票实现成立，阻塞项在后续票清偿）。

## One-liner

在容器内装上真实 dsh 0.2.2-rc.5，把 yingce profile 的模型流量真正指到影策系统渠道代理（补 `agent-default-model` 覆盖），给 dsh adapter 加版本探测并修掉「成功路径 stderr 被判成 runtime_error」的实测 bug，落地 `scripts/verify-dsh-e2e.mjs` 并真跑 3 轮：① assistant 事件、② 计费订单 3/3 成立，③ 工具经影策 MCP server 的回执 0/3——Go 侧没有 `ServeCloudAgentMCPStdio` 的进程入口，判据 ③ 结构阻塞。

## Accomplishments

- **真实 DSH 装配**：容器内 `npm install @deepseek-ai/dsh@0.2.2-rc.5`（`/home/vscode/dsh-install`），`dsh --version` = `0.2.2-rc.5`；profile 落在 `$DSH_HOME/profiles/yingce`（bundle 从 dsh 安装锚点解析，无需 profile 自己的 node_modules），`dsh --profile yingce --dump-config` 合成通过。
- **模型流量真的走影策渠道代理**（3 轮实测）：DSH → `/api/ai/system/CHANNEL_000001/chat/completions` → glm-5 返回真实回复；计费切面每轮落 8 条订单记录。
- **TRANSLATORS 逐类对真实 DSH 核对完毕**（T1 done 判据达成）：实测字段名与取值全部与翻译表一致，**无需改翻译表**；`bridge_error` / `approval_wait` 实测零命中（DSH 的 `--json` 投影不产生），按票面要求保留不删。
- **新增真实采样用例**（`dsh.test.mjs`）：读 `YINGCE_DSH_SAMPLE` 指向的真实 NDJSON，逐类断言字段名/取值/投影种类，并断言「真实输出里不出现翻译表未覆盖的 type」。
- **H1 变成可重复执行的命令**：`node scripts/verify-dsh-e2e.mjs`（前置不齐打印 SKIP 并 0 退出；齐备时真跑并逐类打印实测字段名）。

## 实测字段名（3 轮一致）

| 类 | 实测字段 | 备注 |
| --- | --- | --- |
| session | `type, sessionId, cwd` | sessionId 是 `session-<uuid>` |
| status | `type, phase, turn` + `step` / `usage` / `reason` | phase ∈ turn_start / step_start / step_end / turn_end；step_end 带 usage（inputTokens/outputTokens/totalTokens/cacheReadTokens） |
| thinking / text | `type, text` | |
| tool_call | `type, callId, tool, input` | tool 是 DSH 工具名（`read` / `list_mcp_resources`） |
| tool_result | `type, callId, status, result` + 可选 `error` | **实测差异**：`status=error` 时 `error` 可缺省（MCP 断连只有 result 文本；FS 错误才带 `{name, code}`）——翻译表只按 `status` 选 kind，不受影响 |
| final | `type, sessionId, reason, text` | reason 为 turn/end 的 reason 对象 |
| error | `type, message` | 成功路径未观察到（headless `fail()` 与 `--json` 用法错误才写） |
| bridge_error / approval_wait | — | 实测零命中；DSH `--json` 投影不产生，保留在表里 |

## Deviations

- **[R1 - bug]** dsh adapter 把**成功路径**上的 stderr 一律发成 `runtime_error`：真实 dsh 0.2.2-rc.5 在成功时也会写 stderr（实测：MCP 客户端启动失败会重试并逐行写诊断，退出码仍 0、`final.reason.kind` 仍 `completed`），旧实现会把成功的一轮判成失败且不发 settled。已改为「已发错误事件 / 退出码非 0 / 零投影事件」才判失败，成功路径的诊断走 `diagnostics` 汇（合成 settled 时挂 `payload.stderr`，DSH 自己的 final 已投影时写 stderr 汇）。补 2 条反例测试。
- **[R1 - bug]** `verify-dsh-e2e.mjs` 首版在单轮挂死（上游流式停滞）与后端偶发 `fetch failed` 时直接中止整轮；已改为按轮失败计 + 订单查询重试 3 次，保证 `pass=k/n` 与采样落盘始终产出。
- **[R2 - missing]** profile 缺 `agent-default-model` 覆盖：dsh-base 默认 `deepseek-official / deepseek-flash`，不覆盖则模型流量根本不经影策代理（票面 T1 action 明确要求「先让 profile 真的把模型流量指向影策系统渠道代理」，改动在 `files_modified` 内）。
- **[R4 - 升级，阻塞本票]** 判据 ③「工具经影策 MCP server 执行且有回执」在当前代码下**结构不可达**，超出 `files_modified`，未自动补齐：
  1. `ServeCloudAgentMCPStdio` 全仓**零调用者**——没有 Go 进程入口可作 `YINGCE_MCP_BRIDGE_CMD`（`backend/cmd/` 下无对应命令，handler 无对应路由）；实测 MCP server 以 `缺少 YINGCE_MCP_BRIDGE_CMD` 退出码 1 收场。
  2. 即使补入口，`ExecuteCloudAgentMCPTool` 要求「该 run 当前有已声明的待执行工具调用（`state.CallIndex`）且名称/参数与模型声明一致」——这是刻意的安全边界（MCP 不能凭空执行）。DSH adapter 路径没有 Go run 的已声明调用，模型自选的 MCP 调用会被 `运行 X 当前没有待执行的工具调用` 拒绝。
  → 需要 plan 层决策（新增 Go 桥入口 + 是否为 MCP 直驱开一条受控执行路径），不在本票范围内。
- **环境修复（不入库）**：容器内安装 dsh；因系统渠道 API Key 通道**没有 HTTP 管理路由**（只有 SystemSetting 行 `system_proxy_api_key_auth`），直接在验证数据目录的 SQLite 里写该行开启 `CHANNEL_000001` 的 API Key 鉴权并签发一把 Key（明文只落容器 `/tmp/dsh-e2e-setup/apikey.txt`，不入库、不进日志）。

## 判据实测结果

- `node --test backend/internal/agent/dramagon/adapters/dsh.test.mjs`（带真实采样 `YINGCE_DSH_SAMPLE=.local/cache/dsh-e2e/dsh-sample.ndjson`）：**22 pass / 0 fail**。
- `node scripts/verify-dsh-e2e.mjs`：**`pass=0/3`、`DSH_E2E_FAIL`**，三轮失败原因唯一且一致：MCP server 不可用（无 Go 桥）+ 无 `mcp__yingce__*` 执行回执。①②两轮均成立（原始 `text` 事件 + adapter 回灌 `message_delta`；窗口内 8 条订单记录）。

## 观察（Deferred，不属本票）

- **DSH 驱动的系统渠道订单大量落 `uncertain`**：每轮 8 条里多数 `status=uncertain`、`error=系统渠道响应读取失败，费用状态待核对`；同一代理用 curl 直连（流式）则正常 `settled`（actual=1000）。说明 DSH/pi-ai 客户端的流式读取方式会让代理侧判定「响应读取失败」。判据 ② 只要求订单产生，故未判失败，但结算质量需单独跟进。
- **一轮上游停滞**：首轮验证时 DSH 原始运行 240s 未结束（挂死，已强杀进程树）；后续两轮用 150s 上限重跑均正常。

## Known Stubs

None — 本次落地无占位实现。`TRANSLATORS` 里的 `bridge_error` / `approval_wait` 两条在真实 DSH 上零命中，保留是票面明确要求（不得因「未观察到」删类），不是占位。

## Threat Flags

- 环境侧：验证数据目录的 `system_proxy_api_key_auth` 被开启（`enabled=true` + `CHANNEL_000001`）并签发一把 Key；这是**验证数据目录内的环境准备**，仓库代码与 profile 均不含任何密钥。
- `verify-dsh-e2e.mjs` 会把 `deploy/dsh/profile-yingce/{package.json,cordis.patch.yml}` 同步覆盖到 `$DSH_HOME/profiles/<profile>`（保证被验的就是入库那份补丁）；同名自定义 profile 的这两个文件会被覆盖。

## Self-Check: PASSED

- key files 在盘：`backend/internal/agent/dramagon/adapters/dsh.mjs`、`backend/internal/agent/dramagon/adapters/dsh.test.mjs`、`deploy/dsh/profile-yingce/cordis.patch.yml`、`scripts/verify-dsh-e2e.mjs`。
- 提交 `6d91b2c4f676269a5d7f7c21bfb02ed8db24825a`（`feat(01-18): …`）在当前分支 `feat/phase-01-modular-agent-runtime` 的历史里（`git rev-list` 实测），仅含本票 4 个文件，`git show --diff-filter=D` 零删除。
- 上下文占用自报：约 300k tokens。
