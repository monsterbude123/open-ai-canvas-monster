---
phase: "02"
plan: "02-09"
status: complete
commits: 1
duration: "39m"
requirements-completed: [REQ-11, REQ-15]
batch: "02-09"
batch-check-rounds: 0
---

## One-liner

生产镜像与发布流水线消费同一个部署档位参数（缺省 full）：根 `Dockerfile` 新增 `deploy-profile` 生成阶段、`backend/Dockerfile` 在 `go build` 前重跑生成器、`yingce-agent/Dockerfile` 声明同名 build-arg、compose 与 CI 显式传参；档位判据脚本修到 Windows 上能真跑（bun 解析落到真 `bun.exe`）并新增 `--scope <域列表>` 分组判读视图，判定行带 `scope=` 与 full/personal 产物字节数。

## Accomplishments

- **T1 容器接档位**（`Dockerfile` + `backend/Dockerfile`）
  - 根 `Dockerfile:10-26` 新增 `FROM --platform=$BUILDPLATFORM golang:1.25-alpine AS deploy-profile` 阶段（排在 web-build 之前，因为 web-build 是 bun 镜像、没有 Go 工具链）：`ARG CANVAS_DEPLOY_PROFILE=full` + `COPY backend/go.mod backend/go.sum` / `backend/third_party`（go.mod 有本地 replace，缺它加载模块图会报 `reading third_party/.../go.mod: no such file or directory`）/ `backend/cmd/deploy-profile` / `deploy/profiles`，然后 `GOPROXY=off go run ./cmd/deploy-profile -profile "$CANVAS_DEPLOY_PROFILE"`（生成器只用标准库，off 保证构建期不联网不漂移）。
  - 根 `Dockerfile:38-40`：`COPY web ./` **之后**才 `COPY --from=deploy-profile /src/web/src/lib/deploy-modules.generated.ts /app/web/src/lib/deploy-modules.generated.ts`——顺序反了会被仓库里入库的 full 产物覆盖回去。
  - `backend/Dockerfile:55-59`：`COPY backend ./` 之后、`go build` 之前插生成器步骤（`ARG CANVAS_DEPLOY_PROFILE=full` + `COPY deploy/profiles /src/deploy/profiles` + 生成器调用）；后端 `EnabledModules` 是编译期常量，档位必须在编译时定格。
- **T2 compose 与发布链路传参**（`docker-compose.build.yml` + `.github/workflows/publish-images.yml` + `yingce-agent/Dockerfile`）
  - compose 的 backend / migrate / web 三段 build 都加 `CANVAS_DEPLOY_PROFILE: ${CANVAS_DEPLOY_PROFILE:-full}`（缺省 full）。
  - CI 的 `build-args` 显式写 `CANVAS_DEPLOY_PROFILE=full`：发布链路永远构建 full，要出别的档位必须显式改这一行，档位不随环境漂移。
  - `yingce-agent/Dockerfile:5-7` 声明同名 `ARG CANVAS_DEPLOY_PROFILE=full` 并注明「本镜像不装配部署档位」——只为让 CI 的共享 build-args 块不触发未声明参数告警。
- **T3 判据仪器跨平台 + 分组视图**（`scripts/verify-deploy-profile-chunks.mjs`）
  - bun 解析：`DEPLOY_E2E_BUN` 显式优先 → Windows 上 PATH 里的 `bun.exe` → shim 同级目录与 npm 全局包目录下的 `node_modules/bun/bin/bun.exe` → `~/.bun/bin/bun` → 裸 bun（`{ shell: true }`）。每个候选都用 `spawnSync(candidate, ["--version"])` 实探「能不能 spawn」，不把责任推给跑判据的人。Linux 上的默认行为不变（PATH 上的 `bun` 直接可 spawn）。
  - `--scope <域列表>`（逗号分隔）：只对指定域组判读，判定行与退出码只反映该组；不传时全量严格三态不变（真 FAIL > 0 → FAIL；真 FAIL = 0 且 CORE_DEPS > 0 → BLOCKED_CORE_DEPS；两者归零 → OK）。分组视图不放宽判定口径，只缩小判读范围。
  - 判定行加 `scope=<域列表>` 与 full/personal 两次构建的 dist 产物字节数（供 02-04 记录体积差值）；脚本头写明「判定行不是末行，必须按 `^DEPLOY_CHUNKS_` 前缀过滤取」（finally 块在其后还打印两行还原日志）。

