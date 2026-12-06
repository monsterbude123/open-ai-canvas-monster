// DSH 执行体入口：adapter 优先的宿主。
//
// 与 runtime.mjs 的分发差别只有一处：请求点了名 adapter 时先跑它，而不是先走桥环。
// 桥优先是既定设计（桥在时直连会绕过计费切面与工具治理），所以既有入口的分发
// 优先级一个字都不改——第二执行体靠这个新入口实现，不是「同一 runtime 换 adapter」。
//
// 未点名 adapter 时行为与今天逐字不变：仍然桥环。
//
// 治理面不变：DSH 的模型流量走影策系统渠道代理、工具走 MCP 声明通道，两条都在
// Go 侧（计费切面与工具闸），与桥环等价——DSH 不直连上游。
//
// stdout 事件形状与 runtime.mjs 相同（{event, message?, payload?}）：Go 侧
// ReadOutput 按同一份契约读。

import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

import { createRuntimeHost } from "./runtime.mjs";

// createDshRuntime 是 DSH 入口的具名装配面：同一段分发逻辑，adapter 优先。
export function createDshRuntime(options = {}) {
  return createRuntimeHost({ ...options, preferAdapter: true });
}

async function main() {
  const { handleLine } = createDshRuntime();
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.trim() === "") continue;
    await handleLine(line);
  }
}

// 直接执行才读 stdin；被测试 import 时保持无副作用（判定照 runtime.mjs）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stdout.write(`${JSON.stringify({ event: "runtime_error", message })}\n`);
    process.exitCode = 1;
  });
}
