// Dramagon 骨架的协议层验收：node --test。
//
// 关注点只有一个——Go 侧 backend/internal/agent/runtime/runtime.go 的 ReadOutput
// 能否正确消费骨架的 stdout：settled → nil；runtime_error / bridge_error → error；
// approval_wait → 识别但不当作错误。
//
// 反例（Go 侧判定）：骨架若只发 progress 就退出、从不发 settled，
// ReadOutput 会返回 "agent runtime closed before settled: unexpected EOF"，
// 整轮运行被判失败。所以下面每个成功用例都必须断言 settled 真的出现了。

import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createRuntimeHost } from "./runtime.mjs";
import { createRegistry, registerAdapter } from "./adapters/registry.mjs";

const runtimePath = join(dirname(fileURLToPath(import.meta.url)), "runtime.mjs");

// 喂若干行 JSONL 给骨架，收集 stdout 的 JSONL 事件。
function runRuntime(lines) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [runtimePath], { stdio: ["pipe", "pipe", "inherit"] });
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      const events = stdout
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => JSON.parse(line));
      resolve({ code, events });
    });
    for (const line of lines) child.stdin.write(`${line}\n`);
    child.stdin.end();
  });
}

// 一条合法 ProcessRequest 形状的请求（字段名照 Go 侧 ProcessRequest 的 json tag）。
function processRequest(overrides = {}) {
  return JSON.stringify({
    bridgeURL: "http://127.0.0.1:1",
    bridgeToken: "t".repeat(64),
    prompt: "hello",
    systemPrompt: "",
    tools: [{ name: "canvas_apply_ops" }],
    model: { id: "m" },
    ...overrides,
  });
}

function eventsOfKind(events, kind) {
  return events.filter((event) => event.event === kind);
}

test("合法 ProcessRequest 输出 settled", async () => {
  const { code, events } = await runRuntime([processRequest()]);
  assert.equal(eventsOfKind(events, "settled").length, 1, `events: ${JSON.stringify(events)}`);
  assert.equal(eventsOfKind(events, "runtime_error").length, 0);
  assert.equal(code, 0);
});

test("畸形 JSON 输出 runtime_error 且带 message", async () => {
  const { code, events } = await runRuntime(["{not json"]);
  const errors = eventsOfKind(events, "runtime_error");
  assert.equal(errors.length, 1, `events: ${JSON.stringify(events)}`);
  assert.equal(typeof errors[0].message, "string");
  assert.notEqual(errors[0].message, "");
  assert.equal(eventsOfKind(events, "settled").length, 0);
  assert.equal(code, 1);
});

test("非对象输入输出 runtime_error", async () => {
  const { events } = await runRuntime(["[1,2,3]"]);
  const errors = eventsOfKind(events, "runtime_error");
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /must be a JSON object/);
});

test("adapter 注册表按 name 解析", async () => {
  const pi = await runRuntime([processRequest({ adapter: "pi" })]);
  assert.equal(eventsOfKind(pi.events, "settled").length, 1);

  // dsh 自 01-07 起是真实 adapter（spawn dsh 进程）：本用例只断言「注册表能按 name
  // 解析出 adapter」，不依赖本机是否装了可用的 dsh —— 装了会走真实执行并回 settled，
  // 没装则 spawn 失败回 runtime_error，两条路径都不该让解析本身失败。
  const dsh = await runRuntime([processRequest({ adapter: "dsh" })]);
  const dshKinds = new Set(dsh.events.map((event) => event.event));
  assert.ok(
    dshKinds.has("settled") || dshKinds.has("runtime_error"),
    `dsh 应被解析并给出终局事件，实际: ${[...dshKinds].join(",")}`,
  );

  // 未注册的名字：注册表解析失败。
  const unknown = await runRuntime([processRequest({ adapter: "nope" })]);
  const unknownErrors = eventsOfKind(unknown.events, "runtime_error");
  assert.equal(unknownErrors.length, 1);
  assert.match(unknownErrors[0].message, /unknown Agent runtime adapter: nope/);
  assert.equal(eventsOfKind(unknown.events, "settled").length, 0);
});

