import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";

import { agentRuntimeStatusMeta, type AgentRuntimeView } from "@/lib/agent-runtime";
import type { AgentRuntimeConfigPatch } from "@/services/api/agent-runtime";
import { Checkbox, Select, Switch } from "../ui/controls";

/** 管理台可选的受管渠道（渠道 id + 展示名 + 该渠道的模型 key）。 */
export type AgentRuntimeChannelOption = { id: string; name: string; models: string[] };

type StateTone = "success" | "warning" | "neutral";

/**
 * 一个执行 Agent 的状态用**一句话**说清，不再用一排徽章。
 *
 * 徽章堆砌的问题：同一个事实说了两遍（「未配置模型」+「尚未配置」），
 * 且每条都是同权重的胶囊，管理员扫不出「现在该做什么」。
 * 现在拆成三段：
 *   1. 状态词（带色点，唯一的高饱和锚点）——这是什么状态；
 *   2. 原因（弱化文字，后端给的权威原因）——为什么；
 *   3. 下一步（弱化文字）——我现在该点哪里。
 *
 * 状态词沿用既有词汇（agentRuntimeStatusMeta），这里只换**呈现**不换**说法**；
 * 原因原样保留后端给的权威内容，只去掉与状态词重复的前缀。
 */
export function runtimeState(runtime: AgentRuntimeView): { label: string; tone: StateTone; reason: string; next: string } {
    const meta = agentRuntimeStatusMeta(runtime.status);
    const reason = runtime.reason
        .replace(/^尚未配置（/, "")
        .replace(/）$/, "")
        .replace(/^配置齐备，可以执行$/, "");
    switch (runtime.status) {
        case "available":
            return { label: meta.label, tone: "success", reason, next: "" };
        case "disabled":
            return { label: meta.label, tone: "neutral", reason, next: "打开后画布才能选它" };
        case "cli_missing":
            return { label: meta.label, tone: "warning", reason, next: "装上对应命令才能用" };
        case "version_unsupported":
            return { label: meta.label, tone: "warning", reason, next: "升级到要求的版本即可" };
        case "not_integrated":
            return { label: meta.label, tone: "warning", reason, next: "候选执行体：画布里选不到" };
        default:
            return { label: meta.label, tone: "neutral", reason, next: runtime.channelId ? "补上默认模型就能用" : "先绑定渠道，再选默认模型" };
    }
}

function toneColor(tone: StateTone) {
    if (tone === "success") return "var(--admin-status-success)";
    if (tone === "warning") return "var(--admin-status-warning)";
    return "var(--admin-text-muted)";
}

/**
 * 一行执行 Agent 的配置。
 *
 * 行上永远显示状态与原因：不可用的执行体也留在清单里（管理员要知道「没接」和
 * 「没装」是两种事），不隐藏、不给空白行。
 * 每次改动即时保存（PATCH）；保存失败把后端的可读原因原样呈现，并把改动退回保存前状态。
 *
 * 版式原则（与管理台其它页同源，参考渠道与模型页的 `.admin-channel-item`）：
 * 名称 / 状态一行，配置项一行，细节收进「技术详情」——不适用就不占版面。
 */
