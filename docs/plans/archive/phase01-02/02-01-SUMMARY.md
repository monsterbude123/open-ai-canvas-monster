---
phase: "02"
plan: "02-01"
status: complete
commits: 3
duration: "25m"
requirements-completed: [REQ-11, REQ-15]
batch: "02-01"
batch-check-rounds: 2
---

## One-liner
档位接入本地构建流水线：`node scripts/build-deploy-profile.mjs --profile <name>` 一条命令按档位产出该档位的包（缺省 full），生成器加 `-check` 逐字节比对产物与档案，一致性门禁进 verify-before-push 与 CI。

## Accomplishments
- T1 新建 `scripts/build-deploy-profile.mjs`：档位名优先级 `--profile` > 环境变量 `DEPLOY_PROFILE` > 缺省 `full`；先校验 `deploy/profiles/<name>.json` 存在，再跑 `go -C backend run ./cmd/deploy-profile -profile <name>`（stdout 原样透出），再跑前端构建（cwd=web，`bun run build`）与后端构建（`go -C backend build ./...`），最后打印档位名与 8 个模块 key 的取值表；`--generate-only` 只跑生成器。
- T1 `backend/cmd/deploy-profile/main.go` 加 `-check`：按档案在内存生成两个产物，与磁盘上的两个产物逐字节比对；不一致时打印差异的模块 key 与文件名并以退出码 1 结束，一致则退出码 0；不写盘（门禁跑完不改工作区）。产物格式仍只有生成器一处来源，JS 侧不重写格式。
- T2 本地与 dev 入口消费同一个档位变量：`web/package.json` 新增 `build:deploy`（走同一条命令，现有 `build` 语义不变）；`.devcontainer/dev.sh` 的 `start_backend()` 在 `go build` 之前按 `DEPLOY_PROFILE`（缺省 full）跑一次生成器，dev 前端读的就是这份生成物，前后端永远同档位。
- T3 新建 `scripts/verify-deploy-profile-generated.mjs`：比对基准取产物自己声明的档位名（读 `web/src/lib/deploy-modules.generated.ts` 的 `DEPLOY_PROFILE`，不是硬编码 full）；两层口径分清——产物声明的档位不是 full 且没有 `CANVAS_DEPLOY_PROFILE` 显式声明时门禁红；末行固定 `DEPLOY_PROFILE_GENERATED_OK profile=<name> modules=8/8` / `DEPLOY_PROFILE_GENERATED_FAIL profile=<name> <差异说明>`；`--expect <name>` 可覆盖期望档位。
- T3 门禁挂载两处：`scripts/verify-before-push.mjs` 新增 `deploy:profile-generated` 检查项（失败即退出码 1）；`.github/workflows/quality.yml` 的 backend-tests 分片（shard=rest）新增一步 `node scripts/verify-deploy-profile-generated.mjs`。
- T3 换行噪声收口：`.gitattributes` 给两个生成物补 `text eol=lf`。实测 Windows autocrlf 检出成 CRLF 时，生成器每次重跑都让 `git status` 反复显示 modified（内容 diff 为空）；钉 LF 后噪声消失，两个生成物不再出现在 `git status` 里。
- 两个入库生成物提交态仍是 full 档位且逐字不变（本票提交里这两个文件无 diff）；full 档位往返重跑产物逐字不变。
- 本票完成的是 REQ-15 的「构建期可勾选（本地流水线）」这半边与 REQ-11 的构建侧前置；容器/CI 入口在 02-09，前端显隐在 02-02，CORE_DEPS 清偿在 02-03/02-04/02-10/02-11。

## Task Commits
- t1+t2+t3: 8eafdad05d396027d6d61d2895970d5e72450a0a feat(02-01): 部署档位构建入口与生成物一致性门禁 - build-deploy-profile 脚本 + 生成器 -check 开关 + 门禁挂载 verify-before-push/CI + 生成物 LF 收口
- fix1: a0e20b5e766eca277aed8096d8569ba5e1519717 fix(02-01): 档位脚本 --help 在 Windows 读不到自身 - import.meta.url 需先转成本地路径
- fix2: 9aff990161dd9672ca80e5a66d120e0676955c2b fix(02-01): 档位构建脚本透出生成器 stderr - go 的下载与告警不该被吞

