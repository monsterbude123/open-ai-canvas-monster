import { expect, test } from "bun:test";
import { resolve } from "node:path";

// 插件市场（部署插件的依赖树 + 详情抽屉 + 批量开关）的渲染断言跑在独立进程里：
// AntD / happy-dom 的全局对象在共享的 Bun 进程里会互相污染（同 ecommerce-admin-ui.test.tsx 的做法）。
test("插件市场的依赖树、抽屉与批量开关在独立 DOM 中通过", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/plugin-market.harness.tsx"], { cwd: resolve(import.meta.dir, ".."), timeout: 60000 });
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    expect(result.exitCode, output).toBe(0);
    expect(output).toContain("0 fail");
}, 60000);
