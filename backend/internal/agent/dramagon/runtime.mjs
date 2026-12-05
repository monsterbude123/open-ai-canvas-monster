// Dramagon runtime 骨架：stdio + JSONL 协议层。
//
// 本票（01-06 T2）只做到「能被 Go 拉起、能回 settled」：不实现任何真实 CLI 调用，
// 不连 bridge，不写会话文件。真实执行留给后续票。
//
// 请求里两个名字分属两个命名空间，不要混用：
//   runtime  Go 侧注册表的 key，决定拉起哪个入口文件（pi → agent-runtime.mjs，
//            dramagon → 本文件）。骨架不解释它。
//   adapter  本文件内部 adapter 注册表的 key，默认 pi。
//
// stdout 事件形状复刻 backend/agent-runtime/pi/agent-runtime.mjs：
//   settled        成功完成（Go 侧 ReadOutput 返回 nil）
//   runtime_error  失败，带 message（Go 侧 ReadOutput 返回 error）
//   approval_wait  等待审批，不是失败（Go 侧 ReadOutput 识别但不当作错误）
//   bridge_error   只在 adapter 投影面里保留，骨架自身不主动发
// Go 侧消费方：backend/internal/agent/runtime/runtime.go 的 ReadOutput。

import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

import { CONTRACT_VERSION, createRegistry, registerAdapter, resolveAdapter } from "./adapters/registry.mjs";
import { dshAdapter } from "./adapters/dsh.mjs";

const DEFAULT_ADAPTER = "pi";

// stdout 事件写出（宿主默认面；测试经 createRuntimeHost 注入收集器，不污染真实 stdout）。
function emit(event, payload = {}) {
  process.stdout.write(`${JSON.stringify({ event, ...payload })}\n`);
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

// adapter 注册表：形状照 contract.go 的 Adapter（name / contractVersion / project）。
// run 是骨架的执行钩子，不属于契约面；缺省 run 表示「只声明、尚未实现」。
// 校验（声明的 capability 必须有实现）集中在 adapters/registry.mjs。
const registry = createRegistry();

// 骨架的审批触发器：request.permissions.pause === "model" | "tool"。
// 两种形状照 pi：模型步暂停只带 reason（agent-runtime.mjs:173），
// 工具步暂停带 approvalId / toolName / callId（agent-runtime.mjs:241）。
function pauseMode(request) {
  const pause = request.permissions?.pause;
  return pause === "model" || pause === "tool" ? pause : "";
}

function firstToolName(request) {
  const tool = Array.isArray(request.tools) ? request.tools[0] : undefined;
  return tool && typeof tool === "object" && typeof tool.name === "string" ? tool.name : "tool";
}

// pi 形状 adapter：把 runtime 原生事件投影成契约事件（复刻 pi 的 stdout 形状）。
const piAdapter = {
  name: "pi",
  contractVersion: CONTRACT_VERSION,
  capabilities: ["events", "run"],
  project(raw) {
    if (!raw || typeof raw !== "object") return null;
    switch (raw.type) {
      case "settled":
        return {
          event: "settled",
          contextUsage: raw.contextUsage ?? null,
          sessionFile: raw.sessionFile ?? "",
          entries: raw.entries ?? 0,
        };
      case "runtime_error":
        return { event: "runtime_error", message: String(raw.message ?? "Agent runtime failed") };
      case "bridge_error":
        return { event: "bridge_error", message: String(raw.message ?? "Agent bridge failed") };
      case "approval_wait":
        if (raw.approvalId) {
          return {
            event: "approval_wait",
            approvalId: String(raw.approvalId),
            toolName: String(raw.toolName ?? ""),
            callId: String(raw.callId ?? ""),
          };
        }
        return { event: "approval_wait", reason: String(raw.reason ?? "awaiting_approval") };
      default:
        // 认不出的原生事件交给宿主兜底（contract 的 ok=false）。
        return null;
    }
  },
  run(request) {
    const permissions = request.permissions ?? {};
    const native = [];
    const pause = pauseMode(request);
    if (pause === "model") {
      native.push({ type: "approval_wait", reason: permissions.reason ?? "awaiting_approval" });
    } else if (pause === "tool") {
      native.push({
        type: "approval_wait",
        approvalId: permissions.approvalId ?? "approval-1",
        toolName: firstToolName(request),
        callId: permissions.callId ?? "call-1",
      });
    }
    // pi 在审批暂停后仍然收尾并发出 settled；骨架照此保持 Go 侧判定不变。
    native.push({ type: "settled", contextUsage: null, sessionFile: "", entries: 0 });
    return native;
  },
};

// dsh adapter 由 adapters/dsh.mjs 提供：拉起 dsh 并把 NDJSON 翻译成契约事件。
registerAdapter(registry, piAdapter);
registerAdapter(registry, dshAdapter);

// createRuntimeHost 组装骨架的行协议分发面（照 mcp-server.mjs 的 createMcpServer 模式）：
// registry / emit / exit 可注入，测试用自建注册表与收集器驱动同一段分发逻辑，
// 不起子进程、不写真实 stdout；缺省参数就是进程形态。
export function createRuntimeHost(options = {}) {
  const adapters = options.registry ?? registry;
  const writeEvent = options.emit ?? emit;
  const exit = options.exit ?? ((code) => {
    process.exitCode = code;
  });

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