## Files
- created: scripts/build-deploy-profile.mjs, scripts/verify-deploy-profile-generated.mjs
- modified: .gitattributes, .github/workflows/quality.yml, backend/cmd/deploy-profile/main.go, scripts/verify-before-push.mjs, web/package.json
- 票面 files_modified 里但内容无变化（提交里无 diff）：backend/internal/app/modules_generated.go, web/src/lib/deploy-modules.generated.ts —— 提交态仍是 full 档位、逐字不变（LF 收口后它们不再出现在 `git status` 里）
- 未入库（本仓库从未跟踪该路径）：.devcontainer/dev.sh —— 改动只落在工作副本，见 Deviations

## Verification（票面 verify 的实测结果）

| 票面 verify | 退出码 | 关键输出行 |
| --- | --- | --- |
| T1：`build-deploy-profile.mjs --profile personal --generate-only` ×2 → `--profile full --generate-only` | 0 | 第 2 次跑打印 `未变化：backend/internal/app/modules_generated.go`、`未变化：web/src/lib/deploy-modules.generated.ts`；产物里 `部署档位：personal` → `部署档位：full` |
| T2：同 T1 + `grep build:deploy web/package.json` + `grep deploy-profile .devcontainer/dev.sh` | 0 | 两个 grep 均命中（package.json 的 `build:deploy` 指向 `node ../scripts/build-deploy-profile.mjs`；dev.sh 的 `start_backend()` 在 `go build` 前跑生成器） |
| T3：负控 `--expect personal` + 正控无参 | 0（负控脚本退出 1、正控退出 0） | 负控末行 `DEPLOY_PROFILE_GENERATED_FAIL profile=personal backend/internal/app/modules_generated.go 不一致（模块 key 不同：drama（产物 true，档案 false）、…）；web/src/lib/deploy-modules.generated.ts 不一致（…）`；正控末行 `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8` |
| 附加：完整构建路径 `node scripts/build-deploy-profile.mjs --profile full` / `--profile personal` | 0 / 0 | 前端 `bun run build`（tsc --noEmit + vite build，`✓ built in 12.84s`）、后端 `go -C backend build ./...` 均成功；personal 跑完产物为 personal，再跑 full 恢复为 full |
| 附加：两层口径（产物=personal 时） | 1（未声明）/ 0（`CANVAS_DEPLOY_PROFILE=personal`） | 未声明时末行 `DEPLOY_PROFILE_GENERATED_FAIL profile=personal 提交态档位是 personal，偏离安全默认 full，且未显式声明（CANVAS_DEPLOY_PROFILE=未设置）`；显式声明时末行 `DEPLOY_PROFILE_GENERATED_OK profile=personal modules=8/8` |
| 附加：`go -C backend vet ./cmd/deploy-profile` | 0 | 无输出（vet 通过） |

## 批级检查(整批一次)

- **批级检查命令**: `node scripts/verify-deploy-profile-generated.mjs > /tmp/vt-02-01-batch.out 2>&1 && grep -q "DEPLOY_PROFILE_GENERATED_OK" /tmp/vt-02-01-batch.out && bun scripts/verify-before-push.mjs > /tmp/vt-02-01-batch-push.out 2>&1 && ! grep -q "✗" /tmp/vt-02-01-batch-push.out`（PLAN frontmatter 的 batch_verify）
- **跑了几轮**: 2（第 1 轮整条命令；第 2 轮缩到 `bun scripts/verify-before-push.mjs --only web`，只为把被环境挡住的门禁项跑出来）
- **这一轮修了什么**: None —— 本票门禁项全绿；批闸红的原因在本票之外（见 Deferred Issues）

