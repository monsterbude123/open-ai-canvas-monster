// DSH adapter：拉起 `dsh --profile <profile> --json <task>`，把 NDJSON 运行事件
// 翻译成 contract 事件（{event, message?, payload?}）。
//
// 事件形态来源（实测过程见票 01-07 报告）：
//   本机 dsh 0.1.5-rc.1 的 headless 应用不认 `--json`（`error: unknown option '--json'`），
//   且 launcher 靠 `import.meta.main` 自执行，Node 22 下整条命令空转（stdout/stderr 各 0 字节、
//   退出码 0）。因此事件名与字段取自 npm 上与 launcher 最新版对齐的
//   @deepseek-ai/dsh-headless@0.2.2-rc.5：
//     lib/json-stream-*.js  projectJsonRun 写出的 NDJSON（每行一个 JSON 对象）
//     lib/index.js          fail() 写 {type:"error"}；final 只在成功路径末尾写出
//     lib/startup.js        --json 下把用法错误也写成 {type:"error"}
//   即「未实测运行，映射基于 0.2.2-rc.5 源码」。升级 dsh 后先核对这三处，再改下面的表。
//
// 翻译层隔离：DSH 特有字段一律留在 payload 里，contract 顶层只有 event / message / payload。

import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

import { CONTRACT_VERSION } from "./registry.mjs";

const DEFAULT_PROFILE = "yingce";

// 声明式翻译表：DSH 原生事件名（NDJSON 的 type 字段）→ contract EventKind。
//   kind         固定映射的契约事件种类；null 表示契约没有对应 kind，不投影。
//   kindBy       DSH 把语义压在字段里时按字段取值选 kind；map 里没有的值不投影，
//                fallback 给出兜底种类（省略即不投影）。
//   messageFrom  取作 contract 顶层 message 的字段路径（点号分隔）；null 表示不带 message。
export const TRANSLATORS = {
  // 开场事件：会话身份 + 工作目录。
  session: { kind: "session_snapshot", messageFrom: null },
  // DSH 把一轮的生命周期压进一个 status 事件，用 phase 区分；契约只有 message 边界，
  // step 级（step_start / step_end）没有对应 kind，不投影。
  status: {
    kindBy: {
      field: "phase",
      map: { turn_start: "message_start", turn_end: "message_end" },
    },
    messageFrom: null,
  },
  // 已提交的推理块与文本块（DSH 只在 assistant/message 落盘后投影，不是实时 delta）。
  thinking: { kind: "message_delta", messageFrom: null },
  text: { kind: "message_delta", messageFrom: null },
  // 契约没有工具调用/工具结果 kind；工具执行失败用治理层 error 承载，成功结果不投影
  // （内容已经在 text 里）。
  tool_call: { kind: null, messageFrom: null },
  tool_result: {
    kindBy: { field: "status", map: { error: "error" } },
    messageFrom: null,
  },
  // 终局：reason.kind === "error" 时 DSH 仍发 final 但退出码为 1，必须投影成失败，
  // 否则宿主会把失败的一轮当成功收尾。
  final: {
    kindBy: {
      field: "reason.kind",
      map: { error: "runtime_error" },
      fallback: "settled",
    },
    messageFrom: "reason.error.message",
  },
  // 直接驱动失败与用法错误（DSH 写完该事件后退出码为 1）。
  error: { kind: "runtime_error", messageFrom: "message" },
  // 协议层同名事件透传：DSH 的 --json 投影不定义审批等待与桥错误，
  // 这两条供 adapter 自身或后续 DSH 版本使用，字段照旧留在 payload。
  bridge_error: { kind: "bridge_error", messageFrom: "message" },
  approval_wait: { kind: "approval_wait", messageFrom: null },
};

// 路径中途遇到非对象（形状不符）与字段缺省要分开：缺省走兜底，形状不符不投影——
// 不认识的形状不能当成成功收尾。
const MALFORMED = Symbol("malformed");

function readPath(source, path) {
  if (typeof path !== "string" || path === "") return undefined;
  let value = source;
  for (const key of path.split(".")) {
    if (value === null || value === undefined) return undefined;
    if (typeof value !== "object") return MALFORMED;
    value = value[key];
  }
  return value;
}

function kindOf(translator, raw) {
  if (translator.kindBy === undefined) return translator.kind ?? null;
  const value = readPath(raw, translator.kindBy.field);
  if (value === MALFORMED) return null;
  const mapped = typeof value === "string" ? translator.kindBy.map[value] : undefined;
  return mapped ?? translator.kindBy.fallback ?? null;
}

