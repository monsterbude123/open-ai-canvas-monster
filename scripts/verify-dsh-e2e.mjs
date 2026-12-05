#!/usr/bin/env node
// H1「DSH 端到端最小链路」判据的可执行化（票 01-18）。
//
// 真跑一次 `dsh --profile yingce --json <task>`，并同时断言三条：
//   ① 收到 DSH assistant 消息事件（原始 text 事件 + adapter 回灌的契约事件）
//   ② 计费切面产生订单（模型流量经 /api/ai/system/<channelId> 代理后落一条订单记录）
//   ③ 工具调用有执行回执，且工具走的是影策 MCP server（mcp__<serverName>__* 调用有 completed 回执）
// 同时逐类打印 TRANSLATORS 各事件类的**实测字段名**，供与翻译表对账。
//
// 走 adapter 分支的前提：喂给 runtime.mjs 的请求不带 bridgeURL / bridgeToken / llm。
// 桥齐备时 runtime 走 bridge-loop（生产路径），DSH adapter 根本不会被拉起；本脚本
// 刻意不带桥，就是为了让 DSH 这条独立运行形态真的跑起来。
//
// 环境门：前置不齐（Node < 24、dsh 不可执行或版本 < 0.2.2-rc.5、后端或受管渠道不可达、
// 没有系统渠道 API Key）时打印 SKIP 并以 0 退出——没有环境的机器上它不是失败，
// 但也绝不允许降级成「静态核对源码」冒充验证。
//
// 环境变量：
//   DSH_E2E_BASE_URL        后端地址（默认 http://127.0.0.1:8080）
//   DSH_E2E_USERNAME        登录账号（默认 verifyadmin）
//   DSH_E2E_PASSWORD        登录口令（默认 Verify#2026）
//   DSH_E2E_CHANNEL_ID      受管渠道（默认 CHANNEL_000001）
//   DSH_E2E_MODEL           渠道模型标识（默认 glm-5）
//   DSH_E2E_API_KEY         系统渠道 API Key 明文（yck-…）；或用 DSH_E2E_API_KEY_FILE 指文件
//   DSH_E2E_DSH_BIN         dsh 可执行文件（默认 dsh）
//   DSH_E2E_DSH_HOME        DSH home（默认 $HOME/.dsh）
//   DSH_E2E_PROFILE         profile 名（默认 yingce）
//   DSH_E2E_RUNS            连跑次数（默认 3；模型行为判据要求 pass=3/3）
//   DSH_E2E_TIMEOUT_MS      单次 dsh 运行上限（默认 240000）
//   DSH_E2E_MCP_BRIDGE_CMD  MCP server 的 Go 桥进程（缺省时 MCP 不可用，判据 ③ 会失败）
//   DSH_E2E_MCP_BRIDGE_ARGS Go 桥参数（JSON 数组或空白分隔）
//   DSH_E2E_SAMPLE_OUT      原始 NDJSON 落盘路径（默认 .local/cache/dsh-e2e/dsh-sample.ndjson）
//
// 输出：末行 DSH_E2E_OK / DSH_E2E_FAIL / SKIP。DSH_E2E_FAIL 以非零退出。

import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { MIN_DSH_VERSION, TRANSLATORS, probeDshVersion } from "../backend/internal/agent/dramagon/adapters/dsh.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RUNTIME_PATH = join(REPO_ROOT, "backend/internal/agent/dramagon/runtime.mjs");
const MCP_SERVER_PATH = join(REPO_ROOT, "backend/internal/agent/dramagon/mcp-server.mjs");
const PROFILE_SRC = join(REPO_ROOT, "deploy/dsh/profile-yingce");

