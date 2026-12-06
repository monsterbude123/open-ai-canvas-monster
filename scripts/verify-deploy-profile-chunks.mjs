#!/usr/bin/env node
// H2 判据的可执行化：真实跑一次 personal 档位构建，按**源码路径身份**断言被关域入口不进产物，
// 再还原 full 档位重建，断言 full 的产物与基线一致。
//
// ── 仪器（2026-12-05 主上下文裁决更换）────────────────────────────────────────
// 原仪器是「dist/assets 文件名前缀」（`ls web/dist/assets | grep -ciE '^ecommerce'`）。
// 实测证明该仪器已坏：它把与域同名的**核心** chunk 误判成被关域残留——
//   `workbench-*.js` = pages/skills/workbench（技能工作台，技能库 core）
//   `teams-*.js`     = services/api/teams.ts（被核心钱包 hook 依赖）
//   `projects-*.js`  = services/api/projects.ts（画布项目/角色 API，画布 core）
//   `drama-*.js`     = lib/drama/drama-query-keys.ts、lib/canvas/drama-previs.ts（画布依赖）
//   `ark-*.js`       = lib/ark-assets.ts（画布节点 / 素材页依赖）
// 新仪器读 Vite 构建清单 dist/.vite/manifest.json，按 `src`（源码路径）判定入口是否进产物，
// 同名核心 chunk 不再产生误判。
//
// ── 判据清单来源（预先声明，不由本票 diff 推导）────────────────────────────────
// 每个被关域的「域专属路径」由 `.planning/domain-registry.md` 的域名 + `deploy/profiles/*.json`
// 的模块 key 机械推导：路径任一段（目录名或文件名去扩展名）以域 token 开头，或落在域专属目录前缀下。
// 排除项与开放项在下方显式登记，不静默丢弃。
//
// ── 三类计数与判定（严格三态，CORE_DEPS > 0 阻断）──────────────────────────────
//   域专属缺席数  域专属路径在 full 清单里是入口、在 personal 清单里消失（gating 生效）
//   真 FAIL 数    域专属路径在 personal 清单里**仍是入口** → DEPLOY_CHUNKS_FAIL（exit 1，真不合格）
//   CORE_DEPS 数  核心源码 import 了被关域模块 → DEPLOY_CHUNKS_BLOCKED_CORE_DEPS（exit 1）
//                 （不算通过；按 REQ-02「有跨域耦合的域先接口化再降级」记 gap + 后续票）
//   真 FAIL = 0 且 CORE_DEPS = 0 → DEPLOY_CHUNKS_OK（exit 0）
//   末行同时带「进展」（真 FAIL / 域专属缺席）与「缺口」（CORE_DEPS）两个数。
//
// 环境门：DEPLOY_E2E=1 才真跑（需要 go + bun，会真实改写生成产物并跑两次完整构建）；
// 缺省打印 SKIP 并以 0 退出。
//
// 环境变量：
//   DEPLOY_E2E=1     打开环境门
//   DEPLOY_E2E_GO    go 可执行文件（默认 go）
//   DEPLOY_E2E_BUN   bun 可执行文件（默认 bun）
//
// 输出：末行 DEPLOY_CHUNKS_OK / DEPLOY_CHUNKS_BLOCKED_CORE_DEPS / DEPLOY_CHUNKS_FAIL / SKIP。

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WEB = join(repoRoot, "web");
const SRC = join(WEB, "src");
const MANIFEST = join(WEB, "dist", ".vite", "manifest.json");
const GO = process.env.DEPLOY_E2E_GO || "go";
const BUN = process.env.DEPLOY_E2E_BUN || "bun";

// 生成产物：切档位会改写它们，必须备份并在 finally 里按原始字节还原。
const GENERATED = ["backend/internal/app/modules_generated.go", "web/src/lib/deploy-modules.generated.ts"];

