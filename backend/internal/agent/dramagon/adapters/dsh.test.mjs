// DSH adapter 与 adapter 注册表验收：node --test。
//
// 不真跑 dsh：翻译表直接喂原生事件，run 用注入的假 spawn（CI 上没有 dsh）。
// 事件名与字段取自 @deepseek-ai/dsh-headless@0.2.2-rc.5 的 --json 投影源码
// （本机 dsh 0.1.5-rc.1 不认 --json，实测过程见票 01-07 报告）。

import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";

import { TRANSLATORS, createDshAdapter, dshAdapter } from "./dsh.mjs";
import { CAPABILITIES, createRegistry, listAdapters, registerAdapter, resolveAdapter } from "./registry.mjs";

// backend/internal/agent/contract/events.go 的 12 个 EventKind。
const CONTRACT_EVENT_KINDS = [
  "message_start",
  "message_delta",
  "message_end",
  "session_snapshot",
  "tool_validation_failed",
  "compaction_start",
  "compaction_end",
  "error",
  "settled",
  "runtime_error",
  "bridge_error",
  "approval_wait",
];

// 假 spawn：返回 node:child_process.spawn 在 stdio:["ignore","pipe","pipe"] 下的子进程形状，
// 并记录调用参数。close / error 在下一个 tick 发出，run 的监听器已挂好。
function fakeSpawn({ lines = [], stderr = "", exitCode = 0, spawnError = null, throws = null } = {}) {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    if (throws) throw throws;
    const child = new EventEmitter();
    child.stdout = Readable.from(lines.map((line) => `${line}\n`));
    child.stderr = Readable.from(stderr === "" ? [] : [stderr]);
    setImmediate(() => {
      if (spawnError) child.emit("error", spawnError);
      else child.emit("close", exitCode);
    });
    return child;
  };
  spawn.calls = calls;
  return spawn;
}

function collect() {
  const events = [];
  return { events, emit: (event) => events.push(event) };
}

function kindsOf(events) {
  return events.map((event) => event.event);
}

// 反例（用例 1）：翻译层若把 DSH 特有字段提升到 contract 顶层，下面「顶层只有
// event / message / payload」的断言会失败——契约面只有这三个字段，塞进去等于让
// Go 侧依赖 DSH 的私有形状。
test("翻译表把 DSH 原生事件投影成契约事件，DSH 字段留在 payload", () => {
  const adapter = createDshAdapter();
  const cases = [
    // [DSH 原生事件, 期望 contract EventKind]
    [{ type: "session", sessionId: "session-1", cwd: "/repo" }, "session_snapshot"],
    [{ type: "status", phase: "turn_start", turn: 1 }, "message_start"],
    [{ type: "thinking", text: "先看配置" }, "message_delta"],
    [{ type: "text", text: "完成" }, "message_delta"],
    [{ type: "status", phase: "turn_end", turn: 1, reason: { kind: "completed" } }, "message_end"],
    [{ type: "final", sessionId: "session-1", reason: { kind: "completed" }, text: "完成" }, "settled"],
    // 失败的一轮：DSH 仍发 final，但 reason.kind === "error" 且退出码为 1。
    [
      { type: "final", sessionId: "session-1", reason: { kind: "error", error: { code: "E_MODEL", message: "boom" } }, text: "" },
      "runtime_error",
    ],
    [{ type: "error", message: "a task is required" }, "runtime_error"],
    // 工具执行失败用治理层 error 承载。
    [{ type: "tool_result", callId: "call-1", status: "error", result: "", error: { code: "E_TOOL" } }, "error"],
    // 契约没有对应 kind 的事件不投影。
    [{ type: "status", phase: "step_start", turn: 1, step: 2 }, null],
    [{ type: "status", phase: "step_end", turn: 1, step: 2, usage: { inputTokens: 3, outputTokens: 4 } }, null],
    [{ type: "tool_call", callId: "call-1", tool: "bash", input: { command: "ls" } }, null],
    [{ type: "tool_result", callId: "call-1", status: "completed", result: "ok" }, null],
  ];

  for (const [raw, expected] of cases) {
    const projected = adapter.project(raw);
    if (expected === null) {
      assert.equal(projected, null, `不投影: ${JSON.stringify(raw)}`);
      continue;
    }
    assert.equal(projected.event, expected, `kind: ${JSON.stringify(raw)}`);
    assert.deepEqual(
      Object.keys(projected).filter((key) => !["event", "message", "payload"].includes(key)),
      [],
      `contract 顶层只允许 event / message / payload: ${JSON.stringify(raw)}`,
    );
    // DSH 特有字段一个不少地留在 payload 里。
    assert.deepEqual(projected.payload, raw, `payload 保真: ${JSON.stringify(raw)}`);
  }
});

