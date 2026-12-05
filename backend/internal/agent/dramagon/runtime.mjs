// Dramagon runtime：stdio + JSONL 协议层 + 最小真实执行环。
//
// 请求带 llm 配置（Go 侧从 YINGCE_LLM_* 环境变量注入）时，入口直连 OpenAI 兼容
// 端点（llm.mjs）执行一轮并回完整事件流；没带 llm 时走 adapter 注册表（默认 dsh，
// 拉起 CLI 并翻译 NDJSON 事件）。桥回调（/model /tool /event）作为 fallback 不实现，
// 留后续票。旧 pi 执行进程（agent-runtime.mjs）已退役，本文件是唯一内嵌 runtime 入口。
//
// 请求里两个名字分属两个命名空间，不要混用：
//   runtime  Go 侧注册表的 key，决定拉起哪个入口文件（dramagon → 本文件）。
//            宿主不解释它。
//   adapter  本文件内部 adapter 注册表的 key，默认 dsh。
//
// stdout 事件形状（contract.go 的 EventKind）：
//   message_start / message_delta / message_end   openai 执行路径的对话事件
//   settled        成功完成（Go 侧 ReadOutput 返回 nil）
//   runtime_error  失败，带 message（Go 侧 ReadOutput 返回 error）
//   approval_wait  等待审批，不是失败（Go 侧 ReadOutput 识别但不当作错误）
//   bridge_error   只在 adapter 投影面里保留，宿主自身不主动发
// Go 侧消费方：backend/internal/agent/runtime/runtime.go 的 ReadOutput。

import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

import { createRegistry, registerAdapter, resolveAdapter } from "./adapters/registry.mjs";
import { dshAdapter } from "./adapters/dsh.mjs";
import { callChatCompletions } from "./llm.mjs";

const DEFAULT_ADAPTER = "dsh";

// llmOf 从请求里解析直连 OpenAI 兼容端点的配置（Go 侧从 YINGCE_LLM_* 环境变量
// 注入，全非空才带这个字段）。返回 null 表示请求没带 llm——runtime 侧 llm 缺失时
// dsh / 骨架按既有语义走；带了但形状残缺是协议违约，直接抛错响亮失败，
// 绝不静默降级（错误消息只描述字段形状，不含 apiKey）。
function llmOf(request) {
  const llm = request.llm;
  if (llm === undefined || llm === null) return null;
  const malformed = "Agent runtime request field llm must be an object with non-empty baseUrl, apiKey and model";
  if (typeof llm !== "object" || Array.isArray(llm)) {
    throw new Error(malformed);
  }
  const { baseUrl, apiKey, model } = llm;
  if (
    typeof baseUrl !== "string" || baseUrl.trim() === "" ||
    typeof apiKey !== "string" || apiKey.trim() === "" ||
    typeof model !== "string" || model.trim() === ""
  ) {
    throw new Error(malformed);
  }
  return { baseUrl, apiKey, model };
}

