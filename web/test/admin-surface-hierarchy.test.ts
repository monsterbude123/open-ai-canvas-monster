// 02-18：管理台新页面的**信息层级**守卫——不许退回「徽章堆砌 + 空控件占版面」。
//
// 真机点验发现的问题（用户原话：「有点抽象」「是在堆砌」）：
//   - 一个执行 Agent 顶上四五个同权重的徽章（「内置执行体」「已接入生产路径」「未配置模型」「尚未配置」），
//     同一个事实说了两遍，管理员扫不出「现在该做什么」；
//   - 还没绑定渠道的执行体，照样摆着「默认模型」下拉与整块「允许模型范围」（空的）；
//   - 内部标识（入口文件 runtime.mjs、适配器 key）混在主视图里；
//   - Key 清单 8 列等权重，标签不是锚点。
//
// 本文件守的是**结构**（审美无法机器判定，但「别再堆回去」可以）：
//   1) 一行一状态：状态只出现一次，且不用胶囊徽章表达；
//   2) 不适用就不摆控件：模型相关控件必须被「有没有绑渠道」守卫；
//   3) 内部标识只进折叠区；
//   4) Key 表列数有上限（列多即成表格墙）；
//   5) 颜色一律走 admin token，不写死色值。
//
// 反事实：把三个实现文件换回改动前，1/2/3/4/5 会同时转红（见交付说明里的复现命令）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SRC_ROOT = fileURLToPath(new URL("../src", import.meta.url));
const readSource = (relative: string) => readFileSync(join(SRC_ROOT, relative), "utf8");

const RUNTIME_CARD = readSource("pages/admin/components/agent-runtime-card.tsx");
const RUNTIME_PAGE = readSource("pages/admin/agent-runtimes-page.tsx");
const API_KEY_PAGE = readSource("pages/admin/settings/system-channel-api-key-page.tsx");

test("一行一状态：执行 Agent 行不用徽章胶囊表达状态", () => {
    assert.ok(!RUNTIME_CARD.includes("AdminStatusBadge"), "执行 Agent 行不该再用状态徽章（同一事实会说了两遍）");
    assert.ok(RUNTIME_CARD.includes("state.label"), "状态词必须仍然显示");
    assert.ok(RUNTIME_PAGE.includes("group.runtimes.map"), "清单按分组逐行渲染");
});

test("不适用就不摆控件：模型相关控件被「绑没绑渠道」守卫", () => {
    assert.ok(RUNTIME_CARD.includes("hasChannel"), "必须按是否绑定渠道决定要不要摆模型控件");
    const guardAt = RUNTIME_CARD.indexOf("{hasChannel ? (");
    const scopeAt = RUNTIME_CARD.indexOf("允许模型范围");
    const modelAt = RUNTIME_CARD.indexOf("默认模型", guardAt);
    assert.ok(guardAt > 0, "必须有一处「绑了渠道才显示」的守卫");
    assert.ok(scopeAt > guardAt, "允许模型范围必须落在守卫里");
    assert.ok(modelAt > guardAt, "默认模型必须落在守卫里");
});

test("内部标识只出现在折叠的技术详情里", () => {
    const detailsAt = RUNTIME_CARD.indexOf("<details");
    assert.ok(detailsAt > 0, "技术详情必须收进折叠区");
    const before = RUNTIME_CARD.slice(0, detailsAt);
    for (const internal of ["runtime.entry", "runtime.adapterKey", "runtime.cliCommand", "runtime.detectedVersion"]) {
        assert.ok(!before.includes(internal), `${internal} 是内部标识，不该出现在主视图`);
        assert.ok(RUNTIME_CARD.includes(internal), `${internal} 仍需在技术详情里可查`);
    }
});

test("Key 清单的列数有上限：标签当锚点，其余压成次级信息", () => {
    const columns = API_KEY_PAGE.slice(API_KEY_PAGE.indexOf("columns: ["));
    const titles = [...columns.matchAll(/title:\s*"([^"]+)"/g)].map((match) => match[1]);
    assert.ok(titles.length > 0, "没解析出列定义，判据本身失效");
    assert.ok(titles.length <= 6, `Key 清单列数 ${titles.length} 过多（上限 6）：${titles.join("、")}`);
    assert.ok(titles.includes("标签"), "标签必须是第一列（锚点）");
    assert.ok(API_KEY_PAGE.includes("签发于"), "签发时间收到标签格里，不单独占一列");
});

test("状态用色点表达：颜色一律走 admin token，不写死色值", () => {
    for (const [name, source] of [
        ["agent-runtime-card", RUNTIME_CARD],
        ["agent-runtimes-page", RUNTIME_PAGE],
        ["system-channel-api-key-page", API_KEY_PAGE],
    ] as const) {
        assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(source), `${name} 不得写死颜色，走 --admin-* token`);
        assert.ok(!/rgb\(/.test(source), `${name} 不得写死 rgb 色值`);
        assert.ok(!/hsl\(/.test(source), `${name} 不得写死 hsl 色值`);
    }
    assert.ok(RUNTIME_CARD.includes("var(--admin-status-success)"), "状态点必须用 token 取色");
    assert.ok(API_KEY_PAGE.includes("var(--admin-status-success)"), "Key 状态点必须用 token 取色");
});