export function AgentRuntimeCard({
    runtime,
    channels,
    saving,
    onSave,
    divider,
}: {
    runtime: AgentRuntimeView;
    channels: AgentRuntimeChannelOption[];
    saving: boolean;
    onSave: (key: string, patch: AgentRuntimeConfigPatch) => Promise<void>;
    divider?: boolean;
}) {
    const [enabled, setEnabled] = useState(runtime.enabled);
    const [channelId, setChannelId] = useState(runtime.channelId);
    const [defaultModelKey, setDefaultModelKey] = useState(runtime.defaultModelKey);
    const [allowedModelKeys, setAllowedModelKeys] = useState<string[]>(runtime.allowedModelKeys);
    const [error, setError] = useState("");

    // 保存成功后页面会用新的清单替换这一行：回显服务端确认过的值，不保留本地草稿。
    useEffect(() => {
        setEnabled(runtime.enabled);
        setChannelId(runtime.channelId);
        setDefaultModelKey(runtime.defaultModelKey);
        setAllowedModelKeys(runtime.allowedModelKeys);
        setError("");
    }, [runtime]);

    const state = runtimeState(runtime);
    const channel = useMemo(() => channels.find((item) => item.id === channelId), [channels, channelId]);
    const modelOptions = useMemo(() => (channel?.models ?? []).map((model) => ({ value: model, label: model })), [channel]);
    const channelOptions = useMemo(() => [{ value: "", label: "不绑定渠道" }, ...channels.map((item) => ({ value: item.id, label: item.name }))], [channels]);

    const apply = async (next: { enabled?: boolean; channelId?: string; defaultModelKey?: string; allowedModelKeys?: string[] }, patch: AgentRuntimeConfigPatch) => {
        const previous = { enabled, channelId, defaultModelKey, allowedModelKeys };
        setError("");
        if (next.enabled !== undefined) setEnabled(next.enabled);
        if (next.channelId !== undefined) setChannelId(next.channelId);
        if (next.defaultModelKey !== undefined) setDefaultModelKey(next.defaultModelKey);
        if (next.allowedModelKeys !== undefined) setAllowedModelKeys(next.allowedModelKeys);
        try {
            await onSave(runtime.key, patch);
        } catch (cause) {
            setEnabled(previous.enabled);
            setChannelId(previous.channelId);
            setDefaultModelKey(previous.defaultModelKey);
            setAllowedModelKeys(previous.allowedModelKeys);
            setError(cause instanceof Error ? cause.message : "保存 Agent 运行时配置失败");
        }
    };

    const toggleAllowedModel = (model: string, checked: boolean) => {
        const next = checked ? [...new Set([...allowedModelKeys, model])] : allowedModelKeys.filter((item) => item !== model);
        void apply({ allowedModelKeys: next }, { allowedModelKeys: next });
    };

    const hasChannel = Boolean(channelId);

    return (
        <article className="flex flex-col gap-3 py-3.5" style={divider ? { borderTop: "1px solid var(--admin-divider)" } : undefined}>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="size-1.5 shrink-0 rounded-full" style={{ background: toneColor(state.tone) }} aria-hidden="true" />
                        <strong style={{ color: "var(--admin-text)" }}>{runtime.displayName}</strong>
                        <span className="text-xs" style={{ color: "var(--admin-text-secondary)" }}>
                            {runtime.type === "builtin" ? "内置执行体" : "适配 CLI"}
                            {runtime.integration === "ready" ? " · 已接入" : " · 候选"}
                        </span>
                        <span className="text-xs" style={{ color: toneColor(state.tone) }}>
                            {state.label}
                        </span>
                    </div>
                    {state.reason ? (
                        <p className="text-xs" style={{ color: "var(--admin-text-secondary)" }}>
                            {state.reason}
                        </p>
                    ) : null}
                    {state.next ? (
                        <p className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                            {state.next}
                        </p>
                    ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs" style={{ color: "var(--admin-text-secondary)" }}>
                        启用
                    </span>
                    <Switch checked={enabled} loading={saving} onChange={(checked) => void apply({ enabled: checked }, { enabled: checked })} aria-label={`启用执行 Agent ${runtime.displayName}`} />
                </div>
            </div>

            {/* 配置区：没有渠道时只留一句提示，不摆两个空控件。 */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
                    <span className="text-xs" style={{ color: "var(--admin-text-secondary)" }}>
                        绑定渠道
                    </span>
                    <Select
                        value={channelId}
                        options={channelOptions}
                        disabled={saving}
                        ariaLabel={`${runtime.displayName} 的绑定渠道`}
                        onChange={(next) => {
                            // 换渠道等于换模型集合：同一 PATCH 里清掉旧模型，避免留下不属于新渠道的模型。
                            void apply({ channelId: next, defaultModelKey: "", allowedModelKeys: [] }, { channelId: next, defaultModelKey: "", allowedModelKeys: [] });
                        }}
                    />
                </label>
                {hasChannel ? (
                    <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
                        <span className="text-xs" style={{ color: "var(--admin-text-secondary)" }}>
                            默认模型
                        </span>
                        <Select
                            value={defaultModelKey}
                            options={modelOptions}
                            disabled={saving}
                            placeholder="选择默认模型"
                            ariaLabel={`${runtime.displayName} 的默认模型`}
                            onChange={(next) => void apply({ defaultModelKey: next }, { defaultModelKey: next })}
                        />
                    </label>
                ) : null}
            </div>

            {/* 允许范围只在真的能选模型时才出现。 */}
            {hasChannel ? (
                <fieldset className="flex flex-col gap-2">
                    <legend className="text-xs" style={{ color: "var(--admin-text-secondary)" }}>
                        允许模型范围
                    </legend>
                    {modelOptions.length ? (
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {modelOptions.map((option) => (
                                <Checkbox key={option.value} checked={allowedModelKeys.includes(option.value)} disabled={saving} onChange={(event) => toggleAllowedModel(option.value, event.target.checked)}>
                                    <span className="font-mono text-xs">{option.value}</span>
                                </Checkbox>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                            该渠道下没有可选模型。
                        </p>
                    )}
                    <p className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                        不勾选 = 不额外限制（该渠道全部模型可选）；默认模型必须落在允许范围内。
                    </p>
                </fieldset>
            ) : null}

            {error ? (
                <div className="flex items-start gap-2 text-xs" role="alert" style={{ color: "var(--admin-status-error)" }}>
                    <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                </div>
            ) : null}

            {/* 内部标识收进折叠区：管理员扫列表时不需要看入口文件与适配器 key。 */}
            <details className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                <summary className="cursor-pointer select-none">技术详情</summary>
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono">
                    {[
                        runtime.key ? `key: ${runtime.key}` : "",
                        runtime.type === "builtin" ? (runtime.entry ? `入口: ${runtime.entry}` : "") : "",
                        runtime.cliCommand ? `命令: ${runtime.cliCommand}` : "",
                        runtime.minVersion ? `最低版本: ${runtime.minVersion}` : "",
                        runtime.detectedVersion ? `实测版本: ${runtime.detectedVersion}` : "",
                        runtime.adapterKey ? `适配器: ${runtime.adapterKey}` : "",
                        runtime.updatedAt ? `更新于: ${new Date(runtime.updatedAt).toLocaleString("zh-CN")}` : "",
                    ]
                        .filter(Boolean)
                        .map((item) => (
                            <li key={item}>{item}</li>
                        ))}
                </ul>
            </details>
        </article>
    );
}