// 域 → 域专属路径规则。来源见文件头；registry 一列为 `.planning/domain-registry.md` 的对应条目。
const DOMAIN_RULES = {
  drama: { dirs: ["src/pages/projects/"], namePrefixes: ["drama"], registry: "短剧（interface-first，internal/production）" },
  ecommerce: { dirs: [], namePrefixes: ["ecommerce"], registry: "电商 / 电商目录 / 电商知识 / 电商技能（interface-first）" },
  teams: { dirs: [], namePrefixes: ["team"], registry: "团队协作（interface-first）" },
  workbench: { dirs: [], namePrefixes: ["workbench"], registry: "创建台（pluggable，internal/workbench）" },
  traffic: { dirs: [], namePrefixes: ["traffic", "site-traffic"], registry: "访问统计 + 站点流量（leaf）" },
  ark: { dirs: [], namePrefixes: ["ark"], registry: "方舟资产（interface-first）" },
  poselib: { dirs: [], namePrefixes: ["pose-library", "poselib"], registry: "姿势库（leaf，01-10 已移出）" },
  inspiration: { dirs: [], namePrefixes: ["inspiration-feed", "inspirationFeed"], registry: "灵感（leaf，01-10 已移出）" },
};
const MODULE_KEYS = Object.keys(DOMAIN_RULES);

// 01-19 票面点名的那条真 FAIL；只有它确实已缺席时才写进末行的进展说明，不写死结论。
const DRAMA_PREVIS = "src/lib/canvas/drama-previs.ts";

// 显式排除：路径 token 撞域名但归属另有其域。不登记就会被误判成被关域残留。
const EXCLUSIONS = [
  {
    prefix: "src/pages/skills/workbench/",
    module: "workbench",
    reason: "技能工作台属「技能库」域；registry 判定技能库 = core（不可裁，F8），不属于创建台域",
  },
];

// 开放项：归属说不清，既不 gate 也不计入任何计数，单列汇报待主上下文裁决。
const OPEN_ITEMS = [
  {
    prefix: "src/pages/inspirations/",
    note: "灵感大厅读静态目录 @/services/inspiration-catalog；registry 的「灵感」域是 internal/inspirations（inspiration_feed，01-10 已移出），未登记前端 pages/inspirations 的归属 → 待裁决，本脚本不 gate、不计入",
  },
];

function skip(reason) {
  console.log(`SKIP ${reason}`);
  process.exit(0);
}

if (process.env.DEPLOY_E2E !== "1") {
  skip("DEPLOY_E2E != 1；需要 go + bun，且本脚本会真实改写生成产物并跑两次完整构建");
}

function run(command, args, cwd) {
  try {
    return execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    const stderr = typeof error?.stderr === "string" ? error.stderr.trim() : "";
    const tail = stderr === "" ? "" : `：${stderr.split("\n").slice(-8).join(" | ")}`;
    throw new Error(`${command} ${args.join(" ")}（cwd=${cwd}）失败${tail}`);
  }
}

function generate(profile) {
  return run(GO, ["run", "./cmd/deploy-profile", "-profile", profile], join(repoRoot, "backend"));
}

function build(label) {
  rmSync(join(WEB, "dist"), { recursive: true, force: true });
  const started = Date.now();
  run(BUN, ["run", "build"], WEB);
  if (!existsSync(MANIFEST)) throw new Error(`构建后没有 ${MANIFEST}；vite.config.ts 需要 build.manifest = true`);
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const entries = new Set();
  for (const value of Object.values(manifest)) {
    if (typeof value?.src === "string" && value.src.startsWith("src/")) entries.add(value.src);
  }
  const assetCount = readdirSync(join(WEB, "dist", "assets")).length;
  console.log(`[${label}] build ok in ${((Date.now() - started) / 1000).toFixed(1)}s；清单源码入口 ${entries.size} 个，dist/assets 文件 ${assetCount} 个`);
  return { entries, assetCount };
}

// ── 源码扫描 ──────────────────────────────────────────────────────────────────

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".css"];
const TEST_PATTERN = /(^|\/)(test|tests|__tests__)\/|\.test\.(ts|tsx)$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (SOURCE_EXTENSIONS.some((ext) => name.endsWith(ext))) out.push(full);
  }
  return out;
}

const allSourceFiles = walk(SRC)
  .map((full) => full.slice(SRC.length + 1).split("\\").join("/"))
  .map((rel) => `src/${rel}`)
  .filter((rel) => !TEST_PATTERN.test(rel))
  .sort();
const fileSet = new Set(allSourceFiles);

