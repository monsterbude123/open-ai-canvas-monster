import assert from "node:assert/strict";
import { describe, expect, spyOn, test } from "bun:test";
import { agentRunConfigFields, buildAgentRunConfig, createAgentRun, type AgentRunConfig } from "@/services/api/agent";
import { apiClient } from "@/services/api/request";

/**
 * 票 01-09 T3：发起区的任务级 run 配置（runtime / agent / model）。
 *
 * 约定（与后端 CloudAgentRunConfig 的 omitempty 语义一致）：
 * - 「自动」态**整字段不发**——请求体里不存在 `runConfig` 键，而不是发 `runConfig: {}`。
 * - 未选的字段不写 `undefined` / `null` / 空串，只写用户真正选中的键。
 * - 既有字段（prompt / canvasId / permissionMode 等）逐字节不变。
 *
 * 反例说明（这两条正是下面用例 1 和用例 3 的判据）：
 * - 若实现把自动态传成 `runConfig: {}`，用例 1 的 `assert.equal("runConfig" in body, false)` 失败。
 * - 若实现把未选字段写成 `null`，用例 3 的 `assert.deepEqual(body.runConfig, { runtime: "dramagon" })` 失败。
 */

/** 面板发起请求时的最小请求体骨架：全部是既有字段，与 runConfig 无关。 */
function baseBody() {
    return {
        canvasId: "canvas-1",
        prompt: "把分镜排好",
        model: "text-model-a",
        permissionMode: "request_approval",
        pinnedSkillIds: ["skill-1"],
        focusNodeIds: ["node-1"],
        contextScope: ["canvas"],
        budget: { maxCredits: 200, maxGenerationTasks: 0, maxVideoSeconds: 0 },
    };
}

/** 与面板 submit 里完全一致：既有 input + 条件展开 runConfig。 */
function buildBody(selection?: AgentRunConfig | null) {
    return { ...baseBody(), ...agentRunConfigFields(selection) };
}

describe("TestAgentRunConfig", () => {
    test("自动态不传 runConfig：请求体不含该键，且与既有请求体逐字节一致", () => {
        // 「自动」态的四种写法：未传、null、全空对象、只有空白。
        for (const selection of [undefined, null, {}, { runtime: "", agent: "   ", model: undefined }] as const) {
            const body = buildBody(selection);
            assert.equal("runConfig" in body, false);
            assert.equal(JSON.stringify(body), JSON.stringify(baseBody()));
        }
        assert.equal(buildAgentRunConfig({}), undefined);
        assert.equal(buildAgentRunConfig(undefined), undefined);
        assert.equal(buildAgentRunConfig({ runtime: "  " }), undefined);
        assert.deepEqual(agentRunConfigFields(undefined), {});
    });

    test("选中态传 runConfig：恰好等于所选对象，且不含未选的 workspace", () => {
        const selection = { runtime: "dramagon", agent: "dsh", model: "m1" };
        const body = buildBody(selection);
        assert.deepEqual(body.runConfig, selection);
        assert.equal("workspace" in body.runConfig, false);
        assert.deepEqual(Object.keys(body.runConfig).sort(), ["agent", "model", "runtime"]);
    });

    test("部分选中：runConfig 只有选中的键，未选字段不写 undefined / null / 空串", () => {
        const body = buildBody({ runtime: "dramagon" });
        assert.deepEqual(body.runConfig, { runtime: "dramagon" });
        assert.deepEqual(Object.keys(body.runConfig), ["runtime"]);
        for (const value of Object.values(body.runConfig)) {
            assert.equal(typeof value, "string");
            assert.ok(value.length > 0);
        }
        // 只选 agent 时同理，不会带出 runtime / model。
        assert.deepEqual(buildBody({ agent: "dsh" }).runConfig, { agent: "dsh" });
        // 选中值两侧空白被收敛掉，不会把 " dramagon " 发给后端。
        assert.deepEqual(buildBody({ runtime: " dramagon " }).runConfig, { runtime: "dramagon" });
    });

    test("不污染既有字段：加了 runConfig 后 prompt / canvasId / permissionMode 等值不变", () => {
        const before = baseBody();
        const auto = buildBody(undefined);
        const selected = buildBody({ runtime: "dramagon", agent: "dsh", model: "m1" });
        assert.deepEqual(auto, before);
        const { runConfig: _ignored, ...selectedRest } = selected;
        assert.deepEqual(selectedRest, before);
        // 逐字段点名：这些既有字段在两种态下都必须与构造前一致。
        for (const key of ["canvasId", "prompt", "model", "permissionMode", "pinnedSkillIds", "focusNodeIds", "contextScope", "budget"] as const) {
            assert.deepEqual(auto[key], before[key]);
            assert.deepEqual(selected[key], before[key]);
        }
    });

    test("契约完整性：workspace 显式给出时照传（面板第一版不暴露，但线上字段是四个）", () => {
        assert.deepEqual(buildAgentRunConfig({ runtime: "pi", workspace: "/work/allow-listed" }), { runtime: "pi", workspace: "/work/allow-listed" });
    });

    test("实际请求体：createAgentRun 发出的 body 遵守同一约定", async () => {
        let body: Record<string, unknown> | undefined;
        const request = spyOn(apiClient, "request").mockImplementation((async (config: { data?: Record<string, unknown> }) => {
            body = config.data;
            return { data: { code: 0, data: { run: {} }, msg: "ok" }, status: 200, headers: {} };
        }) as typeof apiClient.request);
        try {
            const input = { ...baseBody(), idempotencyKey: "run-config-auto" };
            await createAgentRun(input);
            assert.equal("runConfig" in (body ?? {}), false);

            await createAgentRun({ ...input, idempotencyKey: "run-config-selected", runConfig: { runtime: "dramagon", agent: "dsh", model: "m1" } });
            assert.deepEqual(body?.runConfig, { runtime: "dramagon", agent: "dsh", model: "m1" });
            expect(body?.prompt).toBe("把分镜排好");
            expect(body?.canvasId).toBe("canvas-1");
            expect(body?.permissionMode).toBe("request_approval");
        } finally {
            request.mockRestore();
        }
    });
});
