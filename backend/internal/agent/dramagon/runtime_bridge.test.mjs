// Dramagon openai 执行路径的两条接线验收：stdout 契约形状 + 宿主回调面投递。
//
// 这两条都是「真实端到端跑一次才暴露」的缺陷，票面判据（事件种类序列）测不到：
//
//  1. stdout 契约形状。Go 侧 ReadOutput 按 `message string` 解整行（runtime.go），
//     顶层 `message` 放对象会让整行解码失败、本轮直接判失败——而事件种类序列
//     断言完全看不出这个问题。判据：任何 stdout 事件的顶层 `message` 要么不存在，
//     要么是字符串；其余字段一律在 payload 里。
//
//  2. 宿主回调面投递。app 只从桥回调 POST /event 消费治理层事件
//     （cloudAgentPiEvent → broadcastAgentEvent → 落库 + 推前端），stdout 上的
//     message_delta 没有任何路径到达用户。判据：带 bridgeURL/bridgeToken 时三条
//     治理层事件按平铺 {type, ...} 投递且带 bearer；settled 只写 stdout、不投递；
//     投递失败必须发 bridge_error 且不发 settled（回复送不到比本轮失败更糟）。
//
// 反例（各自会让哪条断言失败）：
//   - message_end 把 assistant 消息对象放在顶层 message → 用例 1 失败（Go 侧会整行解码失败）。
//   - 只写 stdout 不发桥回调 → 用例 2 的投递序列为空（UI 永远看不到回复）。
//   - 桥投递失败仍继续发 settled → 用例 3 失败（丢回复却判成功）。
//   - bridgeURL / bridgeToken 只给一半被当成「没有回调面」→ 用例 4 失败（静默丢回灌面）。

import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { createRuntimeHost } from "./runtime.mjs";

const TOKEN = "t".repeat(64);
const LLM = { baseUrl: "http://127.0.0.1:9/v1", apiKey: "sk-test", model: "glm-5" };

// 一条带 llm 的合法请求（字段名照 Go 侧 ProcessRequest 的 json tag）。
function request(overrides = {}) {
  return JSON.stringify({
    prompt: "你好",
    systemPrompt: "",
    llm: LLM,
    ...overrides,
  });
}

// 进程内宿主：注入 emit / exit / llmCall，postEvent 缺省走真实 fetch（用例 2/3 用真 HTTP）。
function hostWith({ llmCall, postEvent } = {}) {
  const events = [];
  const exits = [];
  const host = createRuntimeHost({
    emit: (event, payload = {}) => events.push({ event, ...payload }),
    exit: (code) => exits.push(code),
    llmCall: llmCall ?? (async () => ({ content: "我是 glm-5。", usage: { totalTokens: 12 } })),
    ...(postEvent ? { postEvent } : {}),
  });
  return { host, events, exits };
}

function kindsOf(events) {
  return events.map((event) => event.event);
}