// project 把一条 DSH 原生事件投影成契约事件；无法识别或契约无对应 kind 时返回 null，
// 由宿主兜底，不抛错。
export function projectDshEvent(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const translator = TRANSLATORS[raw.type];
  if (translator === undefined) return null;
  const kind = kindOf(translator, raw);
  if (kind === null) return null;
  const event = { event: kind, payload: raw };
  const message = readPath(raw, translator.messageFrom);
  if (typeof message === "string" && message !== "") event.message = message;
  return event;
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

// createDshAdapter 返回一个 dsh adapter；spawn / env 可注入，测试用假 spawn，不真跑 dsh。
//
// run 的子进程形状：{ stdout, stderr, on("error"|"close") }，即 node:child_process.spawn
// 在 stdio: ["ignore", "pipe", "pipe"] 下的返回值。stdin 必须 ignore：宿主的 stdin 是
// JSONL 协议通道，不能让 dsh 读走。
export function createDshAdapter(options = {}) {
  const spawnFn = options.spawn ?? spawn;
  const env = options.env ?? process.env;

  const adapter = {
    name: "dsh",
    contractVersion: CONTRACT_VERSION,
    // tools 由后续票的 MCP server 提供，本轮不声明。
    capabilities: ["events", "run"],

    project(raw) {
      return projectDshEvent(raw);
    },

    // run 拉起 dsh 并把 NDJSON 逐行翻译后回灌；返回值是 Promise，宿主等它收尾。
    async run(request, emit) {
      const task = typeof request?.prompt === "string" ? request.prompt.trim() : "";
      if (task === "") {
        emit({ event: "runtime_error", message: "dsh adapter requires a non-empty request.prompt" });
        return;
      }
      const profile = (env.YINGCE_DSH_PROFILE ?? "").trim() || DEFAULT_PROFILE;
      const args = ["--profile", profile, "--json", task];

      let child;
      try {
        child = spawnFn("dsh", args, { stdio: ["ignore", "pipe", "pipe"] });
      } catch (error) {
        emit({ event: "runtime_error", message: `dsh spawn failed: ${messageOf(error)}` });
        return;
      }

      let spawnError;
      let exitCode = null;
      const closed = new Promise((resolve) => {
        child.on("error", (error) => {
          spawnError = error;
          resolve();
        });
        child.on("close", (code) => {
          exitCode = code;
          resolve();
        });
      });

      let stderrText = "";
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk) => {
        stderrText += chunk;
      });

      let settled = false;
      let failed = false;
      // 真实 dsh 一定先发 session 事件；零投影事件说明进程空转（launcher 静默退出、
      // 版本不匹配等），不能被下面的 settled 兜底掩盖成成功。
      let projectedAny = false;
      const emitEvent = (event) => {
        if (event.event === "settled") settled = true;
        if (event.event === "runtime_error" || event.event === "bridge_error") failed = true;
        emit(event);
      };

      const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
      for await (const line of lines) {
        if (line.trim() === "") continue;
        let raw;
        try {
          raw = JSON.parse(line);
        } catch {
          // 非 JSON 行等价于未知事件：不投影、不抛错。
          continue;
        }
        const projected = adapter.project(raw);
        if (projected) {
          projectedAny = true;
          emitEvent(projected);
        }
      }

      await closed;

      if (spawnError) {
        emitEvent({ event: "runtime_error", message: `dsh spawn failed: ${messageOf(spawnError)}` });
        return;
      }
      // DSH 在 --json 模式下只在失败时写 stderr（`dsh: <code>: <message>`）。
      const stderr = stderrText.trim();
      if (stderr !== "") emitEvent({ event: "runtime_error", message: stderr });
      // 静默崩溃（无错误事件、无 stderr）不能被下面的 settled 兜底掩盖成成功。
      if (!failed && exitCode !== 0) {
        emitEvent({
          event: "runtime_error",
          message: exitCode === null ? "dsh exited without an exit status" : `dsh exited with code ${exitCode}`,
        });
      }
      // 零投影事件 + 无错误 + 退出码 0 = 进程空转（launcher 静默退出 / 版本不匹配）。
      // 真实 dsh 必先发 session；此时不能补 settled，否则 Go 侧会把空跑判成成功。
      if (!failed && !projectedAny) {
        emitEvent({
          event: "runtime_error",
          message: "dsh produced no runtime events; the process likely did not start (check dsh version and Node runtime)",
        });
      }
      // ReadOutput 缺 settled 就判失败；DSH 只在成功路径发 final，其余路径由这里补齐。
      // 但已发过错误事件时不补——否则 Go 侧会同时收到 runtime_error 与 settled，
      // ReadOutput 的 lastError 会被 settled 掩盖，空跑/崩溃被判成成功。
      if (!settled && !failed) emitEvent({ event: "settled", payload: { synthesized: true, exitCode } });
    },
  };

  return adapter;
}

export const dshAdapter = createDshAdapter();

export default dshAdapter;
