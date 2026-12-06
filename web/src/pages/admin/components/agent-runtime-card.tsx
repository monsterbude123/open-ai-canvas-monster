import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";

import { agentRuntimeStatusMeta, type AgentRuntimeView } from "@/lib/agent-runtime";
import type { AgentRuntimeConfigPatch } from "@/services/api/agent-runtime";
import { AdminStatusBadge } from "./admin-ui";
import { Checkbox, Select, Switch } from "../ui/controls";

/** 管理台可选的受管渠道（渠道 id + 展示名 + 该渠道的模型 key）。 */
export type AgentRuntimeChannelOption = { id: string; name: string; models: string[] };

/**
 * 一行执行 Agent 的配置卡。
 *
 * 卡上永远显示可用性状态与原因：不可用的执行体也留在清单里（管理员要知道「没接」和
 * 「没装」是两种事），不隐藏、不给空白行。
 * 每次改动即时保存（PATCH）；保存失败把后端的可读原因原样呈现，并把改动退回保存前状态。
 */
export function AgentRuntimeCard({ runtime, channels, saving, onSave }: { runtime: AgentRuntimeView; channels: AgentRuntimeChannelOption[]; saving: boolean; onSave: (key: string, patch: AgentRuntimeConfigPatch) => Promise<void> }) {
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

    const statusMeta = agentRuntimeStatusMeta(runtime.status);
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

    return (
        <article className="flex flex-col gap-3 p-4" style={{ border: "1px solid var(--admin-border)", borderRadius: "var(--admin-radius-lg)", background: "var(--admin-surface)" }}>
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <strong style={{ color: "var(--admin-text)" }}>{runtime.displayName}</strong>
                        <span className="font-mono text-xs" style={{ color: "var(--admin-text-muted)" }}>
                            {runtime.key}
                        </span>
                        <AdminStatusBadge label={runtime.type === "builtin" ? "内置执行体" : "适配 CLI"} tone="neutral" />
                        <AdminStatusBadge label={runtime.integration === "ready" ? "已接入生产路径" : "候选 · 适配器未接入"} tone={runtime.integration === "ready" ? "info" : "warning"} />
                        <AdminStatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                        {!runtime.configured ? <AdminStatusBadge label="尚未配置" tone="neutral" /> : null}
                    </div>
                    {runtime.description ? (
                        <p className="text-xs" style={{ color: "var(--admin-text-secondary)" }}>
                            {runtime.description}
                        </p>
                    ) : null}
                    {/* 原因永远可见：不可用的执行体也留在清单里，管理员能看出「还差什么」。 */}
                    <p className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                        {runtime.reason || "（后端未给出原因）"}
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs" style={{ color: "var(--admin-text-secondary)" }}>
                        启用
                    </span>
                    <Switch checked={enabled} loading={saving} onChange={(checked) => void apply({ enabled: checked }, { enabled: checked })} aria-label={`启用执行 Agent ${runtime.displayName}`} />
                </div>
            </header>

            <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex min-w-0 flex-col gap-1">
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
                <label className="flex min-w-0 flex-col gap-1">
                    <span className="text-xs" style={{ color: "var(--admin-text-secondary)" }}>
                        默认模型
                    </span>
                    <Select
                        value={defaultModelKey}
                        options={modelOptions}
                        disabled={saving || !channelId}
                        placeholder={channelId ? "选择默认模型" : "先绑定渠道"}
                        ariaLabel={`${runtime.displayName} 的默认模型`}
                        onChange={(next) => void apply({ defaultModelKey: next }, { defaultModelKey: next })}
                    />
                </label>
            </div>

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
                        {channelId ? "该渠道下没有可选模型。" : "绑定渠道后在这里勾选允许这个执行 Agent 使用的模型。"}
                    </p>
                )}
                <p className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                    不勾选 = 不额外限制（该渠道全部模型可选）；默认模型必须落在允许范围内。
                </p>
            </fieldset>

            {error ? (
                <div className="flex items-start gap-2 text-xs" role="alert" style={{ color: "var(--admin-status-error)" }}>
                    <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                </div>
            ) : null}

            <footer className="flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: "var(--admin-text-muted)" }}>
                {runtime.cliCommand ? <span>CLI 命令：{runtime.cliCommand}</span> : null}
                {runtime.minVersion ? <span>最低版本：{runtime.minVersion}</span> : null}
                {runtime.detectedVersion ? <span>实测版本：{runtime.detectedVersion}</span> : null}
                {runtime.entry ? <span>入口：{runtime.entry}</span> : null}
                {runtime.adapterKey ? <span>适配器：{runtime.adapterKey}</span> : null}
                {runtime.channelName ? <span>当前渠道：{runtime.channelName}</span> : null}
                {runtime.updatedAt ? <span>更新于：{new Date(runtime.updatedAt).toLocaleString("zh-CN")}</span> : null}
            </footer>
        </article>
    );
}