// stdout 事件写出（宿主默认面；测试经 createRuntimeHost 注入收集器，不污染真实 stdout）。
function emit(event, payload = {}) {
  process.stdout.write(`${JSON.stringify({ event, ...payload })}\n`);
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

// adapter 注册表：形状照 contract.go 的 Adapter（name / contractVersion / project）。
// run 是 adapter 的执行钩子，不属于契约面；缺省 run 表示「只声明、尚未实现」。
// 校验（声明的 capability 必须有实现）集中在 adapters/registry.mjs。
const registry = createRegistry();

// dsh adapter 由 adapters/dsh.mjs 提供：拉起 dsh 并把 NDJSON 翻译成契约事件。
registerAdapter(registry, dshAdapter);

// openai 真实执行路径：请求带 llm 配置时，dramagon 入口直连 OpenAI 兼容端点跑
// 一轮最小执行环（不含工具调用与多步编排，属后续票）。事件顺序照 contract.go 的
// EventKind：message_start → message_delta（非流式，整段 content 一次发出）→
// message_end → settled。失败只发 runtime_error、不发 settled（Go 侧 ReadOutput
// 据此判失败）；错误消息不得含 apiKey——llm.mjs 已保证，这里不做二次包装。
async function runLLMTurn(request, llm, { writeEvent, llmCall, exit }) {
  const messageId = `msg-${request.runId || request.sessionId || "1"}`;
  writeEvent("message_start", { role: "assistant", messageId });
  try {
    const { content, usage } = await llmCall({
      baseUrl: llm.baseUrl,
      apiKey: llm.apiKey,
      model: llm.model,
      prompt: typeof request.prompt === "string" ? request.prompt : "",
      systemPrompt: typeof request.systemPrompt === "string" ? request.systemPrompt : "",
    });
    writeEvent("message_delta", { delta: content, messageId });
    writeEvent("message_end", {
      message: { role: "assistant", content: [{ type: "text", text: content }] },
      contextUsage: null,
      usage: usage ?? null,
    });
    writeEvent("settled", { contextUsage: null, sessionFile: "", entries: 0 });
  } catch (error) {
    writeEvent("runtime_error", { message: messageOf(error) });
    exit(1);
  }
}

// createRuntimeHost 组装骨架的行协议分发面（照 mcp-server.mjs 的 createMcpServer 模式）：
// registry / emit / exit 可注入，测试用自建注册表与收集器驱动同一段分发逻辑，
// 不起子进程、不写真实 stdout；缺省参数就是进程形态。
export function createRuntimeHost(options = {}) {
  const adapters = options.registry ?? registry;
  const writeEvent = options.emit ?? emit;
  const exit = options.exit ?? ((code) => {
    process.exitCode = code;
  });
  // llmCall 是 openai 执行路径的模型调用注入点：缺省直连真实端点，
  // 测试可替换成假实现驱动同一段事件序列逻辑。
  const llmCall = typeof options.llmCall === "function" ? options.llmCall : callChatCompletions;

  // 宿主级协议错误（畸形输入、未知 adapter、未实现 adapter、执行位不支持）直接发
  // runtime_error，不经过 adapter 投影——它们不是 runtime 原生事件。
  function fail(message) {
    writeEvent("runtime_error", { message });
    exit(1);
  }

  function emitProjected(projected) {
    const { event, ...payload } = projected;
    writeEvent(event, payload);
  }

  function handleLine(line) {
    let request;
    try {
      request = JSON.parse(line);
    } catch (error) {
      fail(`Agent runtime request is not valid JSON: ${messageOf(error)}`);
      return;
    }
    if (!request || typeof request !== "object" || Array.isArray(request)) {
      fail("Agent runtime request must be a JSON object");
      return;
    }
    // 真实执行位优先：带 llm 配置的请求由 dramagon 入口直连 OpenAI 兼容端点执行，
    // 不进 adapter 注册表（dsh 是 CLI 投影面；直连端点是本入口自己的执行能力，
    // 不是某个 adapter 的）。
    let llm;
    try {
      llm = llmOf(request);
    } catch (error) {
      fail(messageOf(error));
      return;
    }
    if (llm) {
      return runLLMTurn(request, llm, { writeEvent, llmCall, exit });
    }
    if (request.adapter !== undefined && typeof request.adapter !== "string") {
      fail("Agent runtime request field adapter must be a string");
      return;
    }
    const name = typeof request.adapter === "string" && request.adapter.trim() !== ""
      ? request.adapter.trim()
      : DEFAULT_ADAPTER;
    let adapter;
    try {
      adapter = resolveAdapter(adapters, name);
    } catch {
      fail(`unknown Agent runtime adapter: ${name}`);
      return;
    }
    // 执行位守门：registry 只允许 local | container，但本宿主只实现了 local。
    // 声明 container 的 adapter 在这里响亮失败，绝不静默降级成 local 直跑——
    // 静默降级会让「起容器入内执行」的声明变成宿主内直跑，隔离边界被无声撕掉。
    if (adapter.execution === "container") {
      fail(`Agent runtime adapter ${name}: execution "container" is declared but this runtime host only supports "local"`);
      return;
    }
    if (typeof adapter.run !== "function") {
      fail(`Agent runtime adapter ${name} is declared but not implemented`);
      return;
    }
    // run 的两种形态（见 adapters/registry.mjs）：返回 Promise 的 adapter 自己投影并通过
    // emit 写出契约事件；返回原生事件序列的由宿主逐条 project 后写出。
    const result = adapter.run(request, emitProjected);
    if (result && typeof result.then === "function") {
      return result;
    }
    for (const raw of result) {
      const projected = adapter.project(raw);
      if (projected) emitProjected(projected);
    }
    return undefined;
  }

  return { handleLine };
}

// createDramagonRuntime 是 dramagon 入口的具名装配面：与 createRuntimeHost 同参，
// 含 llmCall 注入点（openai 执行路径的测试替换位）。名字即入口语义——「dramagon
// 走真实执行」的可注入测试面在这里，宿主分发逻辑只有一份。
export function createDramagonRuntime(options = {}) {
  return createRuntimeHost(options);
}

async function main() {
  const { handleLine } = createRuntimeHost();
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.trim() === "") continue;
    await handleLine(line);
  }
}

// 直接执行才读 stdin；被测试 import 时保持无副作用（判定照 mcp-server.mjs）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    emit("runtime_error", { message: messageOf(error) });
    process.exitCode = 1;
  });
}
