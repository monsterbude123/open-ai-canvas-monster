import { expect, test } from "bun:test";

import { defaultWidgetAvailability, type WidgetKey } from "../src/lib/widget-registry";
import { defaultFeatureAvailability, useUserStore } from "../src/stores/use-user-store";

// backend/internal/app/widget_registry.go 的 ProjectWidgets 是 SSOT：
// 这四个字符串就是后端投影 key 的逐一对照，类型层面 WidgetKey 也由它们构成，
// satisfies 把编译期同源检查钉死在这里，后端增删 key 时此断言必须同步更新。
const BACKEND_WIDGET_KEYS = ["credits-balance", "tasks-entry", "inspirations", "announcements"] as const satisfies readonly WidgetKey[];

/** setFeatures 无参调用即恢复两份默认值，避免用例间互相污染全局 store。 */
function resetWidgets() {
    useUserStore.getState().setFeatures();
}

test("TestWidgetRegistry: default availability keeps every widget on for old backends", () => {
    expect([...Object.keys(defaultWidgetAvailability)].sort()).toEqual([...BACKEND_WIDGET_KEYS].sort());
    expect(defaultWidgetAvailability["credits-balance"]).toBe(true);
    expect(defaultWidgetAvailability["tasks-entry"]).toBe(true);
    expect(defaultWidgetAvailability.inspirations).toBe(true);
    expect(defaultWidgetAvailability.announcements).toBe(true);
});

test("TestWidgetRegistry: partial projection merges over defaults instead of replacing them", () => {
    resetWidgets();
    useUserStore.getState().setFeatures({ ...defaultFeatureAvailability }, { "credits-balance": false });
    const widgets = useUserStore.getState().widgets;
    expect(widgets["credits-balance"]).toBe(false);
    expect(widgets["tasks-entry"]).toBe(true);
    expect(widgets.inspirations).toBe(true);
    expect(widgets.announcements).toBe(true);
});

test("TestWidgetRegistry: legacy payload without widgets degrades to all-on defaults", () => {
    resetWidgets();
    useUserStore.getState().setFeatures({ ...defaultFeatureAvailability, taskCenterEnabled: false });
    const widgets = useUserStore.getState().widgets;
    expect(widgets["credits-balance"]).toBe(true);
    expect(widgets["tasks-entry"]).toBe(true);
    expect(widgets.inspirations).toBe(true);
    expect(widgets.announcements).toBe(true);
});

test("TestWidgetRegistry: widget keys stay aligned with the backend projection", () => {
    resetWidgets();
    expect(useUserStore.getState().widgets).toEqual(defaultWidgetAvailability);
});
