// Dramagon 桥驱动执行环：模型步走 POST {bridgeURL}/model，工具步走 POST {bridgeURL}/tool。
//
// 这是生产唯一路径（桥在就走桥）。模型流量因此落在 run 上指定的受管渠道，计费、渠道路由、
// 工具治理与审批全部由 Go 侧桥处理器持有；本文件不读环境变量、不持有任何上游密钥——
// 桥请求只带本轮的 bridge bearer，密钥既不进请求体也不进错误消息。
//
// 无桥（bridgeURL / bridgeToken / model.id 任一缺失）时本文件不参与：runtime.mjs 走既有
// 直连 LLM 路径，那是独立运行形态（e2e / 本地直跑），不是降级。
//
// 终局语义（Go 侧 ReadOutput 与 coordinator 的判定依据）：
//   settled         正常收尾（模型给出最终回答，或工具要求终止本轮）
//   approval_wait   等审批 / 等用户输入：不是失败，**不发 settled**
//   bridge_error    桥回调失败（网络、非 2xx、响应形状违约）：**不发 settled**
//   runtime_error   步骤上限用尽等非桥失败：**不发 settled**，不静默截断
//
// stdout 契约（contract.go）：顶层只有 event / message / payload；message 只在错误事件里
// 且必须是字符串。approval_wait 的 reason / approvalId / toolName / callId 是 Go 侧
// ReadOutput 直接从顶层解的标量字段（全部字符串），其余治理层字段一律进 payload。

const DEFAULT_MAX_STEPS = 12;

// BridgeFailure 是「宿主回调面失败」的共同基类：/model、/tool 与 /event 的投递失败都归它，
// 由调用方转成 bridge_error。runtime.mjs 的 BridgeEventError 继承同一个基类，两处判据一致。
export class BridgeFailure extends Error {}

// BridgeCallError 标记一次桥调用本身失败（不可达、非 2xx、响应形状违约）。
export class BridgeCallError extends BridgeFailure {}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

// modelIdOf 取本轮模型标识。桥路径必须有它：Go 侧 /model 会按运行配置校验 modelId，
// 空标识既无法路由也无法计费。缺失时返回空串，runtime.mjs 据此回落到直连路径。
export function modelIdOf(request) {
  const id = request?.model?.id;
  return typeof id === "string" && id.trim() !== "" ? id.trim() : "";
}

// toolsOf 把请求里的工具清单投影成 /model 认的 {name, description, parameters}。
// 缺 description 时用工具名兜底（Go 侧 runtimeToolSchemas 同样兜底），缺 parameters 时给
// 空对象 schema——工具白名单与执行仍由 Go 侧按运行状态裁决，这里只负责声明形状。
function toolsOf(request) {
  const tools = Array.isArray(request?.tools) ? request.tools : [];
  const result = [];
  for (const tool of tools) {
    if (!tool || typeof tool !== "object" || Array.isArray(tool)) continue;
    const name = typeof tool.name === "string" ? tool.name.trim() : "";
    if (name === "") continue;
    const description = typeof tool.description === "string" && tool.description.trim() !== "" ? tool.description : name;
    const parameters = tool.parameters && typeof tool.parameters === "object" ? tool.parameters : { type: "object", properties: {} };
    result.push({ name, description, parameters });
  }
  return result;
}

// toolCallsOf 取出并校验模型步返回的工具调用。形状违约（缺 id / 缺名字 / 参数不是对象）
// 直接抛 BridgeCallError：把坏批次交回 Go 只会得到一句泛化校验错误，掩盖真实原因。
function toolCallsOf(result) {
  const calls = Array.isArray(result?.toolCalls) ? result.toolCalls : [];
  const parsed = [];
  for (const call of calls) {
    if (!call || typeof call !== "object" || Array.isArray(call)) {
      throw new BridgeCallError("Agent bridge model response contains a malformed tool call");
    }
    const id = typeof call.id === "string" ? call.id.trim() : "";
    const name = typeof call.name === "string" ? call.name.trim() : "";
    if (id === "" || name === "") {
      throw new BridgeCallError("Agent bridge model response tool call is missing an id or name");
    }
    let args = call.arguments;
    if (typeof args === "string") {
      try {
        args = JSON.parse(args);
      } catch {
        args = null;
      }
    }
    if (!args || typeof args !== "object" || Array.isArray(args)) {
      throw new BridgeCallError(`Agent bridge model response tool call ${id} has non-object arguments`);
    }
    const entry = { id, name, arguments: args };
    if (typeof call.item_id === "string" && call.item_id !== "") entry.item_id = call.item_id;
    if (typeof call.thoughtSignature === "string" && call.thoughtSignature !== "") entry.thoughtSignature = call.thoughtSignature;
    parsed.push(entry);
  }
  return parsed;
}