// Go 侧用 runtime 选实现（拉起哪个入口文件），骨架用 adapter 选内部 adapter；
// 两个命名空间不能互相解释：runtime: "dramagon" 落到骨架里必须仍是默认 adapter。
test("runtime 字段不参与 adapter 解析", async () => {
  const { code, events } = await runRuntime([processRequest({ runtime: "dramagon" })]);
  assert.equal(eventsOfKind(events, "settled").length, 1, `events: ${JSON.stringify(events)}`);
  assert.equal(eventsOfKind(events, "runtime_error").length, 0);
  assert.equal(code, 0);
});

test("approval_wait 两种形状都不破坏 settled 判定", async () => {
  const model = await runRuntime([processRequest({ permissions: { pause: "model" } })]);
  const modelWaits = eventsOfKind(model.events, "approval_wait");
  assert.equal(modelWaits.length, 1);
  assert.equal(modelWaits[0].reason, "awaiting_approval");
  assert.equal(modelWaits[0].approvalId, undefined);
  assert.equal(eventsOfKind(model.events, "settled").length, 1);

  const tool = await runRuntime([
    processRequest({
      permissions: { pause: "tool", approvalId: "approval-7", callId: "call-9" },
      tools: [{ name: "canvas_apply_ops" }],
    }),
  ]);
  const toolWaits = eventsOfKind(tool.events, "approval_wait");
  assert.equal(toolWaits.length, 1);
  assert.equal(toolWaits[0].approvalId, "approval-7");
  assert.equal(toolWaits[0].toolName, "canvas_apply_ops");
  assert.equal(toolWaits[0].callId, "call-9");
  assert.equal(eventsOfKind(tool.events, "settled").length, 1);
  // 审批等待不是失败：骨架不得因为它改退出码。
  assert.equal(tool.code, 0);
});

test("多条 JSONL 请求逐行应答", async () => {
  const { events } = await runRuntime([processRequest(), processRequest({ adapter: "pi" })]);
  assert.equal(eventsOfKind(events, "settled").length, 2);
  assert.equal(eventsOfKind(events, "runtime_error").length, 0);
});

// 反例：没有 settled 的应答（未知 adapter / 畸形输入）会让 Go 侧
// ReadOutput 返回错误——上面用例已经断言这些路径 eventsOfKind(settled) 为 0。
// dsh 不在此列：它是真实 adapter，本机装了 dsh 会正常回 settled。
test("缺 settled 的应答必然让 Go 侧判失败", async () => {
  for (const line of ["{not json", processRequest({ adapter: "nope" })]) {
    const { events } = await runRuntime([line]);
    assert.equal(eventsOfKind(events, "settled").length, 0, `line: ${line}`);
    assert.ok(eventsOfKind(events, "runtime_error").length > 0, `line: ${line}`);
  }
});

// G-01-6：骨架必须对 container 执行位响亮报错。registry 接受 container 声明
//（起容器入内执行是 ContainerDriver 的事），但宿主只实现了 local——若这里静默
// 按 local 跑，声明就变成了无声撕掉隔离边界。用进程内 createRuntimeHost 驱动
// 同一段分发逻辑（自建注册表才能登记 container adapter；内置 pi/dsh 都是 local）。
test("container 执行位经骨架运行响亮报 runtime_error，不静默按 local 跑", async () => {
  const registry = createRegistry();
  let ran = false;
  registerAdapter(registry, {
    name: "boxed",
    contractVersion: 1,
    execution: "container",
    capabilities: ["events", "run"],
    project: () => null,
    run: () => {
      ran = true;
      return [];
    },
  });
  const events = [];
  const host = createRuntimeHost({
    registry,
    emit: (event, payload = {}) => events.push({ event, ...payload }),
    exit: () => {},
  });

  await host.handleLine(processRequest({ adapter: "boxed" }));

  const errors = eventsOfKind(events, "runtime_error");
  assert.equal(errors.length, 1, `events: ${JSON.stringify(events)}`);
  assert.match(
    errors[0].message,
    /execution "container" is declared but this runtime host only supports "local"/,
  );
  assert.equal(ran, false, "container 声明不得静默降级成 local 执行");
  assert.equal(eventsOfKind(events, "settled").length, 0);
});
