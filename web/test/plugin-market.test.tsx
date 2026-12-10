import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 插件市场（部署插件的依赖树 + 详情抽屉 + 批量开关）的渲染断言跑在独立进程里：
// AntD / happy-dom 的全局对象在共享的 Bun 进程里会互相污染（同 ecommerce-admin-ui.test.tsx 的做法）。
test("插件市场的依赖树、抽屉与批量开关在独立 DOM 中通过", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/plugin-market.harness.tsx"], { cwd: resolve(import.meta.dir, ".."), timeout: 60000 });
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    expect(result.exitCode, output).toBe(0);
    expect(output).toContain("0 fail");
}, 60000);

const ADMIN_SHELL_SRC = fileURLToPath(new URL("../src/pages/admin/components/admin-shell.tsx", import.meta.url));
const ROUTER_SRC = fileURLToPath(new URL("../src/router.tsx", import.meta.url));
const MARKET_PAGE_SRC = fileURLToPath(new URL("../src/pages/admin/plugin-market-page.tsx", import.meta.url));

test("插件市场在管理台导航里可见，且不声明档位闸（它要展示「本档位未装载」的节点）", () => {
    const shell = readFileSync(ADMIN_SHELL_SRC, "utf8");
    const item = /path:\s*"\/admin\/plugin-market"[^\n]*/.exec(shell)?.[0] ?? "";
    expect(item).not.toBe("");
    expect(item).toContain("插件市场");
    expect(item).not.toContain("requireModule");
});

test("插件市场的路由不进档位闸工厂：关档时这一页仍然在（要展示未装载的节点）", () => {
    const router = readFileSync(ROUTER_SRC, "utf8");
    expect(router).toMatch(/path:\s*"plugin-market"/);
    // 档位闸路由都写在 __M_* 保护的 *AdminRoutes() 函数体里；市场页不得出现在其中。
    const gatedBodies = [...router.matchAll(/function \w*AdminRoutes\(\): RouteObject\[\] \{([\s\S]*?)\n\}/g)].map((match) => match[1]);
    expect(gatedBodies.length).toBeGreaterThan(0);
    for (const body of gatedBodies) {
        expect(body).not.toContain("plugin-market");
    }
});

test("页面写清它与「插件管理」「功能开放」不是同一件事", () => {
    const page = readFileSync(MARKET_PAGE_SRC, "utf8");
    expect(page).toContain("插件管理");
    expect(page).toContain("功能开放");
    // 开关走既有 PATCH 通道并回写共享状态：只有一套开关状态。
    expect(page).toContain("updateAdminFeatureAvailability");
    expect(page).toContain("setGlobalFeatures");
});