// assistantMessage 把模型步结果还原成运行时消息形状（canonicalFromRuntimeMessages 认的
// assistant content parts）。思考回传内容只经 thinkingSignature 往返，运行时不解读。
function assistantMessage(result, calls) {
  const content = [];
  if (typeof result.reasoningPassback === "string" && result.reasoningPassback !== "") {
    content.push({
      type: "thinking",
      thinking: typeof result.reasoning === "string" ? result.reasoning : "",
      thinkingSignature: result.reasoningPassback,
    });
  }
  if (typeof result.text === "string" && result.text !== "") {
    content.push({ type: "text", text: result.text });
  }
  for (const call of calls) {
    const part = { type: "toolCall", id: call.id, name: call.name, arguments: call.arguments };
    if (call.item_id) part.itemId = call.item_id;
    if (call.thoughtSignature) part.thoughtSignature = call.thoughtSignature;
    content.push(part);
  }
  return { role: "assistant", content };
}

// toolContent 把 /tool 回执转成回灌给模型的正文。空正文 / "null" 会让模型回空回复，
// 统一替换成结构化错误占位（与 Go 侧 cloudAgentPiToolResult 的兜底一致）。
function toolContent(result) {
  const raw = result.content ?? result;
  let text = typeof raw === "string" ? raw : JSON.stringify(raw ?? {});
  if (typeof text !== "string" || text.trim() === "" || text === "null") {
    text = JSON.stringify({ error: "工具没有返回结果" });
  }
  return text;
}

// steeringOf 取出本步送达的插话正文。插话必须真正到达模型：服务端在送达时已标记，
// 运行时不回灌就等于吞掉用户消息。
function steeringOf(result) {
  const list = Array.isArray(result?.steeringMessages) ? result.steeringMessages : [];
  return list.filter((text) => typeof text === "string" && text.trim() !== "");
}

