---
phase: "01"
plan: "01-08"
status: complete
commits: 1
duration: "4h"
requirements-completed: [REQ-05, REQ-09]
batch: "01-08"
batch-check-rounds: 1
---

## One-liner
进程治理三条不变量落地:四元组身份(pid+startTime+resolution+pgid)+bootId、读失败≠死(只有 ESRCH 算死)、杀前确认身份(不匹配即 `ErrRefusedToKill`);优雅阶梯四常量(1s/3s/1.5s/1s)超预算报错不截断;`PhysicalExitTracker` 区分物理退出/kill/stdout EOF;`OutputSink` head+tail 有界 + `Truncated` 显式标记;容器 driver 照 Orca 形状(五操作 + capability 标志 + 8 个封闭错误码 + 不透明 driverState),`--init` 防僵尸、不用 `--rm` 保 Resume;registry 加 `execution` 字段(local 默认零回归)。

## Accomplishments
- **kill 后无孤儿**（Truth 1）：整树终止 + 静默确认,12 个真实子进程测试(含孙进程)证明;测试结束用 PID 集合 diff 证明新增 0 个进程
- **PID 复用不误杀**（Truth 2）：身份不匹配 → 拒绝 kill 且目标仍活着(测试断言);**EACCES 路径真覆盖**——用 Windows System 进程 pid 4(非提权读不到)验证 `alive=true` + KillTree 拒绝
- **截断显式标记**（Truth 3）：`Truncated` 带 `json:"truncated"` tag,下游不会把半个结果当成功
- **容器生命周期幂等**（Truth 4）：五操作映射 + `Destroy` 吞 `not_found`;**真 docker 冒烟**实证 `cat /proc/1/comm` = `docker-init`(即 `--init` 真生效)
- **执行位可选**（Truth 5）：`execution: local|container`,默认 local 且对象身份逐字保持(既有 `=== dshAdapter` 断言不破)

## Task Commits
- T1+T2+T3: 18513d3d feat(01-08): S9 进程治理 + S10 容器 driver

## Files
- created: backend/internal/agent/dramagon/{supervisor.go,termination.go,output_sink.go,process_identity.go,process_identity_{windows,posix,linux,darwin,other}.go,supervisor_test.go,container_driver.go,container_docker.go,container_docker_test.go}、backend/internal/agent/dramagon/adapters/registry.test.mjs
- modified: backend/internal/agent/dramagon/adapters/registry.mjs
- 本地工件(不入库): .planning/01-08-PLAN.md(files 清单同步)

## 批级检查(整批一次)

- **批级检查命令**: go -C backend build ./... && go -C backend test -count=1 -v ./internal/agent/dramagon/
- **跑了几轮**: 1(三任务各自落地后集成验证一次全绿;Go 三包 + 四套 node 共 39 个测试)
- **这一轮修了什么**: None — 集成门禁首次即全绿