// 起一个真 HTTP 回调面：记录每个请求的 method / url / authorization / body，按 status 回应。
async function startBridge(status = 200) {
  const calls = [];
  const server = createServer((req, res) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      calls.push({
        method: req.method,
        url: req.url,
        authorization: req.headers.authorization,
        contentType: req.headers["content-type"],
        body: JSON.parse(body),
      });
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(status === 200 ? { ok: true } : { error: "bridge refused" }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("stdout 契约形状：顶层 message 只在错误事件出现且必须是字符串", async () => {
  const { host, events, exits } = hostWith();
  await host.handleLine(request());

  assert.deepEqual(kindsOf(events), ["message_start", "message_delta", "message_end", "settled"]);
  for (const event of events) {
    const topLevel = Object.keys(event).sort();
    assert.ok(
      topLevel.every((key) => ["event", "message", "payload"].includes(key)),
      `顶层只允许 event / message / payload，实际 ${JSON.stringify(event)}`,
    );
    if ("message" in event) {
      assert.equal(typeof event.message, "string", `顶层 message 必须是字符串: ${JSON.stringify(event)}`);
    }
  }
  // 治理层字段一律在 payload 里：assistant 消息对象在 payload.message，不在顶层。
  const end = events.find((event) => event.event === "message_end");
  assert.equal(end.payload.message.role, "assistant");
  assert.equal(end.payload.message.content[0].text, "我是 glm-5。");
  assert.equal("message" in end, false, "message_end 顶层不得带 message（Go 侧按 string 解码）");
  // delta 走 payload，前端回灌面读的是同一个字段名。
  assert.equal(events.find((event) => event.event === "message_delta").payload.delta, "我是 glm-5。");
  assert.deepEqual(exits, [], "成功路径不得设置退出码");
});

test("带桥回调面：三条治理层事件按平铺 {type, ...} 投递并带 bearer，settled 不投递", async () => {
  const bridge = await startBridge(200);
  try {
    const { host, events } = hostWith();
    await host.handleLine(request({ bridgeURL: bridge.url, bridgeToken: TOKEN }));

    assert.equal(bridge.calls.length, 3, `投递次数应为 3，实际 ${JSON.stringify(bridge.calls)}`);
    assert.deepEqual(
      bridge.calls.map((call) => call.body.type),
      ["message_start", "message_delta", "message_end"],
    );
    for (const call of bridge.calls) {
      assert.equal(call.method, "POST");
      assert.equal(call.url, "/event");
      assert.equal(call.authorization, `Bearer ${TOKEN}`);
      assert.match(String(call.contentType), /application\/json/);
    }
    // 平铺信封：字段在顶层，不是 {type, data}。
    assert.equal(bridge.calls[1].body.delta, "我是 glm-5。");
    assert.equal(bridge.calls[2].body.message.role, "assistant");
    // message_end 必须带与 delta 流相同的 messageId：宿主据此定稿同一个气泡。
    assert.equal(bridge.calls[2].body.messageId, bridge.calls[1].body.messageId);
    assert.equal(bridge.calls[2].body.messageId, bridge.calls[0].body.messageId);
    // 协议层语义只写 stdout。
    assert.ok(kindsOf(events).includes("settled"));
    assert.ok(!bridge.calls.some((call) => call.body.type === "settled"), "settled 不得走桥回调");
  } finally {
    await bridge.close();
  }
});

test("桥回调面投递失败：发 bridge_error、不发 settled、退出码 1", async () => {
  const bridge = await startBridge(500);
  try {
    const { host, events, exits } = hostWith();
    await host.handleLine(request({ bridgeURL: bridge.url, bridgeToken: TOKEN }));

    const errors = events.filter((event) => event.event === "bridge_error");
    assert.equal(errors.length, 1, `events: ${JSON.stringify(events)}`);
    assert.equal(typeof errors[0].message, "string");
    assert.match(errors[0].message, /message_start failed with HTTP 500/);
    assert.equal(events.filter((event) => event.event === "settled").length, 0, "投递失败不得补 settled");
    assert.equal(events.filter((event) => event.event === "runtime_error").length, 0, "桥失败与模型失败语义不同");
    assert.deepEqual(exits, [1]);
    // 失败发生在第一条投递：后续事件不再产生，模型调用也没发生。
    assert.equal(bridge.calls.length, 1);
    assert.ok(!kindsOf(events).includes("message_delta"), "投递失败后不得继续产出事件");
  } finally {
    await bridge.close();
  }
});

test("桥回调面不可达（连接被拒）：同样发 bridge_error 且不发 settled", async () => {
  // 1 端口在本机几乎必然拒绝连接；用完即弃的监听再关掉，确保是「拒绝」而不是「挂死」。
  const bridge = await startBridge(200);
  const deadURL = bridge.url;
  await bridge.close();

  const { host, events, exits } = hostWith();
  await host.handleLine(request({ bridgeURL: deadURL, bridgeToken: TOKEN }));

  const errors = events.filter((event) => event.event === "bridge_error");
  assert.equal(errors.length, 1, `events: ${JSON.stringify(events)}`);
  assert.match(errors[0].message, /is unreachable/);
  assert.equal(events.filter((event) => event.event === "settled").length, 0);
  assert.deepEqual(exits, [1]);
});

test("bridgeURL / bridgeToken 只给一半：协议违约，runtime_error 响亮失败", async () => {
  for (const overrides of [{ bridgeURL: "http://127.0.0.1:1" }, { bridgeToken: TOKEN }]) {
    const { host, events, exits } = hostWith();
    await host.handleLine(request(overrides));

    const errors = events.filter((event) => event.event === "runtime_error");
    assert.equal(errors.length, 1, `events: ${JSON.stringify(events)}`);
    assert.match(errors[0].message, /bridgeURL and bridgeToken must both be non-empty strings/);
    assert.equal(events.filter((event) => event.event === "settled").length, 0);
    assert.deepEqual(exits, [1]);
  }
});

test("没有桥回调面（独立运行形态）：治理层事件只写 stdout，仍以 settled 收尾", async () => {
  const { host, events, exits } = hostWith();
  await host.handleLine(request());

  assert.deepEqual(kindsOf(events), ["message_start", "message_delta", "message_end", "settled"]);
  assert.deepEqual(exits, []);
});

test("模型调用失败：runtime_error（不是 bridge_error）、不发 settled", async () => {
  const bridge = await startBridge(200);
  try {
    const { host, events, exits } = hostWith({
      llmCall: async () => {
        throw new Error("upstream 502");
      },
    });
    await host.handleLine(request({ bridgeURL: bridge.url, bridgeToken: TOKEN }));

    const errors = events.filter((event) => event.event === "runtime_error");
    assert.equal(errors.length, 1, `events: ${JSON.stringify(events)}`);
    assert.match(errors[0].message, /upstream 502/);
    assert.equal(events.filter((event) => event.event === "bridge_error").length, 0);
    assert.equal(events.filter((event) => event.event === "settled").length, 0);
    assert.deepEqual(exits, [1]);
    // message_start 已投递，失败后不再有 delta / end。
    assert.deepEqual(bridge.calls.map((call) => call.body.type), ["message_start"]);
  } finally {
    await bridge.close();
  }
});