// bridgeCall 发一次桥调用。失败一律抛 BridgeCallError（网络错误与非 2xx 都算）：
// 桥断掉时本轮必须响亮失败，绝不能当成「模型没说话」继续走完并补一个 settled。
async function bridgeCall(bridge, path, body) {
  let response;
  try {
    response = await fetch(`${bridge.url}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bridge.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    throw new BridgeCallError(`Agent bridge ${path} is unreachable: ${messageOf(error)}`);
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    const detail = typeof data?.error === "string" ? data.error.trim() : "";
    throw new BridgeCallError(`Agent bridge ${path} failed with HTTP ${response.status}${detail === "" ? "" : `: ${detail}`}`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new BridgeCallError(`Agent bridge ${path} returned a non-object response`);
  }
  return data;
}

// pauseFields 只保留 Go 侧 ReadOutput 从顶层解的标量字段（全部字符串）。
function pauseFields(fields) {
  const out = {};
  for (const key of ["reason", "approvalId", "toolName", "callId"]) {
    if (typeof fields[key] === "string" && fields[key] !== "") out[key] = fields[key];
  }
  return out;
}

// runBridgeLoop 跑完一整轮桥驱动执行环。
//
// writeEvent 写 stdout 契约事件；postEvent 投治理层事件到桥回调面（两者双写，见 publish）；
// bridge 是 {url, token}；exit 设置退出码；maxSteps 是本轮模型步上限（默认 12）。
export async function runBridgeLoop(request, { writeEvent, postEvent, bridge, exit, maxSteps = DEFAULT_MAX_STEPS }) {
  const modelId = modelIdOf(request);
  const prompt = typeof request?.prompt === "string" ? request.prompt : "";
  const systemPrompt = typeof request?.systemPrompt === "string" ? request.systemPrompt : "";
  const tools = toolsOf(request);
  const limit = Number.isInteger(maxSteps) && maxSteps > 0 ? maxSteps : DEFAULT_MAX_STEPS;
  // 首轮 messages 由提示词构成 user 消息；后续步由本文件追加 assistant / toolResult 消息。
  const messages = [{ role: "user", content: prompt }];

  // 治理层事件双写：stdout 是协议层诊断面（契约形状 {event, payload}），桥回调面是前端
  // 回灌面（平铺 {type, ...}）。
  async function publish(kind, fields) {
    writeEvent(kind, { payload: fields });
    await postEvent(bridge, kind, fields);
  }

  function fail(kind, message) {
    writeEvent(kind, { message });
    exit(1);
  }

  // 暂停不是失败：发 approval_wait（stdout + 桥）并终止，不发 settled。
  // 桥投递失败仍按桥失败收场——回灌面断了必须响亮。
  async function pause(fields) {
    const scalars = pauseFields(fields);
    writeEvent("approval_wait", scalars);
    await postEvent(bridge, "approval_wait", scalars);
  }

  let settled = false;
  try {
    for (let step = 1; step <= limit; step += 1) {
      const messageId = `msg-${request?.runId || request?.sessionId || "1"}-${step}`;
      await publish("message_start", { role: "assistant", messageId });
      const result = await bridgeCall(bridge, "/model", {
        modelId,
        purpose: "conversation",
        systemPrompt,
        messages,
        tools,
        thinkingLevel: "off",
        contextUsage: null,
      });
      if (result.pause === true) {
        await pause({ reason: typeof result.reason === "string" ? result.reason : "awaiting_approval" });
        return;
      }
      const text = typeof result.text === "string" ? result.text : "";
      if (text !== "") {
        await publish("message_delta", { delta: text, messageId });
        // messageId 必须与 delta 流一致：宿主据此把整段回复落成 assistant_message，
        // 前端按同一个 id 定稿流式气泡。
        await publish("message_end", {
          messageId,
          message: { role: "assistant", content: [{ type: "text", text }] },
          contextUsage: null,
          usage: result.usage ?? null,
        });
      }
      const calls = toolCallsOf(result);
      messages.push(assistantMessage(result, calls));
      if (calls.length === 0) {
        settled = true;
        break;
      }
      let terminated = false;
      for (const call of calls) {
        await publish("tool_call", { callId: call.id, toolName: call.name });
        const toolResult = await bridgeCall(bridge, "/tool", { callId: call.id, name: call.name, arguments: call.arguments });
        if (toolResult.pause === true) {
          await pause({
            reason: typeof toolResult.reason === "string" ? toolResult.reason : "awaiting_approval",
            approvalId: toolResult.approvalId,
            toolName: call.name,
            callId: call.id,
          });
          return;
        }
        const content = toolContent(toolResult);
        await publish("tool_result", { callId: call.id, toolName: call.name, isError: Boolean(toolResult.isError) });
        messages.push({ role: "toolResult", toolCallId: call.id, content });
        if (toolResult.terminate === true) terminated = true;
      }
      if (terminated) {
        // 工具要求终止本轮（如向用户提问）：运行状态由服务端持久化，本轮正常收尾。
        settled = true;
        break;
      }
      // 插话只能在工具结果之后追加：调用未配对时插入 user 消息会让服务端历史校验失败。
      for (const steering of steeringOf(result)) {
        messages.push({ role: "user", content: steering });
      }
    }
    if (!settled) {
      fail("runtime_error", `Agent bridge loop exhausted its ${limit}-step budget before the model produced a final answer`);
      return;
    }
    writeEvent("settled", { payload: { contextUsage: null, sessionFile: "", entries: 0 } });
  } catch (error) {
    fail(error instanceof BridgeFailure ? "bridge_error" : "runtime_error", messageOf(error));
  }
}
