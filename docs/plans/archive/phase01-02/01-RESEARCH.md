---
phase: 01
kind: RESEARCH
created: 2026-12-03
sources: DSH 源码(<workspace>/GitHub/deepseek-ai/deepseek-harness @ 841f76d3c5)/ Orca 源码 + CodeGraph(<workspace>/GitHub/stablyai/orca)/ monster-2 既有探索 / 影策 CodeGraph 探索
---

# 01-RESEARCH

本文件是 phase 01 已完成调研的登记处。**全部研究在 discuss 期完成**(两个 CodeGraph 子代理 + 三轮实测),结论已落进 `01-CONTEXT.md` 的 specifics(F1–F13,含 file:line)与 `<sequencing>`。本文件不重复结论,只给索引与摘要。

## 摘要

1. **计费耦合面实测**:生产调用点仅 3 处;`MaxCharge` 校验在 Noop 下自动跳过;`taskBillingLifecycle`(`app/task_terminal.go:32`)是现成切面 seam(F1/F3)。
2. **Core 边界实测**:任务链与资产链的不可裁符号清单已到函数级(D-09);技能库/插件中心不可裁(F8);叶子域 4 个;非叶子需接口化 4 个。
3. **前端摇树实测**:`define`+死分支可摇掉动态 import,但**必须 gate import 站点**(workspace-route-modules.ts),只 gate router 无效(F4/F5);置 null 会崩 warm(),须条件展开省略 key。
4. **Go build tag 实测**:类型不可空实现,编译期裁剪只省 86KB —— 弃用,改编译期常量表(F6/F7)。
5. **Agent 桥契约**:`StartBridge` blast radius 仅 2 调用者;`ReadOutput` 只认 3 个 stdout 事件;协议层 5 符号可整体重写、治理层 3 符号零改动(F10)。
6. **DSH 接入面**:`dsh --profile headless --json` 出 NDJSON;`dsh-llm-pi-ai` 支持 `api: openai-completions` → 可指影策系统渠道代理(现只认 cookie,需补 API Key,F11/F12)。
7. **Orca 进程治理**:零依赖 process-host 包 + supervisor 优雅阶梯四常量 + PID 四元组身份 + 物理退出 + 三值存活;`EnvironmentProviderDriver` 可直接照搬为 docker driver(D-06/D-12)。
8. **架构门禁已留位**:`baseline.json:4-10` 注释明写 "migrate ... in the bridge refactor"(F9)。

## 决定了什么

- 桥形态/DSH 归属/编排粒度/容器范围四问 → D-01~D-06
- 计费切面与用户插件化 → D-07~D-09/D-15
- Deploy 档位两层与前端同源标记 → D-10
- 阶段序 14 阶段与关键路径 → `<sequencing>`(依据 F1–F13)