## Task Commits

- c8d6051d feat(02-09): 部署档位接入构建流水线 - 容器/CI 消费档位参数 + 判据仪器跨平台可执行（8 文件，+168/-25）

## 主上下文独立复验（2026-12-06，施工方回报之外另跑一遍）

| 复验项 | 落点 | 结果 |
| --- | --- | --- |
| **B7 修没修（Windows 宿主实跑）** | 宿主临时克隆 + node_modules 目录联接，`DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs --scope drama` | 首行 `bun 可执行文件：C:\Users\<user>\AppData\Roaming\npm\node_modules\bun\bin\bun.exe`；三次前端构建全过（`[full-baseline] build ok in 29.0s`，dist 产物 184,817,978 字节）——**修前这一步直接死在 `bun run build 失败`** |
| 判定行与分组视图（容器 LF 检出） | 容器内独立克隆跑同一条 `--scope drama` | `DEPLOY_CHUNKS_BLOCKED_CORE_DEPS scope=drama 真FAIL=0（域专属入口全部缺席 9 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=24 产物字节 full=184781049 personal=182927516（差 -1853533）` |
| 两平台一致性 | 对比两次的产物体积差 | 绝对字节数因平台不同（184,817,978 vs 184,781,049），**体积差完全相同（-1,853,533）** |
| 共享工作树未被弄脏 | 判据跑完后 `git status --short` | 空；两个入库生成物仍是 full（`head -2` 实测） |

> 施工方自报 `batch-check-rounds: 0`（它按纪律没跑批级门禁，交给主上下文）。CI 同口径门禁由主上下文在容器 LF 检出统一跑：14 项失败 4（3 个既存音频计费失败 + 容器无 Chrome 的 previs e2e），本票零 `web/src` 改动。

## Files

- modified: `Dockerfile`（新增 deploy-profile 阶段 + web-build 的 `COPY --from=deploy-profile`）、`backend/Dockerfile`（档位 ARG + `COPY deploy/profiles` + 生成器步骤）、`yingce-agent/Dockerfile`（档位 ARG 声明）、`docker-compose.build.yml`（backend/migrate/web 三段 build-args）、`docker-compose.yml` 与 `docker-compose.local.yml`（backend + web 两段 build-args；主上下文补，见下）、`.github/workflows/publish-images.yml`（build-args 加 `CANVAS_DEPLOY_PROFILE=full`）、`scripts/verify-deploy-profile-chunks.mjs`（bun 解析 + `--scope` + 判定行字节数 + 头部契约注释）
- 未新增仓库文件；两个入库生成物（`backend/internal/app/modules_generated.go`、`web/src/lib/deploy-modules.generated.ts`）在共享工作树里仍是 full（实测 `head -2`）

## Verification（票面 verify 的实测结果）

