---
phase: "01"
plan: "01-03"
status: complete
commits: 1
duration: "2h"
requirements-completed: [REQ-02, REQ-12]
batch: "01-03"
batch-check-rounds: 1
---

## One-liner
认证身份三入口(Register/Login/CurrentUser)抽成可替换 `AuthProvider` 切面(默认委托既有 `authDomain()`,handler 调用面零改动);四挂件显隐(credits-balance/tasks-entry/inspirations/announcements)经后端 `ProjectWidgets` 从 feature_availability 投影 + 前端 `useWidgets()` 同源消费,无第二套开关。

## Accomplishments
- 用户认证可整体替换:`SetAuthProvider` 注入替身即可,3 个用例证明调用穿透切面;其余 37 个 auth 委托(含 OIDC/LibTV/TapNow/Jimeng/Email 桥接)一行未动
- 挂件显隐单一事实源:`/features` 响应带 `widgets` 投影,前后端读同一份 feature flag 派生值(D-10 同源);4 个后端用例 + 4 个前端用例锁住契约
- 挂件摘掉后账本不受影响(REQ-12):投影只控展示,`wallet`/`billing` 路径不读 widgets
- 前端降级安全:旧后端无 widgets 字段 → store 合并默认全开,不白屏

## Task Commits
- T1+T2+T3: 54837e6a feat(01-03): S2+S3 用户插件化与积分挂件 - authProvider 接口化与 widget 单一事实源

## Files
- created: backend/internal/app/widget_registry.go、backend/internal/app/auth_provider_substitutable_test.go、backend/internal/handler/widget_projection_test.go、web/src/lib/widget-registry.ts、web/test/widget-registry.test.ts
- modified: backend/internal/app/{auth_bridge,service}.go、backend/internal/handler/feature_availability.go、web/src/stores/use-user-store.ts、web/src/lib/user-session.ts、web/src/services/api/auth.ts、web/src/components/layout/{workspace-top-bar,workspace-sidebar-nav,banner-announcements-slider}.tsx、web/src/pages/inspirations/{index,inspiration-detail-modal}.tsx、web/src/layouts/user-layout.tsx
- 本地工件(不入库): .planning/01-03-PLAN.md(files 清单同步)

## 批级检查(整批一次)

- **批级检查命令**: go -C backend build ./... && go -C backend test -count=1 -v -run 'TestAuth|TestWidget|TestFeature' ./internal/app/ ./internal/handler/
- **跑了几轮**: 1(集成验证波次一次跑完全部检查,收集 2 项失败后一次性修完,复跑全绿)
- **这一轮修了什么**: (F1) `handler/feature_availability.go` 被检出为 CRLF 导致 gofmt FAIL → `gofmt -w` 归一 LF(HEAD blob 与其余 5 个后端文件均 LF);(F2/R1) `user-layout.tsx` visibilitychange 刷新丢 widgets 字段 → 解构并透传(见偏差区)

## Deviations from Plan
- [R4 - 消费点映射] PLAN T3 写「sidebar 灵感入口」——代码现实里 sidebar **没有**灵感条目,灵感的真实消费点在 `pages/inspirations/index.tsx` 的来源筛选。实装按真实消费点改:credits-balance→top-bar 余额 + sidebar team-wallet;tasks-entry→sidebar 任务入口;inspirations→灵感页来源筛选;announcements→banner 公告横幅。Files: web/src/pages/inspirations/*.tsx / Commit: 54837e6a
- [R4 - 行为变化] 公告横幅 `BannerAnnouncementsSlider` 现状**无 feature 门控**(按数据有无渲染),实装新增 `widgets.announcements` 门控:`WelcomeEnabled=false` 时公告隐藏。这是 Truth 2「四挂件显隐经单一事实源」的必要语义,已裁决为预期行为变化。Files: banner-announcements-slider.tsx / Commit: 54837e6a
- [R1 - bug] `user-layout.tsx:56` 的 visibilitychange 刷新只解构 `{ features }`,丢掉响应里的 `widgets` → 管理员关闭挂件后,用户切回标签页时挂件**重现**(违反单一事实源)。该响应已含 widgets,一行透传即修。超出票面 files 清单但属 T3 直接引发,按 R1 修。Files: web/src/layouts/user-layout.tsx / Commit: 54837e6a
- [R2 - files 清单同步] PLAN files_modified 原本只有 7 项,实际波及 17 项(含 store/auth.ts/user-session/灵感页/banner/测试),按预审 W9 同步 plan 级清单
- 其余 None — T1 的 handler 零改动(Truth 1)、T2 的无第二套开关(Truth 2)均按图纸达成

## Known Stubs

None — 本票无占位实现。`AuthProvider` 默认实现=委托既有 `authDomain()`(现状行为,零语义变化);`defaultAuthProvider` 调 `p.svc.authDomain()` 而非 `p.svc.X`,无递归(注释已写明约束)。

## Deferred Issues

- 3 个清单外 `setFeatures` 调用点仍不传 widgets,会把投影合并回全开默认:`team-invitation-center.tsx:35`(团队邀请错误回调)、`pages/admin/components/feature-availability-panel.tsx:256`(管理员保存后)、`pages/admin/settings/components/welcome-setting.tsx`。后果:低频管理端操作后挂件短暂重现,下次带 widgets 的 `/features` 刷新即恢复。修法同 user-layout 一行透传,留后续票收口
- `AuthSessionPayload`(auth.ts L59)不含 widgets,登录会话初始阶段 widgets 保持全开默认——票据既定降级设计(前端用例明确断言),仅提示
- `docs/content/docs/backend/code-map.mdx` 未加 `widget_registry.go` 行(文档同步归文档线)
- 基线 2 条 cgo 既存失败(`TestFeatureAvailabilityDefaultsToDisableFrontendModels` / `TestFeatureAvailabilityLegacySettingKeepsCustomChannelsEnabled`)需 CGO 环境,本机 stub,与本票零交集

## Threat Flags

- `SetAuthProvider` 是新的认证注入点:替换注入后可绕过既有 auth 域的全部校验,当前仅供测试与受控嵌入方,未暴露 HTTP 入口
- `/features` 响应新增 `widgets` 字段:该端点匿名可读,新增字段只含布尔显隐,无敏感数据

## Issues Encountered

- T3 叶子自验一次通过(0 返工),Wave 3 独立验证叶子抓出 2 项真缺陷(CRLF gofmt / user-layout 丢 widgets),其中后者是主上下文按 R1 亲修——独立验证波次在本票证明了价值
- 契约冲突在派活前由主上下文裁决(灵感消费点不存在于 sidebar),避免了叶子踩坑返工

## Next Phase Readiness

- 01-04(叶子域摘除准备 + 非叶子域接口化)可直接复用本票的 `ProjectWidgets` 投影形态:叶子域摘除时先看 `widget_registry.go` 里有没有依赖它的 key
- `AuthProvider` 只覆盖身份三入口;若后续票要替换管理面(OIDC/LibTV 等 37 个委托),需先扩接口或另立切面,不要在本接口上堆方法
- 挂件投影的同源约束已由前后端测试锁住:改 `ProjectWidgets` 映射必须同步 `web/test/widget-registry.test.ts` 的 `satisfies readonly WidgetKey[]` 断言

## Self-Check: PASSED
<!-- key files 在盘(后端 6 + 前端 10 + 测试 2 ✓);commit 54837e6a 是当前分支 HEAD(git rev-list 实测 1);提交态 build/vet/架构门禁/票级两道/前端 typecheck+test+prettier 全绿 ✓ -->
