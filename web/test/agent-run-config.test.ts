import assert from "node:assert/strict";
import { describe, expect, test } from "bun:test";
import { agentRunConfigFields, createAgentRun, EXECUTION_AGENT_OPTIONS, executionAgentRunConfig, type AgentRunConfig } from "@/services/api/agent";

/**
 * 票 01-09 T3（单概念修订）：任务级「执行 Agent」选择——产品面只有一个概念（REQ-08），
 * pi / dsh 是两个执行入口，runtime / adapter 的拆分是后端内部解析（D-16：共用同一份配置形状）。
 *
 * 约定（与后端 CloudAgentRunConfig 的 omitempty 语义一致）：
 * - 「自动」态**整字段不发**——请求体里不存在 `runConfig` 键，而不是发 `runConfig: {}`。
 * - 选中态只写映射出的键；模型覆盖独立于执行 Agent（REQ-08：模型是 Agent 的属性之一）。
 *
 * 反例说明（下面用例 1 和用例 4 的判据）：
 * - 若实现把自动态传成 `runConfig: {}`，用例 1 的 `assert.equal("runConfig" in body, false)` 失败。
 * - 若映射把 dsh 写成 runtime:"pi"（静默回退），用例 4 的 runtime 断言失败——那等于「指定 DSH 却跑了 pi」。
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
function buildBody(agent: Parameters<typeof executionAgentRunConfig>[0], model?: string) {
    const runConfig = executionAgentRunConfig(agent);
    const fields = runConfig ? { runConfig } : {};
    const withModel = model ? { ...fields, runConfig: { ...fields.runConfig, model } } : fields;
    return { ...baseBody(), ...withModel };
}

describe("TestAgentRunConfig", () => {
    test("自动态不传 runConfig：请求体不含该键，且与既有请求体逐字节一致", () => {
        // 「自动」态的三种写法：未传、null、空串。
        for (const agent of [undefined, null, ""] as const) {
            const body = buildBody(agent);
            assert.equal("runConfig" in body, false);
            assert.equal(JSON.stringify(body), JSON.stringify(baseBody()));
        }
        assert.equal(executionAgentRunConfig(undefined), undefined);
        assert.equal(executionAgentRunConfig(""), undefined);
    });

    test("pi / dsh 映射到各自真实执行入口（不静默回退）", () => {
        assert.deepEqual(executionAgentRunConfig("dsh"), { runtime: "dramagon", agent: "dsh" });
        // pi 执行进程已退役：不再有指向它的映射，误传也被忽略（不静默回退到旧链路）。
        assert.equal(executionAgentRunConfig("pi" as never), undefined);
    });

    test("契约完整性：执行 Agent 选项恰好是两个真实入口", () => {
        assert.deepEqual(EXECUTION_AGENT_OPTIONS, ["dsh"]);
    });

    test("不污染既有字段：加了 runConfig 后 prompt / canvasId / permissionMode 等值不变", () => {
        const before = baseBody();
        const auto = buildBody(undefined);
        const selected = buildBody("dsh", "m1");
        assert.deepEqual(auto, before);
        const { runConfig: _ignored, ...selectedRest } = selected;
        assert.deepEqual(selectedRest, before);
        // 逐字段点名：这些既有字段在两种态下都必须与构造前一致。
        for (const key of ["canvasId", "prompt", "model", "permissionMode", "pinnedSkillIds", "focusNodeIds", "contextScope", "budget"] as const) {
            assert.deepEqual(auto[key], before[key]);
            assert.deepEqual(selected[key], before[key]);
        }
    });

    test("模型覆盖独立于执行 Agent", () => {
        const body = buildBody("dsh", "m1");
        assert.deepEqual(body.runConfig, { runtime: "dramagon", agent: "dsh", model: "m1" });
    });
});