test("失败投影带 contract 顶层 message", () => {
  const adapter = createDshAdapter();
  assert.equal(adapter.project({ type: "error", message: "a task is required" }).message, "a task is required");
  assert.equal(
    adapter.project({
      type: "final",
      sessionId: "s",
      reason: { kind: "error", error: { code: "E_MODEL", message: "boom" } },
      text: "",
    }).message,
    "boom",
  );
  // 成功路径不带 message（内容在 payload 里）。
  assert.equal(adapter.project({ type: "final", sessionId: "s", reason: { kind: "completed" }, text: "ok" }).message, undefined);
});

test("翻译表里出现的每个 kind 都是契约 EventKind", () => {
  for (const [name, translator] of Object.entries(TRANSLATORS)) {
    const kinds = [];
    if (translator.kind !== undefined && translator.kind !== null) kinds.push(translator.kind);
    for (const kind of Object.values(translator.kindBy?.map ?? {})) kinds.push(kind);
    if (translator.kindBy?.fallback !== undefined) kinds.push(translator.kindBy.fallback);
    for (const kind of kinds) {
      assert.ok(CONTRACT_EVENT_KINDS.includes(kind), `${name} 映射到未知 kind: ${kind}`);
    }
  }
});

test("四个协议层事件映射正确", () => {
  const adapter = createDshAdapter();
  assert.equal(adapter.project({ type: "final", sessionId: "s", reason: null, text: "done" }).event, "settled");
  assert.equal(adapter.project({ type: "error", message: "dsh: boom" }).event, "runtime_error");
  assert.equal(adapter.project({ type: "bridge_error", message: "bridge down" }).event, "bridge_error");
  assert.equal(
    adapter.project({ type: "approval_wait", reason: "awaiting_approval", approvalId: "approval-7" }).event,
    "approval_wait",
  );
  // 协议层事件的 DSH/pi 私有字段同样留在 payload，不进 contract 顶层。
  const approval = adapter.project({ type: "approval_wait", reason: "awaiting_approval", approvalId: "approval-7" });
  assert.equal(approval.approvalId, undefined);
  assert.equal(approval.payload.approvalId, "approval-7");
  assert.equal(adapter.project({ type: "bridge_error", message: "bridge down" }).message, "bridge down");
});

test("未知事件返回 null 且不抛错", () => {
  const adapter = createDshAdapter();
  for (const raw of [
    { type: "完全未知" },
    { type: "" },
    {},
    { type: "final", reason: "not-an-object" },
    null,
    undefined,
    "final",
    42,
    [{ type: "final" }],
  ]) {
    assert.equal(adapter.project(raw), null, `应返回 null: ${JSON.stringify(raw ?? null)}`);
  }
});

// 反例（用例 4）：注册表若跳过 capability 校验，下面「声明 run 却没有 run」就不会抛错，
// 宿主会在执行时才撞上「declared but not implemented」——把注册期能发现的错误推到运行期。
test("注册表拒绝声明了但没实现的 capability", () => {
  const registry = createRegistry();
  const half = { name: "half", contractVersion: 1, capabilities: ["run"], project: () => null };
  assert.throws(
    () => registerAdapter(registry, half),
    (error) => error instanceof Error && error.message.includes("half") && error.message.includes('"run"'),
    "错误信息必须同时含 adapter 名与缺失的 capability",
  );
  assert.deepEqual(listAdapters(registry), [], "校验失败不得登记");

  // events 的实现就是契约面的 project，缺它由契约面校验拦下（见下一个用例）；
  // 这里只覆盖契约面之外的执行钩子与工具描述。
  for (const capability of CAPABILITIES.filter((name) => name !== "events")) {
    const stub = { name: `stub-${capability}`, contractVersion: 1, capabilities: [capability], project: () => null };
    assert.throws(() => registerAdapter(registry, stub), /does not implement it/, capability);
  }
});

