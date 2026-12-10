---
status: verifying
active_phase: 02
updated: 2026-12-06
---

## Project Reference

- Goal: 影策重构:核心收敛为任务管理+资产管理,全局AOP切面化,可插拔模块与Deploy档位,自研Dramagon Agent Runtime(DSH初始核心,多CLI聚合,团队模式,容器执行),画布底层接入
- Current focus: phase 02 **已 SHIP**——S0~S9 全部落地并经独立复跑;验收 gaps_found(REQ-17 覆盖面有缺、REQ-18 音频口径待拍板、三条用户层人工项未做)

## Phases

- [x] 01 — 影策模块化+AOP+Dramagon Agent Runtime(单 phase,S0–S13)—— 已 SHIP(**PR #2 OPEN**;PR #1 已关闭)
- [x] 02 — Agent 运行时生产化第二期 + phase 01 遗留缺口清偿(单 phase,S0–S9)—— 已 SHIP(PR #2)
  - [x] S0-a 02-01 档位构建入口 + 生成物一致性门禁 / S0-b 02-09 容器与 CI 消费档位 + 判据仪器跨平台可执行
  - [x] S1 02-02 单一标记源(本档位域清单 + 管理台「本档位未装载」)
  - [x] S2 02-03(drama)→02-10(teams)→02-04(traffic/ark/ecommerce)→02-11(判据收口)—— 57 条核心依赖清零
  - [x] S3 02-05 第二执行体 adapter 生产化 / 02-16 adapter 事件回灌面 / S4 02-06 计费运维面
  - [x] S5 02-07 团队生产化 / S6 02-08 console 生产接线 + 02-12 容器生命周期
  - [x] S7 02-13 管理台后端 / S8 02-14 管理台前端 / S9 02-15 配置的生产消费

## Current Position

- Phase: 02(已 SHIP)。phase 01 五步环走完(CONTEXT→PLAN×22→SUMMARY×23→VERIFICATION 两轮→SHIP);phase 02 同样走完(CONTEXT→PLAN×17→SUMMARY×17→VERIFICATION→SHIP)
- Status: REQ-19 已由 02-13/14/15 三票闭合(看得见、也配得动、更被 run 真正消费);
  REQ-14~18 仍 open(第二执行体 / 57 条 CORE_DEPS 清偿 / 团队生产化 / console 生产消费 / 计费运维面)
- 判据台账: S8_OK / S13_PARTIAL(pass=3/3) / CONSOLE_POLICY_OK(pass=3/3) / ASPECTS_OFF_OK /
  DRAMAGON_PI_PARITY_OK(pass=3/3) / DSH_E2E_OK(pass=3/3) / DEPLOY_CHUNKS_BLOCKED_CORE_DEPS(真FAIL=0)
- Last activity: 2026-12-06 补齐账本缺口(01-22-SUMMARY / 02-15-SUMMARY / 01-SHIP 的 delivered 改指 PR #2);
  PR #2 OPEN(242 文件、+30697/-9253、CI 9 个 job 全绿、MERGEABLE)
- 遗留(已登记): 音频口径待用户拍板(两条候选) / 收尾路径第 16-18 行 + 团队终态路径未接 verdict / personal 真机渲染 + 两处新界面人工验收 / POSIX -race / D-29 口径例外
- [D-18] 单 phase 覆盖 S0–S13,S0 第一批票(2026-12-03)
- [D-01] 桥=Node 侧 Dramagon runtime,复用现有 bridge 合同(2026-12-02)
- [D-03] DSH 模型走影策系统渠道代理,需补 API Key 通道(2026-12-02)
- [D-07] 计费=可插拔切面,复用 taskBillingLifecycle seam(2026-12-02)
- [D-05] 团队模式由宿主编排,Agent 间不直连,经 mailbox(2026-12-02)

## Blockers / Concerns(只留活跃的)

- **未验证清单需 Linux/devcontainer 前端人工项**:真实 DSH 端到端(本机 dsh 版本不支持无界面 JSON 输出;dramagon 直连 OpenAI 兼容端点路径已跑通)、personal 真实构建 chunk 计数、真实 docker 生命周期、双 Agent 真实协作、API Key 代理调用(详见 01-VERIFICATION §8 人工项)
- **`internal/app` 仍有 3 项音频计费测试失败(既存,非本次引入)**:`TestResolveAudioOrderFromPersistedOutput` / `TestAudioSettlementFromStagedDelivery` / `TestMeasureCompleteAudioOrigin`。fixture 由 ffmpeg 6.1.1 产出、实测 2.1s(16800 采样),但 `measureAudioFile`(audio_billing_measure.go:104)取 ffmpeg `-progress` 最后一个 `out_time_us`,少报成 2048ms。已在父提交 be6e0033 复现同样失败。修它=改计费时长测量口径,需用户决策
- **CRLF 检出曾让 6 项测试假失败**:golden / 内置技能 / 预演说明书按字节与正则比对,Windows autocrlf 检出即失败;已用 `.gitattributes` 钉 LF(181123e7),与 ecommerceskills sha256 同一类根因
- **`mm-gsd commit` 对目录删除无效**:删包票必须在 files_modified 列**文件级路径**(01-10 踩过)
- **票面 files 清单的固有缺口**:按「新增文件」写会漏接线(实测 4 次)→ 后续 phase 按波及面写

## Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 01-01 | S0 边界登记:域包禁 import app/service 门禁 + 60 域归属表 | 2026-12-04 | 8e778b48 | .planning/01-01-SUMMARY.md |
| 01-02 | S1 计费切面:internal/billing(Aspect/Noop/Credit/Select) | 2026-12-04 | 6ece3f35 + e4ba33f7 | .planning/01-02-SUMMARY.md |
| 01-03 | S2+S3 用户插件化 + 积分挂件单一事实源 | 2026-12-04 | 54837e6a | .planning/01-03-SUMMARY.md |
| 01-04 | S4+S5 反向钩子解耦 + 叶子域开关 | 2026-12-04 | ba592078 | .planning/01-04-SUMMARY.md |
| 01-05 | S6 Deploy 档位:profile + 生成器 + 双端装配 | 2026-12-04 | 3b786f84 | .planning/01-05-SUMMARY.md |
| 01-06 | S7 Agent 契约层 + API Key 鉴权通道 | 2026-12-04 | d9c4d5a2 | .planning/01-06-SUMMARY.md |
| 01-07 | S8 DSH adapter + MCP server + yingce profile | 2026-12-05 | fee79f07 | .planning/01-07-SUMMARY.md |
| 01-08 | S9 进程治理 + S10 容器 driver | 2026-12-05 | 18513d3d | .planning/01-08-SUMMARY.md |
| 01-09 | S11-S13 团队模式 + 每任务配置 + 画布接入 | 2026-12-05 | 60bb10a7 | .planning/01-09-SUMMARY.md |
| 01-10 | S6 后置:叶子域物理移出编译树 | 2026-12-05 | 53bbaf6c + 6e6b9779 + 557687f7 | .planning/01-10-SUMMARY.md |
| 审查 | P0 死接口+DTO 合并 / REQ-08 接线 / P2 Extract / policy 层 | 2026-12-05 | cbe96435 + 22e60337 + ef945758 + 1703ffe3 | 审查报告见对话与 01-VERIFICATION |
| 验收闭环 | 11 gap 一轮修复(hooks 门控/前端清扫/e2e 判据/container 响亮报错) | 2026-12-05 | e398e70f | .planning/01-VERIFICATION.md gap 闭环记录 |
| 环境 | 电商技能 LF 快照修复(启动 panic 根因) | 2026-12-05 | 0002e044 之后 | .gitattributes + licenses |
| 02-01 | S0-a 档位构建入口 + 生成物一致性门禁 | 2026-12-06 | 8eafdad0 + a0e20b5e + 9aff9901 | .planning/02-01-SUMMARY.md |
| 02-13 | S7 管理台后端:注册表候选清单 + 配置落库 + 管理 API | 2026-12-06 | 0db0bf14 + d5b57451 | .planning/02-13-SUMMARY.md |
| 02-14 | S8 管理台前端:管理页 + 执行 Agent 选项来源 + 侧栏三闸 | 2026-12-06 | 00e55213 | .planning/02-14-SUMMARY.md |
| 02-15 | S9 配置的生产消费:run 绑定渠道/模型 + 任务级模型归一 | 2026-12-06 | 11e759ee + 9aa6e270 | .planning/02-15-SUMMARY.md |

## Session Continuity

- Last session: 2026-12-06
- Stopped at: 分支 feat/phase-01-modular-agent-runtime(main=origin/main 未动);PR #2 OPEN(242 文件、CI 9 job 全绿、MERGEABLE);
  devcontainer 容器 yingce-dev 运行中(前端 :3000 / 后端 :8080);personal 栈 :3001(独立克隆构建的 personal 档位产物,
  已能看到「Agent 运行时」页);newapi 受管渠道 `newapi-local` + glm-5 已启用并配价
- Resume file: .planning/STATE.md 的 Phases 清单(哪张票在施工)+ .planning/02-CONTEXT.md 的 sequencing 节
- Next step: 02-09 与 02-02 收口 → S2 四票(02-03→02-10→02-04→02-11)→ S3/S4/S5/S6 → phase 02 VERIFICATION + SHIP
- 环境新知: 容器内 gcc 13.3 可跑后端全量测试;ecommerceskills 嵌入快照校验要求 LF 检出(.gitattributes 已钉);
  docker exec 退出会杀容器内后台任务(要用 -d 分离);pkill -f 会自匹配杀掉自己所在 bash(用 [x] 技巧);
  **容器 bind mount 不投递宿主机 inotify,Vite dev server 会一直发旧模块——改前端源码后要重启 vite,`touch` 无效**;
  影策模型启用前必须先配价格档金额,渠道本身还要单独 enabled,否则 `/api/model-catalog` 为空;
  **宿主 CRLF 检出下格式类门禁必假失败,门禁要在容器内 LF 克隆跑**;Windows 上 PATH 的 `bun` 是 npm shim(无 bun.exe),
  Node 不经 shell 无法 spawn → 判据脚本跨平台要自己解析可执行文件