## Deviations from Plan
- [R2 - 文件数超出] 票面列 6 个文件,实装 **15 个**。理由:①跨平台要求 → 5 个 build tag 平台文件(`process_identity_{windows,posix,linux,darwin,other}.go`);②`supervisor.go` 拆出 `termination.go`——拆前 671 行**触发 01-01 门禁的 `file_lines ≤ 600`**,按「终止治理 / 进程监督者」职责切开。Files: dramagon/*.go / Commit: 18513d3d
- [R4 - Windows BootID 实现] 票面未指定。实装用 `NtQuerySystemInformation(SystemTimeOfDayInformation).BootTime` 而**非** `GetTickCount64` 反推——后者要减「现在」,两次调用会抖出两个 BootID,把活进程判成旧身份。实测该调用要求缓冲区 ≤48 字节(传 56+ 直接 `STATUS_INFO_LENGTH_MISMATCH`),已按 48 定长。Files: process_identity_windows.go
- [R4 - PGID 只在 POSIX 参与身份比较] Windows 记的是**进程树根**(Toolhelp32 沿 ParentProcessID 走),祖先一退出就变——拿它比会把「被 reparent」误判成 PID 复用 → 拒绝 kill → **反而留孤儿**。实装用 `platformHasProcessGroup` 只在 POSIX 启用 PGID 比较。Files: process_identity.go
- [R4 - 超预算报错而非截断] 票面要求「总预算校验」但未指定处置。实装 `ErrLadderExceedsBudget`,`NewSupervisor` 直接拒绝——静默缩短 kill 预算的代价是留下只能靠人收拾的孤儿。Files: termination.go
- [R4 - fail-closed 兜底平台] 新增 `process_identity_other.go`(`!windows && !linux && !darwin`)——未知平台**只拒绝不杀**,不退化成「只看 PID 就杀」。Files: process_identity_other.go
- [R2 - files 清单同步] PLAN files_modified 缺 9 个实际文件(5 平台文件 + termination.go + container_docker_test.go + registry 两文件),按预审 W9 同步
- 其余 None — Truth 1-5 全部达成

## Known Stubs

- **POSIX 路径本机未运行验证**:`process_identity_{posix,linux,darwin,other}.go` 只通过 `go vet` 交叉编译检查,**未运行**(本机 Windows amd64)。Windows 全部路径已运行验证(身份捕获/复用拒绝/读失败/整树 kill/owner 句柄等待/spawn 标记/截断/阶梯/并发单例/物理退出)
- `execution: "container"` 只在注册表层校验(需声明 `run`),**未实现经 driver 起容器再入内执行**——票面 T3 的 done 是「执行位可选切换,local 默认不回归」,容器内执行链路留后续票
- `YINGCE_MCP_BRIDGE_CMD` 的 Go 桥 `cmd/` 入口仍未做(01-07 已记)

## Deferred Issues

- **POSIX 四平台文件需在 Linux/macOS 上补跑验证**(见 Known Stubs 第一条)——`Setpgid`/`kill(-pgid)`/`/proc` 解析/zombie 判据/boot_id 读取都是生产关键路径
- 01-07 遗留:DSH 需 ≥0.2.2 + Node ≥ 24;`yingceagent/client.go` 仍固定拉起 pi;`cordis.patch.yml` 的 `models` 容量走默认值(DSH 自标 guess by construction)
- 容器内执行链路(经 driver 起容器再入内执行)未实现
- `docs/content/docs/backend/code-map.mdx` 未加 dramagon 的 13 个 Go 文件(文档同步归文档线)

## Threat Flags

- **杀进程是最高危操作**:三条不变量是安全边界——①四元组不匹配 → `ErrRefusedToKill`(宁可 refused 也不误杀);②只有 `ESRCH` 算死,`EACCES`/其它读错误一律 `alive=true`;③`bootId` 不匹配 → 旧身份全废。**任何把这些守卫改成「只看 PID」或「读失败就当死」的改动都会造成误杀或留孤儿**
- **未知平台 fail-closed**:`process_identity_other.go` 对非 win/linux/darwin 平台只拒绝不杀
- **容器安全**:`--init` 防 PID1 僵尸;`Destroy` 吞 `not_found` 实现幂等(重复销毁不报错);命令**一律参数数组执行,绝不拼 shell 字符串**(避免用户 task 文本造成命令注入)
- **Windows `spawn("dsh")` ENOENT**(npm shim 是 `.cmd`):实装不用 `shell:true`,生产 Linux 容器不受影响(01-07 已记)

## Issues Encountered

- **叶子发现并修掉一个真实缺陷**:身份捕获失败的兜底路径原本同步 `cmd.Wait()`,可能**无限期阻塞 `Start()`** → 改为「整树 kill + 自有句柄 kill + 有界 reap(Sigkill+Drain)」
- **孤儿检查口径纠正**:票面字面命令 `tasklist | grep -ciE 'sleep|powershell|cmd'` 返回 34,但那是宿主机既有 `cmd.exe`;改用**前后 PID 集合 diff**(`comm -13` 输出为空)证明本轮新增 0 个——比字面 grep 严谨
- **门禁反向驱动拆分**:`supervisor.go` 671 行触发 01-01 的 `file_lines ≤ 600`,拆分是门禁逼出来的正确重构(职责切开:终止治理 vs 进程监督者)
- T2 的真 docker 冒烟超出票面要求(票面只要假 runner),实证 `--init` 生效与幂等语义

## Next Phase Readiness

- 01-09(团队模式 + 前端接入收官)可复用:`SessionHandle{Transport,NativeID,ResumeCursor}` 三段式、`Fence` 单调代数、`ContainerDriver` 的五操作 + capability 标志 + 封闭错误码形态、`TerminationController` 的同步抢占 + in-flight 单例
- **进程治理的生产前提**:POSIX 路径必须在 Linux 容器上补跑验证(本机只验了 Windows)——这是 01-09 端到端验收的前置
- 团队模式的 worker 各自跑容器(D-05)已有 `ContainerDriver` 抽象可用;但**容器内执行链路未实现**(execution 字段只到注册表校验层)
- 唤醒机制沿用既有队列信号(`processGate.wake`),本票未新造调度器(D-17 兑现)

## Self-Check: PASSED
<!-- key files 在盘(dramagon 13 个 Go 文件 + registry 2 个 mjs ✓);commit 18513d3d 是当前分支 HEAD(git log 实测 1);提交态 build/vet/dramagon+architecture+contract 三包测试/四套 node 测试(8+15+8+8=39)全绿,工作区干净 ✓;POSIX 路径未运行验证已在 Known Stubs 如实标注 -->