function excluded(rel) {
  return EXCLUSIONS.find((item) => rel.startsWith(item.prefix)) || null;
}

function openItem(rel) {
  return OPEN_ITEMS.find((item) => rel.startsWith(item.prefix)) || null;
}

function domainOf(rel) {
  if (excluded(rel)) return null;
  const segments = rel.split("/");
  const base = segments[segments.length - 1].replace(/\.(tsx?|css)$/, "");
  for (const [key, rule] of Object.entries(DOMAIN_RULES)) {
    if (rule.dirs.some((dir) => rel.startsWith(dir))) return key;
  }
  for (const [key, rule] of Object.entries(DOMAIN_RULES)) {
    if (rule.namePrefixes.some((prefix) => base.startsWith(prefix))) return key;
  }
  for (const segment of segments.slice(0, -1)) {
    for (const [key, rule] of Object.entries(DOMAIN_RULES)) {
      if (rule.namePrefixes.some((prefix) => segment.startsWith(prefix))) return key;
    }
  }
  return null;
}

const domainPaths = allSourceFiles.filter((rel) => domainOf(rel) !== null);
const domainPathSet = new Set(domainPaths);

// ── import 图：找出「核心源码 → 被关域模块」的耦合边 ──────────────────────────

const IMPORT_PATTERNS = [/\bfrom\s*["']([^"'\n]+)["']/g, /\bimport\s*["']([^"'\n]+)["']/g, /\bimport\s*\(\s*["']([^"'\n]+)["']\s*\)/g, /\brequire\s*\(\s*["']([^"'\n]+)["']\s*\)/g];
const RESOLVE_SUFFIXES = ["", ".ts", ".tsx", ".css", "/index.ts", "/index.tsx"];

// gate 站点：源码里出现该域的构建期常量 `__M_<域>__` 的文件。
// 只是「可能已保护」的必要条件，不充分：gate 只保护**动态** import——
// 静态 import 写在被 gate 的文件里，只要该文件本身仍被构建，模块照样进产物。
// 因此一条边要算「gate 已保护」必须同时满足三条（缺一即回到 CORE_DEPS）：
//   1. 导入方是 gate 站点（文件里出现该域的 `__M_<域>__`）；
//   2. 该 specifier 只有动态 `import()` 形态，没有静态值导入（`import x from` / `import "x"` / `require`）；
//      整条 `import type ... from` 会被构建期擦除，不算静态值导入；
//   3. 目标源码路径**不在 personal 清单里**（按实际存在性兜底，产物里还在就不算已保护）。
// 这类边不计入 CORE_DEPS，但会在输出里单列，不静默丢弃。
function gateConstant(key) {
  return `__M_${key.toUpperCase()}__`;
}

function scanGateSites() {
  const sites = new Map();
  for (const rel of allSourceFiles) {
    const code = readFileSync(join(repoRoot, "web", rel), "utf8");
    const keys = MODULE_KEYS.filter((key) => code.includes(gateConstant(key)));
    if (keys.length > 0) sites.set(rel, new Set(keys));
  }
  return sites;
}

const gateSites = scanGateSites();

function specifiersOf(code) {
  const specs = new Set();
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(code)) !== null) specs.add(match[1]);
  }
  return [...specs];
}

function resolveSpecifier(fromRel, spec) {
  let base;
  if (spec.startsWith("@/")) base = `src/${spec.slice(2)}`;
  else if (spec.startsWith("./") || spec.startsWith("../")) base = join(dirname(fromRel), spec).split("\\").join("/");
  else return null;
  for (const suffix of RESOLVE_SUFFIXES) {
    const candidate = base + suffix;
    if (fileSet.has(candidate)) return candidate;
  }
  return null;
}

/**
 * 逐个引号出现点回看当前语句，判定该 specifier 的导入形态。
 * 静态语句可能跨行，所以回看 400 字符并截到上一个 `;` 之后。
 */
