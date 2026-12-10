---
phase: "01"
plan: "01-05"
status: complete
commits: 1
duration: "2h"
requirements-completed: [REQ-11, REQ-02]
batch: "01-05"
batch-check-rounds: 2
---

## One-liner
Deploy 档位落地:`deploy/profiles/{personal,full}.json` 八模块清单 + `cmd/deploy-profile` 生成器产出编译期常量表(后端 `EnabledModules`/前端 `deploy-modules.generated.ts`,幂等到字节级);后端三装配点(8 个域路由分组/4 个域 worker/4 处播种)与前端 import 站点(6 条目条件展开 + 5 个路由工厂 + vite define)按档位判断——personal 产物 ecommerce/studio chunk 为 0(1728→1667 文件),full 与基线逐数一致。

## Accomplishments
- 档位的「关」是**不装配**而非 403(E3 依赖边兑现):personal 下被关域无路由、无 worker、无播种,且前端对应 chunk 根本不进 dist
- 生成器幂等可重跑:同档位重跑两次产物 sha256 一致,内容无时间戳;改 profile → 重跑 → 产物更新
- 前端摇树形态经实测验证:personal 产物 `ecommerce`/`studio` chunk 计数为 0,full 往返后恢复到 12/1728(可逆性验证)
- 反例已实测:摘掉任一守卫(路由分组/worker 启动)对应 `TestModuleAssembly` 用例立即 FAIL

## Task Commits
- T1+T2+T3: 3b786f84 feat(01-05): S6 Deploy 档位 - profile 清单、生成器与双端装配

## Files
- created: deploy/profiles/{personal,full}.json、backend/cmd/deploy-profile/main.go、backend/internal/app/{modules_generated.go,module_assembly_test.go}、web/src/lib/deploy-modules.generated.ts
- modified: backend/internal/{handler/api.go,app/service.go}、backend/cmd/server/main.go、web/src/{lib/workspace-route-modules.ts,router.tsx,vite.config.ts}
- 本地工件(不入库): .planning/01-05-PLAN.md(files 清单同步)

## 批级检查(整批一次)

- **批级检查命令**: go -C backend build ./... && go -C backend test -count=1 -v ./internal/app/ -run TestModuleAssembly && bun --cwd web run typecheck
- **跑了几轮**: 2(T2/T3 各自落地后一轮;主上下文再独立复跑 personal/full 往返判据)
- **这一轮修了什么**: T3 的 `warm()` null 解引用防护(gated key 变可选后补 `if (!page) return`);`bun --cwd web run build` 的调用方式错误(见 Issues)导致主上下文首次验证读到旧 dist,改用 `cd web && bun run build` 后判据通过

## Deviations from Plan
- [R4 - creation 域不 gate] 票面把 `RegisterCreationRoutes` 列为域相关注册,实装**未加**档位判断。理由:creation 不在 8 个模块 key 内,`baseline.json` 的 hooks 条目写明「核心(task/provider/creation)不再硬引用域」,前端 `creation-runs` 只被核心创作页使用——若强行归 `workbench`,personal 会连带打掉核心创作页。Files: handler/api.go / Commit: 3b786f84
- [R4 - 短剧路由名] 票面预期 `RegisterDrama*Routes`,实际是未导出的 `registerDramaRoutes`(`drama_routes.go:55`,由 `RegisterProjectRoutes` 调用),装配点是 `projectAPI` 子组 + `RequireFeature(FeatureShortDrama)` 三行,已整体收拢进 `registerDramaDomain`
- [R4 - StudioOpening 保持静态 import] 票面要求把 `router.tsx:11` 的顶层静态 import 改条件展开。实装**只 gate 其使用**(两处用法都移入 `dramaWorkspaceRoutes()`),顶层 import 保留——改 lazy 会让 Suspense fallback 自身 suspend 并把工作区丢进全屏 loader(`router.tsx:8-9` 已记录该回归原因)。结果:JS 完全摇掉(personal dist 无 `正在打开制作台`),仅残留 107 字节 CSS 规则
- [R4 - gate 范围扩展] 判据 `^ecommerce` 也匹配 admin chunk(`ecommerce-management-page`/`ecommerce-agent-config-page` 等),故 admin 电商页与 admin `workbench-tools` 页一并 gate(同属被关域);其纯 `<Navigate>` 重定向移入同一 gate 组
- [R2 - files 清单同步] PLAN files_modified 缺 3 个实际必改文件(service.go、main.go、module_assembly_test.go),按预审 W9 同步
- 其余 None — Truth 1(personal 不注册/不启动/不播种/chunk 不存在)、Truth 2(full 与今天一致)、Truth 3(同一份派生物)、Truth 4(幂等)全部达成