test("注册表接受完整实现并能取回", () => {
  const registry = createRegistry();
  const full = {
    name: "full",
    contractVersion: 1,
    capabilities: ["events", "run", "tools"],
    project: () => null,
    run: () => [],
    tools: () => [],
  };
  registerAdapter(registry, full);
  assert.equal(resolveAdapter(registry, "full"), full);

  // dsh adapter 自身的声明与实现一致。
  registerAdapter(registry, dshAdapter);
  assert.equal(resolveAdapter(registry, "dsh"), dshAdapter);
  assert.deepEqual(dshAdapter.capabilities, ["events", "run"]);
  assert.equal(typeof dshAdapter.project, "function");
  assert.equal(typeof dshAdapter.run, "function");
});

test("注册表拒绝未知 capability、错误契约版本与未注册名字", () => {
  const registry = createRegistry();
  assert.throws(
    () => registerAdapter(registry, { name: "typo", contractVersion: 1, capabilities: ["event"], project: () => null }),
    /unknown capability/,
  );
  assert.throws(
    () => registerAdapter(registry, { name: "old", contractVersion: 2, capabilities: [], project: () => null }),
    /contract version 1/,
  );
  assert.throws(() => registerAdapter(registry, { name: "", contractVersion: 1, project: () => null }), /must declare a name/);
  assert.throws(() => registerAdapter(registry, { name: "noproject", contractVersion: 1, capabilities: [] }), /must implement project/);
  assert.throws(() => resolveAdapter(registry, "nope"), /unknown adapter: nope/);
});

test("listAdapters 返回排序后的稳定名称数组", () => {
  const registry = createRegistry();
  for (const name of ["zeta", "alpha", "mid"]) {
    registerAdapter(registry, { name, contractVersion: 1, capabilities: [], project: () => null });
  }
  const first = listAdapters(registry);
  assert.deepEqual(first, ["alpha", "mid", "zeta"]);
  assert.deepEqual(listAdapters(registry), first);
});

test("run 拉起 dsh 并翻译 NDJSON，profile 取自环境变量", async () => {
  const spawn = fakeSpawn({
    lines: [
      JSON.stringify({ type: "session", sessionId: "session-1", cwd: "/repo" }),
      JSON.stringify({ type: "text", text: "完成" }),
      JSON.stringify({ type: "final", sessionId: "session-1", reason: { kind: "completed" }, text: "完成" }),
      "not json",
      "",
    ],
  });
  const adapter = createDshAdapter({ spawn, env: {} });
  const { events, emit } = collect();
  await adapter.run({ prompt: "  hello  " }, emit);

  assert.deepEqual(spawn.calls.length, 1);
  assert.equal(spawn.calls[0].command, "dsh");
  assert.deepEqual(spawn.calls[0].args, ["--profile", "yingce", "--json", "hello"]);
  // 宿主的 stdin 是 JSONL 协议通道，不能让 dsh 读走。
  assert.deepEqual(spawn.calls[0].options.stdio, ["ignore", "pipe", "pipe"]);

  assert.deepEqual(kindsOf(events), ["session_snapshot", "message_delta", "settled"]);
  // final 已投影出 settled：不得再补一条。
  assert.equal(events.filter((event) => event.event === "settled").length, 1);
  assert.equal(events[0].payload.sessionId, "session-1");
});