### 批闸逐项结果（第 2 轮 `--only web`，退出码 1）
- ✓ `deploy:profile-generated` 2.5s（本票新增的检查项，在 verify-before-push 里跑通）
- ✓ `web:typecheck` 4.6s
- ✗ `web:format` 26.9s —— 13 个文件报格式问题（含本票的 `package.json`）。逐个把 CRLF 归一化成 LF 后 prettier 全绿（实测 `All matched files use Prettier code style!`）→ 是本机 autocrlf 检出噪音，不是内容问题；CI（Linux 检出）不触发。
- ✗ `web:test` —— 单独跑 `bun run test`（web 目录）跑完整套：**2707 pass / 15 fail**，最后以 `oh no: Bun has crashed`（退出码 3）收场——Bun 1.3.14 本机段错误，是任务书已点名的机器噪音。15 条全部落在本票没碰过的文件里，按错误类型分三类：
  - 9 条 `expect(received).toContain(expected)` —— CRLF 检出造成的文本断言失配（已逐条确认，如 `test/canvas-keyboard.test.ts` 期望 `"...preventDefault();\n                copySelectedNodes();"` 实收 `...\r\n...`；`test/canvas-media-performance.test.ts` 两条正则 `\n}\n` 在 CRLF 文件上匹配为空 `Received: ""`；`test/canvas-workspace-sidebar.test.ts` 期望 `{\n    z-index: 0;` 实收 `{\r\n`；`test/canvas-previs-motion-wiring.test.ts` 期望 `"showMotionPaths\n"` 实收 `\r\n`）。
  - 3 条 `expect(received).toBe(expected)` —— 真实取值不符：`test/canvas-sync-progress.test.ts` 期望 `"场景：甲新乙"` 实收 `"场景：甲新"`。本票范围外的既有状态，已列入 Deferred Issues 交回编排层。
  - 3 条嵌套 `bun test` 调用自身报错（interaction 用例内部再起 bun）——与末尾那次 Bun 崩溃同源。
  → 本票对 web/ 的唯一改动是 package.json 里一行 script，不可能影响这些用例。verify-before-push 里那次 8.2s 即挂是 7 项并行下的 Bun 1.3.14 不稳定形态。
- ✗ `web:e2e` 1.9s —— 需要真实 Chrome 的预演台 E2E，本机环境不具备。
- ✗ `web:inspiration-release` 4.0s —— `docker/inspiration-release/main.go:353` 用 `syscall.Flock`，Windows 上不存在该符号（Linux-only 代码），与本票无关。
- 后端那半（backend:gofmt / backend:test-*）在本机根本跑不到：`scripts/verify-before-push.mjs:141` 的 `readdirSync(backend/agent-runtime/pi)` 抛 ENOENT，脚本在任何检查开始前就崩。

## Deviations from Plan
- [R4 - scope] 任务书 T1/T3 点名的 `Dockerfile`、`backend/Dockerfile`、`docker-compose.build.yml`、`.github/workflows/publish-images.yml`、`scripts/verify-deploy-profile-chunks.mjs` 不在本票 files_modified 内，属 02-09（wave 2，depends_on: 02-01）的所有权 → 未触碰。
- [事实 - 未入库] `.devcontainer/dev.sh` 在本仓库从未被跟踪（HEAD 里没有 `.devcontainer/`，本地 `.git/info/exclude` 排除了它）。改动落在工作副本，票面 verify（grep `deploy-profile` .devcontainer/dev.sh）通过，但 `mm-gsd stage` 明确报「忽略 1 条(被 .gitignore 忽略):.devcontainer/dev.sh」，该文件不在提交里；是否纳入版本控制留给编排层。
- [实现细节 - 本机必需] `scripts/build-deploy-profile.mjs` 内置 bun 解析顺序：`DEPLOY_PROFILE_BUN` → PATH 上的 `bun.exe` → npm 全局包目录 `node_modules/bun/bin/bun.exe` → `~/.bun/bin/bun` → 裸 bun 交给 shell。本机 PATH 上的 `bun` 是无扩展名的 npm shim，Node 的 `execFileSync` 不经 shell 无法 spawn（ENOENT），不解析就「一条命令」跑不起来。
- [R1 - bug] 两个新脚本的 `--help` 用 `readFileSync(import.meta.url)` 读自身注释：Windows 上 Node 把 `file://` URL 当路径拼，抛 ENOENT（`open 'D:\...\file:\D:\...\scripts\xxx.mjs'`）。改成 `readFileSync(fileURLToPath(import.meta.url), "utf8")`（照 `scripts/verify-before-push.mjs:47` 的既有写法）。修复于 a0e20b5e。
- [R1 - bug] 生成器的 stderr 被 `runCaptured` 吞掉，`go` 的下载/告警看不见。改成成功后原样透出。修复于 9aff9901。

## Known Stubs
- scripts/verify-deploy-profile-generated.mjs:20 — `EXPECTED_MODULE_COUNT = 8` 硬编码，与生成器 `moduleKeys` 的数量对齐；档位 key 集合若增减，门禁会红（报「只比对了 N/8」）而不是误绿，但需要同步改这个常量。
- backend/cmd/deploy-profile/main.go 的 `moduleFlagPattern` — 差异定位用的正则直接读产物里的 `key: true/false` 写法；产物格式若改键名写法，定位会退化成「内容与档案不同」而不是指名模块 key。判定不受影响（逐字节比对仍是唯一判据）。

