#!/usr/bin/env node
/*
# reuse-check: none
出处说明（确实没有现成工具，故声明 none）：已检索仓库 scripts/ 与 backend/cmd/deploy-profile/——
后端生成器用 Go 读同一批 manifest（那是构建期路径，不能被 Node 脚本复用）；
判据脚本 verify-deploy-profile-chunks.mjs 与前端守卫测试 deploy-profile-core-deps.test.ts 各自
维护了一份**手写**的域规则表（DOMAIN_RULES / EXCLUSIONS / domains）——本模块把「读清单」这件事
收敛成一处，让这三方读同一份事实（域规则不再抄三遍）。
（标记写在块注释里：门禁按行首 `# reuse-check:` 匹配，而 `#` 在 JS 里不是注释语法。）
*/
/**
 * 插件清单读取器：`deploy/plugins/<id>/manifest.json` 是插件（域）事实的唯一来源。
 *
 * 清单里声明：我是谁（id / kind / name / description）、我依赖谁（dependencies）、
 * 我包含哪些源码（contributes.sourcePaths）、哪些路径不算我的（contributes.exclusions）、
 * 我拥有哪些域（contributes.domains）。
 *
 * 读方：
 *   - backend/cmd/deploy-profile（Go，构建期生成模块表）
 *   - scripts/verify-deploy-profile-chunks.mjs（判据：被关域入口残留 = 0）
 *   - scripts/measure-deploy-profile-sizes.mjs（矩阵：逐域体积与残留）
 *   - web/test/deploy-profile-core-deps.test.ts（守卫：core → 域的边只能是门控动态 import）
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const PLUGIN_DIR = join("deploy", "plugins");
const ALLOWED_KINDS = new Set(["feature", "core-plugin"]);

/**
 * 读插件清单全量视图。
 * @param {string} repoRoot 仓库根目录
 * @returns {{ plugins: Array<object>, byId: Map<string, object>, keys: string[] }}
 */
export function loadPluginRegistry(repoRoot) {
    const dir = join(repoRoot, PLUGIN_DIR);
    // 用 statSync 判目录而不是 readdirSync 的 withFileTypes：不同 Node 版本返回的对象形状不一致
    // （22.x 的某些构建返回的条目没有 isDir 方法），statSync 的判定在所有版本上一致。
    const entries = readdirSync(dir);
    const plugins = [];
    const byId = new Map();
    for (const name of entries) {
        if (!statSync(join(dir, name)).isDirectory()) continue;
        const rel = join(PLUGIN_DIR, name, "manifest.json");
        const manifest = JSON.parse(readFileSync(join(repoRoot, rel), "utf8"));
        if (!manifest.id) throw new Error(`${rel} 缺少 id`);
        if (manifest.id !== name) {
            throw new Error(`${rel} 的 id 是 ${manifest.id}，与目录名 ${name} 不一致`);
        }
        if (!String(manifest.apiVersion || "").startsWith("yingce.plugin/")) {
            throw new Error(`${rel} 的 apiVersion 是 ${manifest.apiVersion}，应为 yingce.plugin/vN`);
        }
        if (!ALLOWED_KINDS.has(manifest.kind)) {
            throw new Error(`${rel} 的 kind 是 ${manifest.kind}，只允许 feature 或 core-plugin`);
        }
        if (byId.has(manifest.id)) throw new Error(`插件 id ${manifest.id} 重复`);
        const contributes = manifest.contributes || {};
        const sourcePaths = contributes.sourcePaths || { dirs: [], namePrefixes: [], paths: [] };
        const plugin = {
            id: manifest.id,
            kind: manifest.kind,
            name: manifest.name || manifest.id,
            dependencies: (manifest.dependencies || []).map((dep) =>
                typeof dep === "string" ? { id: dep, optional: false } : { id: dep.id, optional: Boolean(dep.optional) },
            ),
            sourcePaths: {
                dirs: sourcePaths.dirs || [],
                namePrefixes: sourcePaths.namePrefixes || [],
                paths: sourcePaths.paths || [],
            },
            exclusions: contributes.exclusions || [],
            domains: contributes.domains || [],
        };
        plugins.push(plugin);
        byId.set(plugin.id, plugin);
    }
    if (plugins.length === 0) throw new Error(`${PLUGIN_DIR} 下没有任何插件清单`);
    plugins.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return { plugins, byId, keys: plugins.map((plugin) => plugin.id) };
}

/**
 * 域规则表：域 key → 源码归属判定（目录前缀 / 文件名域前缀 / 显式路径清单 / 排除项）。
 * 形状与判据脚本、守卫测试原先各自手写的那份一致，只是数据来源换成清单。
 * @param {string} repoRoot 仓库根目录
 */
export function loadDomainRules(repoRoot) {
    const { plugins } = loadPluginRegistry(repoRoot);
    const rules = {};
    for (const plugin of plugins) {
        rules[plugin.id] = {
            dirs: plugin.sourcePaths.dirs,
            namePrefixes: plugin.sourcePaths.namePrefixes,
            paths: plugin.sourcePaths.paths,
            exclusions: plugin.exclusions,
        };
    }
    return rules;
}
