---
phase: "01"
plan: "01"
status: complete
commits: 1
duration: "2h"
requirements-completed: [REQ-02, REQ-13]
batch: "01-01"
batch-check-rounds: 3
---

## One-liner
S0 边界登记落地:ast.go 新增 `CheckDomainImports`(域包禁 import internal/app|service,豁免按 `:domain_import:` 规则族收窄 + 棘轮)与 `CheckDomainRegistry`(60 域归属登记校验,42 个一级目录全覆盖),baseline.json 新增 domains 段 60 条(core 23/aspect 10/pluggable 15/leaf 5/interface-first 7),4 个 TestAgent* 用例全绿;`.planning/domain-registry.md` 为本地人读副本。

## Accomplishments
- 机器门禁上线:非合法消费者包 import `internal/app`/`internal/service` 即报 `domain_import`;真实仓库实测 0 存量违规,无需新增豁免
- 60 个业务域全部有机器可查归属(kind + D/F 编号 + 核验过的 file:line 依据),SSOT 在 baseline.json `domains` 段(进版本库)
- 门禁的归属校验消除了两类登记错误:纯容器目录(internal/agent、internal/integrations 无直接 .go)必须登记子包;一级目录必须被认领
- 后续所有票(S1+)的验收判据就位:动域包代码时门禁自动拦截越界 import

## Task Commits
- T1+T2: 8e778b48 feat(01-01): S0 边界登记 - 域包禁 import app/service 门禁与 60 域归属表

## Files
- created: backend/internal/agent/architecture/baseline_test.go(4 用例)
- modified: backend/internal/agent/architecture/ast.go(+284)、backend/internal/agent/architecture/baseline.json(domains 60 条)
- 本地工件(不入库): .planning/domain-registry.md(人读副本,与 baseline.json 逐对对拍一致)

## 批级检查(整批一次)

- **批级检查命令**: go -C backend test -count=1 -v ./internal/agent/architecture/ ./internal/agent/...
- **跑了几轮**: 3(票级 TestAgent 用例两轮修夹具预期;第三轮票级+整包全绿)
- **这一轮修了什么**: 测试自身夹具预期 3 处(leftover 场景未带豁免条目/空壳夹具漏算 uncovered:foo/外族豁免场景应断言违规仍触发),门禁实现零改动——所有失败均为测试预期写错,非实现缺陷

## Deviations from Plan
- [R1 - bug] CheckDomainImports 首版复用共享 baseline.json 时,9 条 `untyped_protocol_map` 豁免被误判为 stale_baseline(不同规则族共享文件的跨族污染)。Fix: `domainImportAllowances` 按 `:domain_import:` ID 前缀收窄豁免表,leftover 棘轮语义保留。Files: ast.go / Commit: 8e778b48
- 其余 None — plan executed exactly as written

## Known Stubs

None — 本票无占位实现。(`.planning/domain-registry.md` 被 `.git/info/exclude` 排除故不进版本库,这是 PLAN files_modified 声明与 ignore 规则的既定张力,登记表 SSOT 已改在 baseline.json `domains` 段随库交付,不构成功能缺口)

## Deferred Issues

- batch_verify 中 `internal/agent/runtime`、`internal/agent/yingceagent` 共 8 个用例失败:Windows 本机既存环境限制(测试要求临时目录 `Perm()&0o077==0` 的 Unix 私有权限位,Windows `os.TempDir()` 派生目录恒不满足,directories.go:49 守卫拒绝)。与本票 diff 零交集(失败文件均不在本次改动内,守卫代码来自上游既有提交 bb11a251)。下一步:与 SESSION RULES 既存噪音清单同类,交编排层记入环境噪音台账;Linux CI 不受影响

## Issues Encountered

- 子代理配额中断:Wave 2 两个执行者(A1c 合并/B2 测试)运行中撞 Token Plan 上限(2056),registry 合并与测试文件由主上下文接管补完——金字塔编排的降级路径实证:叶子产物(Temp 片段/baseline.json 半成品)在盘,主上下文可无损接续
- 票面 T2 verify 的 `-run TestAgent` 与 check_test.go 既有 7 个用例名零交集,故新测试必须 TestAgent 前缀(已满足),否则 `no tests to run` 恒红

## Next Phase Readiness

- S1(01-02 billing 切面)开工时:域包内新代码不得 import app/service 已有机器门禁;`internal/billing` 新包会触发门禁的覆盖校验要求(需在 baseline.json domains 段登记该包)
- 登记表维护口诀:新增域 = 改 baseline.json domains(机器) + domain-registry.md(人读),两处同步;豁免条目 ID 必须含 `:domain_import:` 前缀才被本门禁消费
- 金字塔编排经验:3 叶子并行(Temp 片段+ast.go)→ 2 中节点(合并+测试)→ 1 门禁收口,全程单票零串行浪费;配额中断时主上下文接管是可行降级

## Self-Check: PASSED
<!-- key files 在盘(ast.go/baseline.json/baseline_test.go ✓);commit 8e778b48 是当前分支 HEAD 祖先(git rev-list 实测 1) -->
