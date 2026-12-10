---
phase: "01"
status: shipped
summary: 影策核心收敛 + 全局切面化 + Deploy 档位 + 自研 Dramagon Agent Runtime 落地，MVP 判据（真实渠道跑通任务 + 计费入账 + 工具回执）经可执行命令验证成立
delivered: https://github.com/monsterbude123/open-ai-canvas-monster/pull/2
product_surface: REQ-01..REQ-13
superseded_pr: https://github.com/monsterbude123/open-ai-canvas-monster/pull/1（CLOSED，已由 PR #2 承接：同分支重开，正文按开发者/管理员视角重写，无截图，含部署段）
docs_synced: yes
date: 2026-12-06
---

## 交付内容

影策从「一个大包 + 一个 pi 执行进程」改造为「核心收敛 + 切面化 + 可插拔模块 + 自研 Agent 运行时」，并给每一条阶段完成判据配了**可执行命令**（`scripts/verify-*.mjs`），使「阶段是否达成」不再依赖人读表判断。

用户现在能消费的：
- **画布 Agent 面板**：选执行 Agent（dsh）+ 受管文本模型，发起任务 → dramagon 执行环 → 影策系统渠道代理 → 计费切面记账 → 画布工具执行 → 事件回灌 → 面板渲染助手气泡（devcontainer 实测：助手正确报出画布 16 个节点）
- **创作页图片生成**：受管渠道 `krea2-normal-v1`（image / openai-image / image_usage 计费），端到端出图，1000 微积分/张已记账
- **管理面渠道与模型**：受管渠道（系统渠道代理 + API Key 通道）、模型目录（能力/协议/价格档）、Deploy 档位（构建期常量表 + 前端 gate import 站点）
- **团队模式**：manager + worker 经 mailbox 协作完成任务（宿主编排，成员不直连）

## 交付清单

| 项 | 状态 | 证据 |
|---|------|------|
| 代码合并 | done | **PR #2 OPEN**（`feat/phase-01-modular-agent-runtime` → `main`，74 commit；PR #1 已 CLOSED，由 #2 承接）。fork 侧 CI 9 个 job 全绿；等上游 review 与合并 |
| 测试通过 | done | LF 检出（= CI 同口径）门禁：web:test 3829 pass / 0 fail；web:typecheck ✓ web:lint ✓ web:format ✓ backend:gofmt ✓ backend:test-rest ✓ backend:test-app-2 ✓；dramagon Node 45+ 测试 0 fail；七条阶段判据脚本逐条独立复验（S8_OK / S13_PARTIAL pass=3/3 / CONSOLE_POLICY_OK pass=3/3 / ASPECTS_OFF_OK / DRAMAGON_PI_PARITY_OK pass=3/3 / DSH_E2E_OK pass=3/3 / DEPLOY_CHUNKS_BLOCKED_CORE_DEPS 真FAIL=0） |
| 文档同步 | done | `docs/content/docs/overview/architecture.mdx`（总架构图）、`docs/content/docs/backend/agent-runtime.mdx`（四层结构 + 两套信封与事件回灌 + 桥驱动执行环）、`docs/content/docs/backend/code-map.mdx`、`docs/content/docs/progress/pending-test.mdx`（人工项与产品缺口清单） |
| 用户可见变更已说明 | done | PR 描述含判据台账与已知边界；`pending-test.mdx` 逐条登记未清项 |

## 本地未覆盖 / 已知边界（如实登记）

- **3 个音频计费测试红**（`TestMeasureCompleteAudioOrigin` / `TestResolveAudioOrderFromPersistedOutput` / `TestAudioSettlementFromStagedDelivery`）：`measureAudioFile` 取 ffmpeg `-progress` 末值少报（2100ms→2048ms）。**本分支未触碰音频测量代码**（`git log origin/main..HEAD -- backend/internal/app/audio_billing_measure.go` 为空），已在基提交 `46b453c7` 上两次独立复现 → 既存环境噪音，**待用户决策是否改计费口径**
- **previs Chrome E2E 1 条断言红**（`录制没有产生视频数据`）：在 origin/main 基线上跑出**完全相同**的结果（69 passed / 1 failed）→ 既存失败，非本分支回归
- **G-01-12（BLOCKER，转 phase 02 REQ-15）**：57 条核心源码静态 import 被关域模块 → REQ-02/REQ-11 前端半边未闭合（真 FAIL 已由 01-19 清零）；personal 档位 bundle 仍携带被关域代码
- **人工项开放**：H4（POSIX + `-race`）、H5（容器 driver 真实生命周期，driver 未接线）、H7 残项（API Key 日志泄漏穷举）、H9/H10/H11（三类 UI 视觉验收）
- **运行时切换子判据 blocked**：注册表只有 dramagon 一个 runtime key；第二执行体 adapter 生产化在 phase 02 REQ-14
- **产品缺口三条**（已进 pending-test）：uncertain 计费订单无人工核对入口；DSH 驱动的系统渠道订单多落 uncertain（待定性）；系统渠道 API Key 通道无 HTTP 签发管理路由

## 复盘与上游

- 复盘落盘 `.planning/01-RETRO.md`（6 条根因：判据分层错位 / 改判代替修复 / 门禁崩了没人管 / 人工项即判据 / 退役改动未触发重验 / 表述错误）
- 流程缺口已提上游 mm-gsd-core：#46（阶段判据与票面 verify 无机器连线）、#47（gap 改判不回写 REQ verdict）、#48（缺 frontmatter 时门禁直接崩）、#49（人工项可等于阶段判据）

## Phase 02 承接

`.planning/02-CONTEXT.md`（Draft，待用户确认门）：候选 REQ-14~18 + D-19~D-25 + 承接与新增 deferred 清单。
