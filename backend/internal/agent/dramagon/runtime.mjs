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

// 与 backend/internal/agent/contract/contract.go 的 ContractVersion 对齐。
const CONTRACT_VERSION = 1;
const DEFAULT_ADAPTER = "pi";

function emit(event, payload = {}) {
  process.stdout.write(`${JSON.stringify({ event, ...payload })}\n`);
}

// 宿主级协议错误（畸形输入、未知 adapter、未实现 adapter）直接发 runtime_error，
// 不经过 adapter 投影——它们不是 runtime 原生事件。
function fail(message) {
  emit("runtime_error", { message });
  process.exitCode = 1;
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

// adapter 注册表：形状照 contract.go 的 Adapter（name / contractVersion / project）。
// run 是骨架的执行钩子，不属于契约面；缺省 run 表示「只声明、尚未实现」。
const adapters = new Map();

function registerAdapter(adapter) {
  if (!adapter || typeof adapter.name !== "string" || adapter.name === "") {
    throw new Error("adapter must declare a name");
  }
  if (adapter.contractVersion !== CONTRACT_VERSION) {
    throw new Error(`adapter ${adapter.name} must implement contract version ${CONTRACT_VERSION}`);
  }
  if (typeof adapter.project !== "function") {
    throw new Error(`adapter ${adapter.name} must implement project`);
  }
  adapters.set(adapter.name, adapter);
}

function resolveAdapter(name) {
  return adapters.get(name);
}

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

// dsh 占位 adapter：只声明契约面，不实现真实调用（没有 run）。
const dshAdapter = {
  name: "dsh",
  contractVersion: CONTRACT_VERSION,
  project() {
    return null;
  },
};

registerAdapter(piAdapter);
registerAdapter(dshAdapter);

function emitProjected(projected) {
  const { event, ...payload } = projected;
  emit(event, payload);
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
  const adapter = resolveAdapter(name);
  if (!adapter) {
    fail(`unknown Agent runtime adapter: ${name}`);
    return;
  }
  if (typeof adapter.run !== "function") {
    fail(`Agent runtime adapter ${name} is declared but not implemented`);
    return;
  }
  for (const raw of adapter.run(request)) {
    const projected = adapter.project(raw);
    if (projected) emitProjected(projected);
  }
}

async function main() {
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.trim() === "") continue;
    handleLine(line);
  }
}

main().catch((error) => {
  fail(messageOf(error));
});
