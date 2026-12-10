import { afterAll, afterEach, expect, mock, spyOn, test } from "bun:test";
import { Window } from "happy-dom";

import type { AgentRuntimeView } from "../src/lib/agent-runtime";

// 插件市场里的「Agent 执行体」分组：候选、默认、运行期状态与读取失败形态。
//
// happy-dom 全局按仓内既有的「测试文件内联 setup」形态搭（同 test/agent-question-lifecycle.test.tsx）：
// AntD / React 需要 window/document；用完在 afterAll 还原，不把 DOM 留给同进程里的其它测试文件。
const dom = new Window({ url: "https://admin.example.com/admin/plugin-market" });
const originals = new Map<string, PropertyDescriptor | undefined>();
for (const [key, value] of Object.entries({
    window: dom,
    document: dom.document,
    location: dom.location,
    navigator: dom.navigator,
    HTMLElement: dom.HTMLElement,
    HTMLAnchorElement: dom.HTMLAnchorElement,
    HTMLButtonElement: dom.HTMLButtonElement,
    HTMLInputElement: dom.HTMLInputElement,
    HTMLSelectElement: dom.HTMLSelectElement,
    Element: dom.Element,
    Node: dom.Node,
    SVGElement: dom.SVGElement,
    ShadowRoot: dom.ShadowRoot,
    Event: dom.Event,
    MouseEvent: dom.MouseEvent,
    KeyboardEvent: dom.KeyboardEvent,
    DOMParser: dom.DOMParser,
    ResizeObserver: dom.ResizeObserver,
    MutationObserver: dom.MutationObserver,
    getComputedStyle: dom.getComputedStyle.bind(dom),
    matchMedia: () => ({ matches: false, media: "", onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }),
    IS_REACT_ACT_ENVIRONMENT: true,
    // 构建期注入的版本号（vite define）：管理台外壳会 import 到它。
    __APP_VERSION__: "test",
})) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { App } = await import("antd");
const { MemoryRouter } = await import("react-router");
const { http } = await import("@/services/api/request");
const { clearAgentRuntimeCache } = await import("@/services/api/agent-runtime");
const { DEPLOY_PLUGIN_TREE } = await import("@/lib/deploy-modules.generated");
const { default: PluginMarketPage } = await import("@/pages/admin/plugin-market-page");

let host: HTMLDivElement | undefined;
let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    host?.remove();
    host = undefined;
    // 执行体清单是会话级共享读：换用例前清缓存，否则拿到上一个用例的清单。
    clearAgentRuntimeCache();
    mock.restore();
});

afterAll(() => {
    dom.happyDOM.abort();
    for (const [key, value] of originals) {
        if (value) Object.defineProperty(globalThis, key, value);
        else Reflect.deleteProperty(globalThis, key);
    }
});

function runtimeEntry(overrides: Partial<AgentRuntimeView> = {}): AgentRuntimeView {
    return {
        key: "pi",
        displayName: "Pi",
        type: "builtin",
        integration: "ready",
        configured: true,
        enabled: true,
        channelId: "channel-1",
        channelName: "系统渠道",
        defaultModelKey: "model-1",
        allowedModelKeys: [],
        status: "available",
        reason: "",
        ...overrides,
    };
}

function featureFixture() {
    return {
        welcomeEnabled: true,
        shortDramaEnabled: true,
        taskCenterEnabled: true,
        creditsEnabled: true,
        teamsEnabled: true,
        customChannelsEnabled: true,
        frontendModelsEnabled: false,
        pluginCenterEnabled: true,
        systemPluginsVisibleToUsers: true,
        inspirationSourcesVisible: true,
        imageWorkbenchEnabled: true,
        videoWorkbenchEnabled: true,
        ecommerceEnabled: true,
        ecommerceVideoEnabled: true,
        homeHallMode: "inspirations" as const,
    };
}