const BASE = (process.env.DSH_E2E_BASE_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
const USERNAME = process.env.DSH_E2E_USERNAME || "verifyadmin";
const PASSWORD = process.env.DSH_E2E_PASSWORD || "Verify#2026";
const CHANNEL_ID = process.env.DSH_E2E_CHANNEL_ID || "CHANNEL_000001";
const MODEL_KEY = process.env.DSH_E2E_MODEL || "glm-5";
const DSH_BIN = process.env.DSH_E2E_DSH_BIN || "dsh";
const DSH_HOME = process.env.DSH_E2E_DSH_HOME || join(process.env.HOME || "", ".dsh");
const PROFILE = process.env.DSH_E2E_PROFILE || "yingce";
const RUNS = Number.parseInt(process.env.DSH_E2E_RUNS || "3", 10);
const TIMEOUT_MS = Number.parseInt(process.env.DSH_E2E_TIMEOUT_MS || "240000", 10);
const SAMPLE_OUT = resolve(REPO_ROOT, process.env.DSH_E2E_SAMPLE_OUT || ".local/cache/dsh-e2e/dsh-sample.ndjson");
const MCP_SERVER_NAME = "yingce";
// 让模型优先用影策 MCP 工具；MCP 不可用时退回 DSH 自带 read 工具——后者仍能采到
// tool_call / tool_result 的真实字段名，但**不算**判据 ③ 的回执。
const PROMPT =
  "如果可用，请调用影策 MCP 工具（工具名以 mcp__yingce__ 开头）读取当前画布状态；" +
  "如果不可用，请改用 read 工具读取 web/package.json 的前 5 行。" +
  "最后只用一句话说明你看到了什么。";

let cookie = "";

function skip(reason) {
  console.log(`SKIP ${reason}`);
  process.exit(0);
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

function killTree(child) {
  if (!child.pid) return;
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      child.kill("SIGKILL");
    }
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

// api 调一次后端业务接口：解 {code,data,msg} 信封，code !== 0 一律抛错。
async function api(path, { method = "GET", body, timeoutMs = 30_000 } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie !== "") headers.Cookie = cookie;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const setCookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  if (setCookies.length > 0) cookie = setCookies.map((item) => item.split(";")[0]).join("; ");
  const text = await response.text();
  let payload = null;
  try {
    payload = text === "" ? null : JSON.parse(text);
  } catch {
    payload = null;
  }
  if (!response.ok) throw new Error(`${method} ${path} failed with HTTP ${response.status}: ${text.slice(0, 300)}`);
  if (payload && payload.code !== undefined && payload.code !== 0) {
    throw new Error(`${method} ${path} failed with code ${payload.code}: ${payload.msg ?? ""}`);
  }
  return payload?.data ?? payload;
}

function readAPIKey() {
  const direct = (process.env.DSH_E2E_API_KEY || "").trim();
  if (direct !== "") return direct;
  const file = (process.env.DSH_E2E_API_KEY_FILE || "").trim();
  if (file !== "") return readFileSync(resolve(file), "utf8").trim();
  return "";
}

// runChild 拉起一个子进程并收集 stdout 行；timeoutMs 到点强杀进程树并 reject（判挂死）。
function runChild(command, args, { env, stdin, cwd = REPO_ROOT, timeoutMs = TIMEOUT_MS }) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: [stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });
    let stdout = "";
    let stderr = "";
    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      killTree(child);
      reject(new Error(`${command} ${args.join(" ")} ${timeoutMs}ms 内没有结束（挂死），已强杀进程树`));
    }, timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolvePromise({ code, stdout, stderr });
    });
    if (stdin !== undefined) {
      child.stdin.write(stdin);
      child.stdin.end();
    }
  });
}

function parseJSONLines(text) {
  const events = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    try {
      events.push(JSON.parse(line));
    } catch {
      // 非 JSON 行（诊断、banner）不进事件流。
    }
  }
  return events;
}

// probeMcp 直接对影策 MCP server 做一次 initialize + tools/list：
// 「工具经影策 MCP server」这句话要能被机器判定，而不是靠 DSH 的一句模型回复。
async function probeMcp(env) {
  const requests =
    `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })}\n` +
    `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`;
  let result;
  try {
    result = await runChild(process.execPath, [MCP_SERVER_PATH], { env, stdin: requests, timeoutMs: 30_000 });
  } catch (error) {
    return { ok: false, reason: `MCP server 探测失败: ${messageOf(error)}` };
  }
  const responses = parseJSONLines(result.stdout);
  const listed = responses.find((message) => message.id === 2);
  if (result.code !== 0 || !listed || listed.error || !Array.isArray(listed.result?.tools)) {
    const detail = (result.stderr || "").trim().split("\n").filter((line) => line.trim() !== "").slice(-1)[0];
    return {
      ok: false,
      reason: `MCP server 没有给出工具清单（code=${result.code}${detail ? `，stderr: ${detail}` : ""}）`,
    };
  }
  const tools = listed.result.tools;
  const callable = tools.filter((tool) => tool.requiresApproval === false);
  if (callable.length === 0) {
    return { ok: false, reason: `MCP 工具清单里没有可自动放行的工具（共 ${tools.length} 个）` };
  }
  return { ok: true, toolCount: tools.length, callableCount: callable.length, tools };
}