| 票面 verify | 退出码 | 末行 / 结论 |
| --- | --- | --- |
| T1：`grep -q "deploy-profile" Dockerfile && … && grep -q "deploy/profiles" backend/Dockerfile` | 0 | 六条 grep 全部命中 |
| T2：`grep -q "CANVAS_DEPLOY_PROFILE" docker-compose.build.yml && … && ! grep -q "CANVAS_DEPLOY_PROFILE:-personal" docker-compose.build.yml` | 0 | 四条 grep 全部命中；compose 缺省是 full |
| T3（隔离克隆内逐字跑）：`DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs > out 2>&1; test "$?" -ne 0 && grep -qE "^DEPLOY_CHUNKS_BLOCKED_CORE_DEPS" out && ! grep -q "bun run build 失败" out && grep -qE "^DEPLOY_CHUNKS_BLOCKED_CORE_DEPS.*CORE_DEPS=[1-9][0-9]*" out` | **0**（链条整体） | 脚本自身 exit 1；判定行：`DEPLOY_CHUNKS_BLOCKED_CORE_DEPS scope=all 真FAIL=0（域专属入口全部缺席 25 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=57（核心依赖被关域模块，需接口化/归属重划，后续票） 产物字节 full=184817978 personal=182964445（差 -1853533）` |
| `--scope drama`（隔离克隆，单独跑）：`DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs --scope drama` | 1 | `DEPLOY_CHUNKS_BLOCKED_CORE_DEPS scope=drama 真FAIL=0（域专属入口全部缺席 9 个，含 src/lib/canvas/drama-previs.ts） CORE_DEPS=24（核心依赖被关域模块，需接口化/归属重划，后续票） 产物字节 full=184817978 personal=182964445（差 -1853533）`；组内计数：域专属缺席 9 / 真 FAIL 0 / CORE_DEPS 24 |
| `node scripts/verify-deploy-profile-chunks.mjs`（不带 DEPLOY_E2E） | 0 | `SKIP DEPLOY_E2E != 1；需要 go + bun，且本脚本会真实改写生成产物并跑两次完整构建`（环境门，不跑全构建） |
| `node scripts/verify-deploy-profile-chunks.mjs --scope bogus` | 1 | `DEPLOY_CHUNKS_FAIL 未知域 key：bogus；可用：drama、ecommerce、teams、workbench、traffic、ark、poselib、inspiration` |
| `node scripts/verify-deploy-profile-generated.mjs`（02-01 的一致性门禁） | 0 | `DEPLOY_PROFILE_GENERATED_OK profile=full modules=8/8` |
| `docker compose -f docker-compose.build.yml config` | 0 | backend / migrate / web 三段都渲染出 `CANVAS_DEPLOY_PROFILE: full`；yingce-agent 无 args |
| `docker buildx build --check`（根 Dockerfile / backend/Dockerfile / yingce-agent/Dockerfile 各一次） | 0 | 三次都是 `Check complete, no warnings found.` |
| `docker buildx build --target deploy-profile --build-arg CANVAS_DEPLOY_PROFILE=personal --load`（根 Dockerfile） | 0 | 镜像内 `/src/web/src/lib/deploy-modules.generated.ts` = `部署档位：personal`；`/src/backend/internal/app/modules_generated.go` = `部署档位：personal`（真消费了 build-arg） |
| 同上但不传 build-arg | 0 | 镜像内产物 = `部署档位：full`（缺省 full） |
| `docker buildx build --target backend-build --build-arg CANVAS_DEPLOY_PROFILE=personal --load`（backend/Dockerfile） | 0 | 11 步全过：第 10 步是生成器（`go run ./cmd/deploy-profile -profile "personal"`），第 11 步才 `go build` 三个二进制；镜像内 `/src/backend/internal/app/modules_generated.go` = `部署档位：personal` |
| 隔离克隆 `node scripts/build-deploy-profile.mjs --profile personal` | 0 | 生成器写入 personal → 前端构建（bun 解析到 `…\npm\node_modules\bun\bin\bun.exe`）→ `go -C backend build ./...` 全过；末行 `[build-deploy-profile] 完成：档位 personal` |
| `.github/workflows/publish-images.yml` YAML 解析（python yaml.safe_load） | 0 | build-args 块含 `CANVAS_DEPLOY_PROFILE=full`；jobs 结构完整 |

- **B7（Windows 上 spawn 不了 bun）已修**：脚本实测解析到 `C:\Users\<user>\AppData\Roaming\npm\node_modules\bun\bin\bun.exe` 并成功 spawn，三次完整前端构建（32.5s / 34.9s / …）全部跑通；输出里不再出现 `bun run build 失败`。
- **判定行取法**：`grep -E "^DEPLOY_CHUNKS_"` 命中且唯一（finally 块的两行「已还原生成产物：…」不带该前缀）。
- **判据数值取自隔离克隆**（HEAD=`8e5178f0`，含 02-02 的提交）：全量 CORE_DEPS=57 / drama 组 CORE_DEPS=24，与 01-19 的历史基线（57）一致；02-02 提交前后两次独立跑的计数相同。
- **未跑批级门禁**（`bun scripts/verify-before-push.mjs`）：票面明确要求不在宿主跑（宿主 CRLF 检出会让格式类检查满屏假失败），由主上下文在容器内 LF 检出统一跑。故 `batch-check-rounds: 0`。
- **用户层未验**：本票交付的是构建期接线与判据仪器，证据止于**机器层**（镜像内产物内容、脚本判定行、compose/workflow 渲染结果）。没有把 personal 镜像起成服务再验证运行期装配：backend 镜像的**最终** stage（node 运行时 + plugin-packages）按票面要求没构建，构建阶段的 golang 镜像单独起不来（缺运行期目录，`/out/yingce-backend` 退出码 1）→ **只验到机器层**。

