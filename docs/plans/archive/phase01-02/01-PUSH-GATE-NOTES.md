---
phase: 01
kind: NOTES
created: 2026-12-06
scope: 推送门禁在 Windows 宿主上的口径与三类噪音的判定法
---

# 推送门禁：Windows 宿主上的正确跑法

phase 01 推送前在这台机器上踩了五个坑，逐条留档，避免下次重复。

## 1. 门禁必须在 LF 检出里跑（不是宿主工作区）

宿主工作区是 `core.autocrlf=true` 的 CRLF 检出，`gofmt -l` 与 Prettier 都会把**内容一致**的文件报成不合法，
门禁因此全红而实现无错。正确做法：在容器里做一份独立 LF 检出再跑门禁。

```bash
docker exec yingce-dev bash -c 'cd /tmp && git clone --no-hardlinks -q /workspaces/open-ai-canvas verify-lf \
  && cd verify-lf && git checkout -q feat/phase-01-modular-agent-runtime \
  && ln -sfn /workspaces/open-ai-canvas/web/node_modules web/node_modules \
  && echo "web/node_modules" >> .git/info/exclude'
docker exec -d yingce-dev bash -c 'cd /tmp/verify-lf && bun scripts/verify-before-push.mjs > /tmp/verify.log 2>&1; echo exit=$? > /tmp/verify.status'
```

LF 检出 = CI 同口径（CI 跑 ubuntu-latest）。`web/node_modules` 用软链复用宿主依赖，别复制。

## 2. 三类「红」的性质不同，判定法也不同

| 现象 | 性质 | 判定法 |
| --- | --- | --- |
| `backend:gofmt` 列出**全仓**文件 | CRLF 检出噪音 | 在 LF 检出里复跑；仍红的才是真问题 |
| `web:format` 列出改动面文件 | 同上（Prettier 把 CRLF 当格式差异） | 同上 |
| `web:inspiration-release` 编译失败（`syscall.Flock` undefined） | 平台专属代码，Windows 编不了 | LF 检出里复跑；Linux CI 才是权威 |
| `backend:test-app-*` 红但失败名只有音频三例 | 既存噪音 | 在**基提交**上复现同样失败 → 非本分支引入 |
| `web:e2e` 失败 | 可能是环境（无 Chrome）也可能是回归 | 宿主有 Chrome 时带 `CHROME_BIN` 跑；再在 `origin/main` 基线上跑同一命令对比，失败完全相同即既存 |

基线对照用独立 worktree（不要在门禁检出里切分支，会撞未跟踪文件）：

```bash
git worktree add .local/verify-main origin/main
cd .local/verify-main/web && ln -sfn ../../../web/node_modules node_modules
CHROME_BIN="C:/Program Files/Google/Chrome/Application/chrome.exe" bun scripts/previs-p0-chrome-e2e.mjs
```

## 3. CI 才有、本地没有的检查：golangci-lint

`Agent architecture and static checks` 这个 job 还跑 `golangci-lint v2.5.0`（配置 `backend/.golangci.yml`，
启用 govet / ineffassign / staticcheck，范围 `./internal/agent/...`）。本地门禁明确标注它未覆盖。

装同版本复现（容器里）：

```bash
docker exec yingce-dev bash -c 'cd /tmp && curl -sL -o gcl.tar.gz \
  https://github.com/golangci/golangci-lint/releases/download/v2.5.0/golangci-lint-2.5.0-linux-amd64.tar.gz \
  && tar xzf gcl.tar.gz && mkdir -p /home/vscode/.local/bin \
  && cp golangci-lint-2.5.0-linux-amd64/golangci-lint /home/vscode/.local/bin/'
docker exec yingce-dev bash -c 'cd /workspaces/open-ai-canvas/backend \
  && PATH=/home/vscode/.local/bin:$PATH golangci-lint run --config=.golangci.yml ./internal/agent/...'
```

## 4. 构建期常量在测试环境不存在

`__M_<模块>__` 是 vite.config.ts 的 `define` 注入的构建期常量，Vite 打包时替换成字面量；
Bun 测试不经 Vite，自由变量落全局作用域——没定义就是 `ReferenceError`。
垫片：`web/test/preload-deploy-modules.ts`（值取自生成物 `deploy-modules.generated.ts`，不手抄），
注册在 `web/bunfig.toml` 的 `preload`。**常量名带尾部双下划线**（`__M_DRAMA__`）。

## 5. 手写模块桩必须覆盖模块实际用到的导出

`mock.module("antd", () => ({...}))` 这类手写桩，模块新增导入就会在**链接期**报
「Export named 'X' not found」。其余 harness 多为 `{...antd}` 全量展开，不受影响。
发现方式：把失败用例单独跑，看是不是「链接期找不到导出」而不是断言失败。