test("run 的 profile 可被环境变量覆盖", async () => {
  const spawn = fakeSpawn({ lines: [JSON.stringify({ type: "session", sessionId: "s1", cwd: "/tmp" })] });
  const adapter = createDshAdapter({ spawn, env: { YINGCE_DSH_PROFILE: "headless" } });
  const { events, emit } = collect();
  await adapter.run({ prompt: "hi" }, emit);
  assert.deepEqual(spawn.calls[0].args, ["--profile", "headless", "--json", "hi"]);
  // 有 session 投影 → 正常收尾补 settled。
  assert.deepEqual(kindsOf(events), ["session_snapshot", "settled"]);
});

test("run 在零投影事件时不补 settled（防进程空转被判成功）", async () => {
  const spawn = fakeSpawn({ lines: [], exitCode: 0 });
  const adapter = createDshAdapter({ spawn, env: {} });
  const { events, emit } = collect();
  await adapter.run({ prompt: "hello" }, emit);

  // 真实 dsh 必先发 session；零投影 + 无错误 + 退出码 0 = launcher 静默空转
  // （版本不匹配 / Node 运行时不支持）。此时补 settled 会让 Go 侧把空跑判成成功。
  assert.deepEqual(kindsOf(events), ["runtime_error"]);
  assert.match(events[0].message, /produced no runtime events/);
});

test("run 在有投影事件但未发 settled 时补发 settled", async () => {
  const spawn = fakeSpawn({ lines: [JSON.stringify({ type: "session", sessionId: "s1", cwd: "/tmp" })], exitCode: 0 });
  const adapter = createDshAdapter({ spawn, env: {} });
  const { events, emit } = collect();
  await adapter.run({ prompt: "hello" }, emit);

  assert.deepEqual(kindsOf(events), ["session_snapshot", "settled"]);
  assert.equal(events[1].payload.synthesized, true);
  assert.equal(events[1].payload.exitCode, 0);
});

test("run 把 stderr、失败退出码与 spawn 失败都发成 runtime_error", async () => {
  const stderrCase = createDshAdapter({ spawn: fakeSpawn({ stderr: "dsh: E_MODEL: boom\n", exitCode: 1 }), env: {} });
  const first = collect();
  await stderrCase.run({ prompt: "hello" }, first.emit);
  assert.equal(first.events[0].event, "runtime_error");
  assert.equal(first.events[0].message, "dsh: E_MODEL: boom");

  // 静默崩溃：没有错误事件也没有 stderr，不能被 settled 兜底掩盖成成功。
  // 发过 runtime_error 后不补 settled——否则 ReadOutput 的 lastError 会被 settled 掩盖。
  const silent = createDshAdapter({ spawn: fakeSpawn({ exitCode: 1 }), env: {} });
  const second = collect();
  await silent.run({ prompt: "hello" }, second.emit);
  assert.deepEqual(kindsOf(second.events), ["runtime_error"]);
  assert.match(second.events[0].message, /exited with code 1/);

  const errored = createDshAdapter({ spawn: fakeSpawn({ spawnError: new Error("ENOENT") }), env: {} });
  const third = collect();
  await errored.run({ prompt: "hello" }, third.emit);
  assert.deepEqual(kindsOf(third.events), ["runtime_error"]);
  assert.match(third.events[0].message, /dsh spawn failed: ENOENT/);

  const thrown = createDshAdapter({ spawn: fakeSpawn({ throws: new Error("EACCES") }), env: {} });
  const fourth = collect();
  await thrown.run({ prompt: "hello" }, fourth.emit);
  assert.deepEqual(kindsOf(fourth.events), ["runtime_error"]);
  assert.match(fourth.events[0].message, /dsh spawn failed: EACCES/);
});

test("run 拒绝空 task，不拉起进程", async () => {
  const spawn = fakeSpawn();
  const adapter = createDshAdapter({ spawn, env: {} });
  for (const request of [{}, { prompt: "" }, { prompt: "   " }, { prompt: 42 }, null]) {
    const { events, emit } = collect();
    await adapter.run(request, emit);
    assert.deepEqual(kindsOf(events), ["runtime_error"]);
    assert.match(events[0].message, /non-empty request\.prompt/);
  }
  assert.equal(spawn.calls.length, 0);
});