## Known Stubs

None — 本票无占位实现。`EnabledModules` 是编译期常量表(生成器产出),档位在构建期定格(D-10「部署期 profile 决定有什么」);运行期第二道闸 `FeatureEnabled` 照旧并存。

## Deferred Issues

- full 档位下 3 个 vendor chunk 名称变化(`vendor-antd~…`、两个 `vendor-icons~…`),大小逐字节相同(1342.13/111.31/23.32 kB),其余 chunk 名与大小不变。诊断结论:来自被 gate 的 import 站点本身(用基线版 workspace-route-modules.ts 做诊断构建可复现),内容等价但非字面同名
- `web/dist/` 是构建产物,不提交;personal/full 往返验证在本地完成
- `docs/content/docs/backend/code-map.mdx` 未加 `cmd/deploy-profile` 与档位说明(文档同步归文档线)
- 8 个模块 key 与 01-04 的 `hooks.Registry`/`poseLibraryEnabled` 开关**尚未联动**:档位关掉 poselib/inspiration 时,01-04 的两个叶子开关仍是 true(域实现仍装配但无路由/worker)。01-10 物理移出时需一并收口

## Threat Flags

- `cmd/deploy-profile` 写两个产物文件(后端 Go + 前端 TS):生成器若被误指向错误仓库根会把常量表写到意外路径——已加「确认 `backend/internal/app` 与 `web/src/lib` 存在,不静默 mkdir」的守卫
- 档位是**编译期**常量:改档位必须重新构建部署,运行期不可切(这是 D-10 的既定设计,非缺陷,但运维需知道)

## Issues Encountered

- **主上下文验证踩坑**:`bun --cwd web run build` 不被 `bun run` 支持(把 `build` 当文件路径,只列出脚本列表),导致首次 personal 判据读到旧 dist(ecommerce=12)。改用 `cd web && bun run build` 后判据通过(0)。**票面 batch_verify 写的 `bun --cwd web run typecheck` 同样有此风险**,建议后续票改用 `cd web && bun run <script>`
- T2 叶子用 `git stash` 采同口径前置基线(hook 拦截 stash 的规则在子代理侧未生效);它发现主上下文预抓的 `/tmp/fails_0104_base.txt` 口径不含 `TestTask`,自建同口径基线后证明零新增失败——**基线口径必须与验证命令的 `-run` 完全一致**

## Next Phase Readiness

- 01-10(叶子域物理移出)前提已满足:档位关掉 poselib/inspiration 后 build/test 绿、chunk 不进 dist;搬走时需同时把 01-04 的两个叶子开关与档位联动(见 Deferred)
- 01-06(Agent 契约层)可用同一生成器形态产出契约层的档位常量;若 runtime 本身要按档位装配,`ModuleEnabled("...")` 加 key 即可
- **前端摇树形态已验证可复用**:gate import 站点 + 省略 key(不置 null)+ `warm()` null 防护 + 路由工厂条件展开;后续加域只需在 `workspace-route-modules.ts`/`router.tsx` 照抄
- 验证命令纪律:前端脚本用 `cd web && bun run <script>`,不要用 `bun --cwd web run`(后者会静默列出脚本而非执行)

## Self-Check: PASSED
<!-- key files 在盘(后端 6 + 前端 4 + deploy 2 ✓);commit 3b786f84 是当前分支 HEAD(git rev-list 实测 1);提交态 build/vet/架构门禁/TestModuleAssembly 6 用例/前端 typecheck 全绿;personal/full 往返 chunk 判据亲跑通过(0↔12 / 1667↔1728) ✓ -->