## Deferred Issues
- 批级检查的后端那半在本机跑不通：`scripts/verify-before-push.mjs:141` 的 `readdirSync(backend/agent-runtime/pi)` 抛 ENOENT——该目录在本工作副本里不存在（`backend/agent-runtime/` 是空目录，且 `backend/agent-runtime` 未被 HEAD 跟踪），脚本在任何检查开始前就崩。本票未碰该路径（提交里没有 backend/agent-runtime）。要跑全量批闸需先在本机补出该目录。
- `web/test/canvas-sync-progress.test.ts:319` 有一条真实断言不符（期望 `"场景：甲新乙"` 实收 `"场景：甲新"`），不属 CRLF 噪音也不属本票范围——本票对 web/ 的唯一改动是 package.json 一行 script。是既有状态，需要编排层判断归哪张票（执行方不自行决定别的票怎么修）。
- 本机已知噪音（非本票回归）：`gofmt -l .` 会列出全仓文件（core.autocrlf=true 的检出产物）；`bun run test` 全量单进程跑到末尾会 `oh no: Bun has crashed`（Bun 1.3.14，本轮实测 2707 pass / 15 fail 后段错误收场）；`docker/inspiration-release` 用了 Linux-only 的 `syscall.Flock`，Windows 上编译不过。

## Threat Flags
None —— 本票没有新增端点、认证路径或信任边界；新增的只有两个本地脚本与一道只读门禁。

## Issues Encountered
- 先跑 `-check` 时它对 full 档位报红（退出码 1，判「内容与档案不同（模块 key 取值一致）」）。原因不是判据写错：Windows autocrlf 把两个生成物检出成 CRLF，而生成器写 LF，逐字节比对必然不一致。补 `.gitattributes` 的 `text eol=lf` 并重跑生成器后 `-check` 转绿——这条正是票面 T3「换行噪声收口」要治的病。
- 门禁第一版在负控时末行只印 `exit status 1`（`go run` 的包装文案），信息量不够。改成从生成器 stdout 里取逐产物的差异行来概括，末行才真正「指名差异的模块 key 与文件名」。

## Next Phase Readiness
- 02-09 接手容器/CI 入口时照 R3：`Dockerfile` 的生成器阶段必须 `COPY backend/third_party`（go.mod 本地 replace）与 `deploy/profiles`，且 `COPY --from=deploy-profile` 必须排在 `COPY web ./` **之后**；`backend/Dockerfile` 的生成器步骤落在 `COPY backend ./` 与 `go build` 之间。
- 02-01 的门禁是只读的（`-check` 不写盘），与 02-09 的判据脚本（备份后还原两个生成物）不冲突；但两者运行期都会碰这两个文件，仍按 wave 1→2 顺序跑。
- 后端与前端在 dev 下永远同档位：`.devcontainer/dev.sh` 的 `start_backend()` 与 `start_web()` 读同一份生成物；换档位只改 `DEPLOY_PROFILE` 环境变量。

## Self-Check: PASSED
- key files 在盘：`scripts/build-deploy-profile.mjs`、`scripts/verify-deploy-profile-generated.mjs`、`backend/cmd/deploy-profile/main.go`（`-check` 开关在 `main.go:54`）、`.gitattributes`（两条 `text eol=lf`）、`web/package.json`（`build:deploy`）、`.github/workflows/quality.yml`（新增一步）、`scripts/verify-before-push.mjs`（`deploy:profile-generated`）、`.devcontainer/dev.sh`（档位入口）。
- 提交 hash 实测（`git log --grep="(02-01):"`）：`8eafdad05d396027d6d61d2895970d5e72450a0a`、`a0e20b5e766eca277aed8096d8569ba5e1519717`、`9aff990161dd9672ca80e5a66d120e0676955c2b`，三条都是当前分支 `feat/phase-01-modular-agent-runtime` 的祖先（`git rev-list --ancestry-path <sha>..HEAD --count` = 0）；`git show --diff-filter=D --name-only HEAD` 无输出（本票没有误删文件）。
- 票面 verify 复跑（提交后）：T1 退出码 0、T2 退出码 0、T3 退出码 0。
- 工作区：两个生成物提交态仍是 full 档位且不在 `git status` 里（LF 噪声已消）；其余 `git status` 条目是并发票（02-08 console 接线）的在途改动，本票未触碰。
- 上下文占用自报：约 130k tokens（约为主上下文 600k 预算的两成）。