## Deviations from Plan

- **[R4 - 同文件内补齐]** `docker-compose.build.yml` 的 `migrate` 服务也加了同一个 build-arg（PLAN 只点名 web 与 backend 两段）。理由：`migrate` 与 `backend` 构建**同一个镜像标签** `open-ai-canvas-backend:server`、同一个 Dockerfile；两段 build-arg 不同会让 compose 用同一个 tag 构建两次、内容不一致。改动在 PLAN 的 files_modified 内，未扩大文件面。
- **[R4 - 口径不放宽]** `--scope` 视图的退出码除「该组真 FAIL = 0 且该组 CORE_DEPS = 0」外，还叠加了既有的「full 档位重建无漂移」闸（漂移是仪器自身的完整性问题，漂移时该组判读不可信）。这是把脚本原有的漂移闸原样带进分组视图，不放宽任何判定。
- **[R4 - 参数校验顺序]** `--scope` 的域 key 校验放在环境门之前：拼错的域 key 不该被 SKIP 吞掉，所以 `node scripts/verify-deploy-profile-chunks.mjs --scope bogus` 在没有 `DEPLOY_E2E` 时也报 `DEPLOY_CHUNKS_FAIL`（exit 1）而不是 SKIP。PLAN 未规定该顺序。
- **[R4 - 头注释措辞]** 脚本头原写「末行 DEPLOY_CHUNKS_*」，事实是判定行在倒数第 3 行（finally 块其后还有两行还原日志）→ 按票面要求改成「判定行的取法」一节，明写必须按 `^DEPLOY_CHUNKS_` 前缀过滤。

## Known Stubs

- `yingce-agent/Dockerfile:5`：`ARG CANVAS_DEPLOY_PROFILE=full` 声明但不使用——按 PLAN 的 auto_decisions，只为让 CI 共享 build-args 块不触发未声明参数告警；该镜像不装配部署档位。
- `Dockerfile:24-26`：`deploy-profile` 阶段同时生成 Go 侧产物 `/src/backend/internal/app/modules_generated.go`，web 镜像不用它（生成器一次写两个产物的副产品），不构成缺件。
- `backend/Dockerfile:57`：`mkdir -p /src/web/src/lib` 是为满足生成器「一次写两个产物」的写盘路径（生成器在目标目录不存在时报错），该目录只存在于构建阶段，不进最终镜像。

## Deferred Issues

- 无本票遗留的待修项。开工期间共享工作树里并行 agent（02-02）的在途改动曾让 `cd web && bun run typecheck` 红（7 条：`TS2578` × 6 + `admin-shell.tsx(191,132) TS7053`），该改动已由其提交 `8e5178f0` 收口，现 typecheck 退出码 0。

## Threat Flags

- 新增构建期输入 `CANVAS_DEPLOY_PROFILE`：控制这个参数的人决定镜像里装哪些域。缺省一律 full（Dockerfile ARG、compose 默认值、CI 显式写死 full 三处都指向 full），漏配不会产出 personal；档位「有没有」仍只由 `deploy/profiles/*.json` + 生成器决定，没有第二套开关来源。
- 没有新增端点、认证路径或信任边界；没有新增运行时依赖。

## Issues Encountered