// fetchOrders 读计费订单（status=all 覆盖 reserved/running/settled/uncertain/refunded），
// 偶发网络失败重试三次；三次都失败才抛给调用方按本轮失败计。
async function fetchOrders() {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return (await api("/api/admin/billing-orders?status=all&limit=50")).orders ?? [];
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((resolvePromise) => setTimeout(resolvePromise, 1000 * attempt));
    }
  }
  throw lastError;
}

// printMeasuredFields 逐类打印实测字段名：observed 的类给字段并集，未观察到的类明确标出。
function printMeasuredFields(rawEvents, label) {
  const seen = new Map();
  for (const event of rawEvents) {
    if (!seen.has(event.type)) seen.set(event.type, new Set());
    for (const key of Object.keys(event)) seen.get(event.type).add(key);
  }
  console.log(`[${label}] TRANSLATORS 逐类实测字段名（observed=命中条数）:`);
  for (const type of Object.keys(TRANSLATORS)) {
    const fields = seen.get(type);
    if (fields === undefined) {
      console.log(`  ${type}: 未观察到`);
      continue;
    }
    console.log(`  ${type}: observed=${rawEvents.filter((event) => event.type === type).length} fields=${[...fields].sort().join(",")}`);
  }
  const unknown = [...seen.keys()].filter((type) => !Object.hasOwn(TRANSLATORS, type));
  if (unknown.length > 0) console.log(`  翻译表未覆盖的实测类型: ${unknown.join(",")}`);
}