function importForms(code, spec) {
  const escaped = spec.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const quoted = new RegExp(`["']${escaped}["']`, "g");
  const forms = { dynamic: false, staticValue: false, typeOnly: false };
  let match;
  while ((match = quoted.exec(code)) !== null) {
    const before = code.slice(Math.max(0, match.index - 400), match.index);
    const stmt = before.slice(before.lastIndexOf(";") + 1);
    if (/\bimport\s*\(\s*$/.test(stmt)) forms.dynamic = true;
    else if (/\brequire\s*\(\s*$/.test(stmt)) forms.staticValue = true;
    else if (/\bfrom\s*$/.test(stmt)) {
      if (/\b(?:import|export)\s+type\s/.test(stmt)) forms.typeOnly = true;
      else if (/\b(?:import|export)\b/.test(stmt)) forms.staticValue = true;
    } else if (/\bimport\s*$/.test(stmt)) forms.staticValue = true;
  }
  return forms;
}

function coreDepEdges(personalEntries) {
  const edges = [];
  const gated = [];
  for (const rel of allSourceFiles) {
    if (domainPathSet.has(rel)) continue; // 域内部互引不算核心依赖
    const code = readFileSync(join(repoRoot, "web", rel), "utf8");
    for (const spec of specifiersOf(code)) {
      const target = resolveSpecifier(rel, spec);
      if (!target || !domainPathSet.has(target)) continue;
      const module = domainOf(target);
      const forms = importForms(code, spec);
      const edge = { core: rel, domain: target, module, ...forms };
      const gateSite = gateSites.get(rel)?.has(module) ?? false;
      const absentInPersonal = !personalEntries.has(target);
      if (gateSite && forms.dynamic && !forms.staticValue && absentInPersonal) gated.push(edge);
      else edges.push(edge);
    }
  }
  return { edges, gated };
}

// ── 主流程 ────────────────────────────────────────────────────────────────────

const backups = new Map();
let exitCode = 0;

try {
  for (const rel of GENERATED) backups.set(rel, readFileSync(join(repoRoot, rel)));

  const checkedIn = backups.get("web/src/lib/deploy-modules.generated.ts").toString("utf8");
  if (!/export const DEPLOY_PROFILE = "full";/.test(checkedIn)) {
    console.log("DEPLOY_CHUNKS_FAIL 签入的 deploy-modules.generated.ts 不是 full 档位；先还原 full 再跑本脚本");
    exitCode = 1;
  } else {
    console.log(generate("full").trim());
    const full = build("full-baseline");

    console.log(generate("personal").trim());
    const personal = build("personal");

    console.log(generate("full").trim());
    const restored = build("full-restored");

    // 域专属入口：full 清单里是入口、personal 清单里消失 = gating 生效。
    const fullDomainEntries = domainPaths.filter((rel) => full.entries.has(rel));
    const stillPresent = fullDomainEntries.filter((rel) => personal.entries.has(rel));
    const absent = fullDomainEntries.filter((rel) => !personal.entries.has(rel));
    // 域专属路径在 personal 清单里出现、但 full 里不是入口（不该发生，出现即说明清单漂移）。
    const appearedOnlyInPersonal = domainPaths.filter((rel) => personal.entries.has(rel) && !full.entries.has(rel));

    const { edges, gated } = coreDepEdges(personal.entries);

    console.log("");
    console.log("── 判据清单（预先声明，来源 .planning/domain-registry.md + deploy/profiles）──");
    for (const key of MODULE_KEYS) {
      const paths = domainPaths.filter((rel) => domainOf(rel) === key);
      const entries = paths.filter((rel) => full.entries.has(rel));
      const gone = entries.filter((rel) => !personal.entries.has(rel));
      const left = entries.filter((rel) => personal.entries.has(rel));
      console.log(`  ${key}（${DOMAIN_RULES[key].registry}）：域专属路径 ${paths.length}，其中 full 清单入口 ${entries.length}，personal 缺席 ${gone.length}，personal 仍在 ${left.length}`);
      for (const rel of left) console.log(`      仍在产物：${rel}`);
    }
    console.log("── 排除项（token 撞名但归属另有其域）──");
    for (const item of EXCLUSIONS) {
      const hits = allSourceFiles.filter((rel) => rel.startsWith(item.prefix));
      console.log(`  ${item.prefix}（${hits.length} 个文件，不计入 ${item.module}）：${item.reason}`);
    }
    console.log("── 开放项（归属说不清，不 gate 不计入，待裁决）──");
    for (const item of OPEN_ITEMS) {
      const hits = allSourceFiles.filter((rel) => rel.startsWith(item.prefix));
      const inPersonal = hits.filter((rel) => personal.entries.has(rel));
      console.log(`  ${item.prefix}（${hits.length} 个文件，personal 清单入口 ${inPersonal.length}）：${item.note}`);
      for (const rel of inPersonal) console.log(`      personal 仍在：${rel}`);
    }
    console.log("── 核心依赖被关域模块（CORE_DEPS，阻断项）──");
    if (edges.length === 0) {
      console.log("  无");
    } else {
      for (const edge of edges) {
        const gateSite = gateSites.get(edge.core)?.has(edge.module) ?? false;
        const why = !gateSite ? "" : edge.staticValue || !edge.dynamic ? "（gate 站点但未受保护：静态 import）" : "（gate 站点但未受保护：目标仍在 personal 清单）";
        console.log(`  [${edge.module}] 核心 ${edge.core} → 被关域 ${edge.domain}${why}`);
      }
    }
    console.log(`── gate 站点动态 import（gate 站点 + 纯动态 import + 目标不在 personal 清单，不计入 CORE_DEPS）：${gated.length} 条 ──`);
    for (const edge of gated) console.log(`  [${edge.module}] gate 站点 ${edge.core} → ${edge.domain}`);
    console.log("");

    const realFail = stillPresent.length + appearedOnlyInPersonal.length;
    console.log(`域专属缺席数 ${absent.length} / 真 FAIL 数 ${realFail} / CORE_DEPS 数 ${edges.length}`);

    const realFailReasons = [];
    if (stillPresent.length > 0) realFailReasons.push(`域专属入口仍在 personal 产物：${stillPresent.join(" ")}`);
    if (appearedOnlyInPersonal.length > 0) realFailReasons.push(`域专属路径只在 personal 清单出现（清单漂移）：${appearedOnlyInPersonal.join(" ")}`);
    const driftReasons = [];
    if (restored.assetCount !== full.assetCount) driftReasons.push(`full 档位 dist/assets 文件数漂移：基线 ${full.assetCount} → 还原后 ${restored.assetCount}`);
    if (restored.entries.size !== full.entries.size) driftReasons.push(`full 档位清单入口数漂移：基线 ${full.entries.size} → 还原后 ${restored.entries.size}`);

    // 末行同时给出「进展」（真 FAIL 与域专属缺席）与「缺口」（CORE_DEPS），两个数都在：
    // 真 FAIL 归零是真实进展，不能因为 CORE_DEPS 还堵着就把它从末行里抹掉。
    const progressNote =
      realFail === 0 ? `真FAIL=0（域专属入口全部缺席 ${absent.length} 个${absent.includes(DRAMA_PREVIS) ? `，含 ${DRAMA_PREVIS}` : ""}）` : `真FAIL=${realFail}（${realFailReasons.join("；")}）`;
    const gapNote = edges.length > 0 ? `CORE_DEPS=${edges.length}（核心依赖被关域模块，需接口化/归属重划，后续票）` : "CORE_DEPS=0（无核心依赖残留）";
    const driftNote = driftReasons.length > 0 ? ` ${driftReasons.join("；")}` : "";

    if (realFailReasons.length > 0 || driftReasons.length > 0) {
      console.log(`DEPLOY_CHUNKS_FAIL ${progressNote} ${gapNote}${driftNote}`);
      exitCode = 1;
    } else if (edges.length > 0) {
      console.log(`DEPLOY_CHUNKS_BLOCKED_CORE_DEPS ${progressNote} ${gapNote}`);
      exitCode = 1;
    } else {
      console.log(`DEPLOY_CHUNKS_OK ${progressNote} ${gapNote}`);
    }
  }
} catch (error) {
  console.log(`DEPLOY_CHUNKS_FAIL ${error instanceof Error ? error.message : String(error)}`);
  exitCode = 1;
} finally {
  for (const [rel, bytes] of backups) {
    try {
      writeFileSync(join(repoRoot, rel), bytes);
      console.log(`已还原生成产物：${rel}`);
    } catch (error) {
      console.log(`还原 ${rel} 失败：${error instanceof Error ? error.message : String(error)}`);
      exitCode = 1;
    }
  }
}

process.exitCode = exitCode;