/** 渲染市场页：执行体清单按用例给（readError = 读取失败）。 */
async function mountMarket(readError = false, runtimes: AgentRuntimeView[] = []): Promise<HTMLDivElement> {
    spyOn(http, "get").mockImplementation((url: string) => {
        if (url.startsWith("/admin/agent-runtimes")) {
            if (readError) return Promise.reject(new Error("执行体清单读取失败")) as never;
            return Promise.resolve({ runtimes }) as never;
        }
        return Promise.resolve({ features: featureFixture() }) as never;
    });

    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
        root!.render(
            <App>
                <MemoryRouter>
                    <PluginMarketPage />
                </MemoryRouter>
            </App>,
        );
    });
    await act(async () => {});
    return host;
}

test("市场树列出生成物里的候选执行体，当前默认与生成物一致", async () => {
    const tree = await mountMarket(false, [runtimeEntry(), runtimeEntry({ key: "dsh", displayName: "DSH", type: "cli", cliCommand: "dsh", minVersion: "0.2.2-rc.5", status: "cli_missing", reason: "DSH 未安装：PATH 上找不到该命令" })]);

    const text = tree.textContent ?? "";
    // 候选集合 = 生成物里的候选清单（前端不另抄一份）。
    for (const candidate of DEPLOY_PLUGIN_TREE.executionBodies) {
        expect(text).toContain(candidate.displayName);
    }
    // 当前默认读生成物的 defaultExecutionBody（页面不写死 "pi"）。
    expect(DEPLOY_PLUGIN_TREE.defaultExecutionBody).toBe("pi");
    expect(text).toContain("当前默认：Pi（pi）");
    // 配置入口只有既有执行体管理页那一个：市场页只读。
    expect(tree.querySelector('a[href="/admin/agent-runtimes"]')).not.toBeNull();
});

test("停用的执行体显示为「已停用」，缺依赖的执行体显示既有 6 态里的那一态", async () => {
    const tree = await mountMarket(false, [
        runtimeEntry(),
        runtimeEntry({ key: "dramagon", displayName: "Dramagon", enabled: false, status: "disabled", reason: "已停用" }),
        runtimeEntry({ key: "codex", displayName: "Codex", type: "cli", integration: "pending", status: "not_integrated", reason: "适配器尚未接入" }),
    ]);

    const text = tree.textContent ?? "";
    expect(text).toContain("已停用");
    expect(text).toContain("适配器未接入");
    // 运行期清单里没有的候选（dsh / claude-code）按既有 6 态里对应的那一态显示，不新造状态。
    expect(text).toContain("CLI 未安装");
});

test("折叠核心插件节点时，候选数量与当前默认仍留在行内（窄屏退化不丢信息）", async () => {
    const tree = await mountMarket(false, [runtimeEntry()]);

    const toggle = Array.from(tree.querySelectorAll<HTMLButtonElement>("button")).find((element) => element.getAttribute("aria-label") === "Agent 执行体 的依赖");
    expect(toggle).not.toBeUndefined();
    await act(async () => toggle!.click());

    const text = tree.textContent ?? "";
    expect(text).toContain("个候选执行体，当前默认 Pi");
});

test("执行体清单读取失败时显示「读取失败」并给重试入口，不显示成「不可用」", async () => {
    const tree = await mountMarket(true, []);

    const text = tree.textContent ?? "";
    expect(text).toContain("读取失败");
    // 「不可用」不是既有 6 态里的标签：读不到时不得拿它当状态说。
    const badges = Array.from(tree.querySelectorAll(".admin-status-badge")).map((element) => element.textContent ?? "");
    expect(badges.some((label) => label.includes("不可用"))).toBe(false);
    expect(tree.querySelector('button[aria-label="重新读取执行体状态"]')).not.toBeNull();
    // 读取失败时仍列出候选（编译期事实），只是状态未知。
    for (const candidate of DEPLOY_PLUGIN_TREE.executionBodies) {
        expect(text).toContain(candidate.displayName);
    }
});