async function main() {
  // ── 前置判定：任一不满足即 SKIP ────────────────────────────────────────────
  const nodeMajor = Number.parseInt(process.versions.node.split(".")[0], 10);
  if (!(nodeMajor >= 24)) skip(`Node ${process.versions.node} < 24；DSH launcher 需要 Node ≥24`);

  const probed = probeDshVersion(DSH_BIN);
  if (!probed.ok) {
    skip(`dsh 前置不满足（要求 ≥${MIN_DSH_VERSION}）: ${probed.reason}`);
  }
  console.log(`dsh version: ${probed.version}（要求 ≥${MIN_DSH_VERSION}）`);

  const apiKey = readAPIKey();
  if (apiKey === "") {
    skip("没有系统渠道 API Key：请设 DSH_E2E_API_KEY 或 DSH_E2E_API_KEY_FILE（01-06 交付的 API Key 通道）");
  }

  try {
    await api("/api/auth/login", { method: "POST", body: { username: USERNAME, password: PASSWORD } });
  } catch (error) {
    skip(`后端不可达或登录失败: ${messageOf(error)}`);
  }
  console.log(`login ok: ${USERNAME}`);

  let channel = null;
  try {
    const data = await api("/api/admin/channels");
    channel = (data.channels ?? []).find((item) => item.id === CHANNEL_ID) ?? null;
  } catch (error) {
    skip(`受管渠道不可查询: ${messageOf(error)}`);
  }
  if (!channel || channel.enabled !== true) skip(`受管渠道 ${CHANNEL_ID} 不存在或未启用`);
  if (!(channel.models ?? []).includes(MODEL_KEY)) skip(`受管渠道 ${CHANNEL_ID} 没有模型 ${MODEL_KEY}`);
  console.log(`channel: ${CHANNEL_ID} model: ${MODEL_KEY}`);

  // profile 装配：把仓库里的 profile 原样同步进 $DSH_HOME，让被验的就是入库的那份补丁。
  const profileDir = join(DSH_HOME, "profiles", PROFILE);
  try {
    mkdirSync(profileDir, { recursive: true });
    copyFileSync(join(PROFILE_SRC, "package.json"), join(profileDir, "package.json"));
    copyFileSync(join(PROFILE_SRC, "cordis.patch.yml"), join(profileDir, "cordis.patch.yml"));
  } catch (error) {
    skip(`DSH home 不可写（${profileDir}）: ${messageOf(error)}`);
  }

  const env = {
    ...process.env,
    DSH_HOME,
    YINGCE_BACKEND_ORIGIN: BASE,
    YINGCE_SYSTEM_CHANNEL_ID: CHANNEL_ID,
    YINGCE_SYSTEM_MODEL_ID: MODEL_KEY,
    YINGCE_API_KEY: apiKey,
    YINGCE_MCP_SERVER_PATH: MCP_SERVER_PATH,
  };
  if (isAbsolute(DSH_BIN)) env.PATH = `${dirname(DSH_BIN)}${process.platform === "win32" ? ";" : ":"}${env.PATH ?? ""}`;
  if ((process.env.DSH_E2E_MCP_BRIDGE_CMD || "").trim() !== "") {
    env.YINGCE_MCP_BRIDGE_CMD = process.env.DSH_E2E_MCP_BRIDGE_CMD.trim();
    env.YINGCE_MCP_BRIDGE_ARGS = process.env.DSH_E2E_MCP_BRIDGE_ARGS || "";
  }

  // profile 本身是本票交付物：合成失败属于 FAIL，不是环境不齐。
  const dumped = await runChild(DSH_BIN, ["--profile", PROFILE, "--dump-config"], { env, timeoutMs: 120_000 });
  if (dumped.code !== 0) {
    console.log(`DSH_E2E_FAIL profile ${PROFILE} 合成失败（code=${dumped.code}）: ${(dumped.stderr || "").trim().slice(0, 400)}`);
    process.exitCode = 1;
    return;
  }
  console.log(`profile composed: ${PROFILE}（${profileDir}）`);

  const failures = [];
  let passed = 0;
  let lastRaw = [];

  for (let index = 1; index <= RUNS; index += 1) {
    const label = `run ${index}/${RUNS}`;
    const startedAt = Date.now();
    const runFailures = [];

    // (a) 原始 dsh 运行：采 NDJSON，逐类核对字段名。挂死按本轮失败计，不中止整轮判定。
    let rawEvents = [];
    try {
      const raw = await runChild(DSH_BIN, ["--profile", PROFILE, "--json", PROMPT], { env });
      rawEvents = parseJSONLines(raw.stdout);
      lastRaw = rawEvents;
      const textEvents = rawEvents.filter((event) => event.type === "text" && typeof event.text === "string" && event.text.trim() !== "");
      console.log(`[${label}] dsh exit=${raw.code} events=${rawEvents.length} textEvents=${textEvents.length}`);
      if (raw.code !== 0) runFailures.push(`dsh 退出码 ${raw.code}`);
      if (textEvents.length === 0) runFailures.push("原始 NDJSON 里没有 DSH assistant text 事件");
    } catch (error) {
      runFailures.push(`dsh 原始运行失败: ${messageOf(error)}`);
      console.log(`[${label}] dsh 原始运行失败: ${messageOf(error)}`);
    }

    // (b) adapter 路径：runtime.mjs 不带桥、不带 llm → 走 dsh adapter，回灌契约事件。
    const request = { adapter: "dsh", runtime: "dramagon", prompt: PROMPT };
    try {
      const runtime = await runChild(process.execPath, [RUNTIME_PATH], {
        env,
        stdin: `${JSON.stringify(request)}\n`,
      });
      const contractEvents = parseJSONLines(runtime.stdout);
      const contractKinds = contractEvents.map((event) => event.event);
      const contractErrors = contractEvents.filter((event) => event.event === "runtime_error" || event.event === "bridge_error");
      console.log(`[${label}] runtime exit=${runtime.code} contract=${JSON.stringify(contractKinds)}`);
      if (!contractKinds.includes("message_delta")) runFailures.push("adapter 回灌的契约事件里没有 message_delta（assistant 消息）");
      if (contractErrors.length > 0) {
        runFailures.push(`adapter 回灌了错误事件: ${contractErrors.map((event) => event.message ?? event.event).join(" | ")}`);
      }
    } catch (error) {
      runFailures.push(`adapter 路径运行失败: ${messageOf(error)}`);
      console.log(`[${label}] adapter 路径运行失败: ${messageOf(error)}`);
    }

    // (c) 计费切面：本次运行窗口内该渠道该模型的订单记录。查询失败按本轮失败计，
    // 不中止整轮判定（后端偶发 fetch failed 不该让前两轮的证据一起丢掉）。
    let mine = [];
    try {
      const orders = await fetchOrders();
      mine = orders.filter(
        (order) =>
          order.channelId === CHANNEL_ID &&
          order.model === MODEL_KEY &&
          new Date(order.createdAt).getTime() >= startedAt - 2000,
      );
    } catch (error) {
      runFailures.push(`计费订单查询失败: ${messageOf(error)}`);
      console.log(`[${label}] 计费订单查询失败: ${messageOf(error)}`);
    }
    const charged = mine.filter((order) => order.status !== "refunded");
    console.log(
      `[${label}] billing orders=${mine.length} statuses=${JSON.stringify(mine.map((order) => order.status))}` +
        `${mine.length > 0 ? ` newestError=${JSON.stringify(mine[0].error ?? null)}` : ""}`,
    );
    if (charged.length === 0) runFailures.push("计费切面没有产生该次运行的订单记录");
    // 订单存在但全部落「费用待核对」时如实提示：判据只要求订单产生，结算质量单独可见。
    if (charged.length > 0 && charged.every((order) => order.status === "uncertain")) {
      console.log(`[${label}] WARNING 本轮订单全部为 uncertain（费用状态待核对）：${JSON.stringify(charged[0].error ?? null)}`);
    }

    // (d) 工具回执：必须经影策 MCP server，且有 completed 回执。
    const mcp = await probeMcp(env);
    const mcpCalls = rawEvents.filter(
      (event) => event.type === "tool_call" && typeof event.tool === "string" && event.tool.startsWith(`mcp__${MCP_SERVER_NAME}__`),
    );
    const mcpReceipts = mcpCalls.filter((call) =>
      rawEvents.some(
        (event) => event.type === "tool_result" && event.callId === call.callId && event.status === "completed",
      ),
    );
    const anyToolResult = rawEvents.filter((event) => event.type === "tool_result");
    console.log(
      `[${label}] mcp probe ok=${mcp.ok} ${mcp.ok ? `tools=${mcp.toolCount} callable=${mcp.callableCount}` : `reason=${mcp.reason}`} ` +
        `mcpCalls=${mcpCalls.length} mcpReceipts=${mcpReceipts.length} anyToolResults=${anyToolResult.length}`,
    );
    if (!mcp.ok) runFailures.push(`影策 MCP server 不可用: ${mcp.reason}`);
    if (mcpReceipts.length === 0) {
      runFailures.push(
        `没有经影策 MCP server 的工具执行回执（mcp__${MCP_SERVER_NAME}__* 调用 ${mcpCalls.length} 次，` +
          `completed 回执 ${mcpReceipts.length} 条）`,
      );
    }

    printMeasuredFields(rawEvents, label);

    if (runFailures.length === 0) {
      passed += 1;
      console.log(`[${label}] PASS`);
    } else {
      console.log(`[${label}] FAIL ${runFailures.join("；")}`);
      failures.push(`${label}: ${runFailures.join("；")}`);
    }
  }

  // 原始 NDJSON 落盘，供 dsh.test.mjs 的真实采样用例逐类断言。
  try {
    mkdirSync(dirname(SAMPLE_OUT), { recursive: true });
    writeFileSync(SAMPLE_OUT, `${lastRaw.map((event) => JSON.stringify(event)).join("\n")}\n`);
    console.log(`raw NDJSON sample: ${SAMPLE_OUT}`);
  } catch (error) {
    console.log(`raw NDJSON sample 落盘失败: ${messageOf(error)}`);
  }

  console.log(`pass=${passed}/${RUNS}`);
  if (failures.length > 0) {
    console.log(`DSH_E2E_FAIL ${failures.join("；")}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `DSH_E2E_OK profile=${PROFILE} dsh=${probed.version} channel=${CHANNEL_ID} model=${MODEL_KEY} runs=${RUNS} pass=${passed}/${RUNS}`,
  );
}

main().catch((error) => {
  console.log(`DSH_E2E_FAIL ${messageOf(error)}`);
  process.exitCode = 1;
});