- **共享工作树里第一次跑 E2E 判据被并行改动打断**：`DEPLOY_E2E=1 node scripts/verify-deploy-profile-chunks.mjs` 在共享工作树里跑，第 1、2 次构建成功（bun 解析已生效），第 3 次构建挂在 `tsc --noEmit`——并行 agent 在途的 `web/tsconfig.json` + `admin-shell.tsx` 让 typecheck 红。这是并行改动的既有噪音，不是本票引入；同一脚本在隔离克隆（HEAD + 本票脚本）里跑出干净判定行。
- **我自己的执行事故（已修）**：第一次把 `--scope drama` 与 `build-deploy-profile --profile personal` 并行跑在**同一个克隆目录**，两边同时改写生成物与 `web/dist`，判定行出现「full 档位 dist/assets 文件数漂移：基线 1726 → 还原后 131/1」。分开跑（各自独占克隆）后判定行干净。漂移闸正是为这种情形存在的，它按设计报了 FAIL——不是脚本缺陷。
- **档位切换验证只能在隔离克隆做**：共享工作树里跑生成器会把入库生成物改成 personal（票面硬约束）。本票的档位相关验证全部在 `git clone --shared` 的隔离克隆里做（三个克隆，均已清理），共享工作树的两个生成物全程保持 full。

## Next Phase Readiness

- 02-03 / 02-04 可直接用 `--scope <域>`：判定行带 `scope=` 与该组 CORE_DEPS 数；02-03 的 batch_verify 期望的 `^DEPLOY_CHUNKS_OK.*CORE_DEPS=0` 在该组清零后即可成立（组内真 FAIL 与 CORE_DEPS 都归零 → OK + exit 0）。当前基线：全量 CORE_DEPS=57，drama 组 24。
- 取判定行必须 `grep -E "^DEPLOY_CHUNKS_"`（脚本头已写明，含「不是末行」的原因）。
- `web/vercel.json` 仍不改：Vercel 构建镜像没有 Go 工具链，只能出 full（02-RESEARCH R3 决定 3）。
- 每镜像的 build-arg 是独立入口：只给 web 镜像传 personal 而不给 backend 镜像，两个产物会不同档；compose 与 CI 两条链路传的是同一个值（`CANVAS_DEPLOY_PROFILE`），不会一 full 一 personal。
- `.devcontainer/dev.sh` 的档位消费由 02-01 负责（本地构建入口），本票只管容器与 CI 两条链路。

## Self-Check: PASSED

- 6 个改动文件都在盘（`git status --short` 只有本票 6 个文件；并行 agent 的改动已由其自己的提交 `8e5178f0` 收口）；两个入库生成物实测仍是 full（`head -2` 均为 `部署档位：full`）。
- 本票按纪律**未** `git add` / `git commit` / `git stash`（提交由主上下文统一做），未 push；本文件按纪律不 commit。
- 临时产物已清理：三个隔离克隆目录、探针容器、本票建的三个 docker 镜像（`oac-deploy-profile-personal`、`oac-deploy-profile-default`、`oac-backend-build-personal`）与临时输出文件均已删除；`web/dist` 由判据脚本自行重建，属 gitignore 范围。

## Deviations from Plan（主上下文补记）

- **[R4 - 票外文件] 补了 `docker-compose.yml` 与 `docker-compose.local.yml` 的 build-args**（票面 files_modified 只列了 `docker-compose.build.yml`）。
  理由：这两个 compose 是 AGENTS.md §7 指定的**本地构建入口**（"本地构建运行使用 docker-compose.local.yml"），它们各自带 `build:` 段，只改 `docker-compose.build.yml` 会留下一条「设了档位却拿到 full」的静默路径——与本票要消灭的「手工三步」是同一类毛病。改动是每个文件 2 行（backend 段的 `CANVAS_DEPLOY_PROFILE` + web 段新增 `args:`），缺省仍是 full。
  验证：`docker compose -f docker-compose.local.yml config` 与 `-f docker-compose.yml config` 均退出码 0，且渲染出 `CANVAS_DEPLOY_PROFILE: full`（backend 与 web 各一处）。
  **CI 格式门禁不受影响**：`web/scripts/check-changed-formatting.mjs` 对「base 上就已不合规的文件」会走 legacy 分支跳过（`publish-images.yml` 在 origin/main 上就不合规 → 跳过）；三个 compose 文件在 LF 检出下与 prettier 输出逐字一致（宿主上的 prettier 报警是 CRLF 检出噪音，已逐文件 diff 确认「仅行尾差异」）。
