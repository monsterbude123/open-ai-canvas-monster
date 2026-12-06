import { useCallback, useEffect, useMemo, useState } from "react";
import { App, Button } from "antd";
import { AlertTriangle, Bot, RefreshCw, Terminal } from "lucide-react";

import { type AgentRuntimeView } from "@/lib/agent-runtime";
import { clearAgentRuntimeCache, getAdminAgentRuntimes, updateAdminAgentRuntime, type AgentRuntimeConfigPatch } from "@/services/api/agent-runtime";
import { listAdminChannels } from "@/services/api/auth";
import { AdminPageFrame } from "./components/admin-shell";
import { AdminStatusBadge, SettingsSectionCard } from "./components/admin-ui";
import { AgentRuntimeCard, type AgentRuntimeChannelOption } from "./components/agent-runtime-card";

/**
 * Agent 运行时管理台（/admin/agent-runtimes）。
 *
 * 一行一个可选执行 Agent：内置执行体与适配 CLI 都列出来（含尚未接入生产路径的候选），
 * 每行给出可用性状态与原因、启用开关、绑定渠道、默认模型与允许模型范围。
 * 配置即时保存并回显；非法选择（模型不属于该渠道、默认模型不在允许范围内）由后端拒绝，
 * 这里把它的可读原因原样呈现，不静默改写管理员的选择。
 */
export default function AgentRuntimesPage() {
    const { message } = App.useApp();
    const [runtimes, setRuntimes] = useState<AgentRuntimeView[]>([]);
    const [channels, setChannels] = useState<AgentRuntimeChannelOption[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [savingKey, setSavingKey] = useState("");

    const load = useCallback(async (initial = false) => {
        if (initial) setLoading(true);
        else setRefreshing(true);
        setLoadError("");
        try {
            const [runtimeList, firstChannelPage] = await Promise.all([getAdminAgentRuntimes(), listAdminChannels({ page: 1, pageSize: 100 })]);
            const remainingPages = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(firstChannelPage.total / firstChannelPage.pageSize) - 1) }, (_, index) => listAdminChannels({ page: index + 2, pageSize: firstChannelPage.pageSize })));
            const allChannels = [firstChannelPage, ...remainingPages].flatMap((result) => result.channels);
            setRuntimes(runtimeList);
            setChannels(allChannels.map((channel) => ({ id: channel.id, name: channel.name, models: channel.models ?? [] })));
        } catch (cause) {
            setLoadError(cause instanceof Error ? cause.message : "读取 Agent 运行时清单失败");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        void load(true);
    }, [load]);

    const save = async (key: string, patch: AgentRuntimeConfigPatch) => {
        setSavingKey(key);
        try {
            const updated = await updateAdminAgentRuntime(key, patch);
            // 画布面板与侧栏读的是同一份配置：保存后清缓存，下一次读取拿到最新值。
            clearAgentRuntimeCache();
            setRuntimes((current) => current.map((item) => (item.key === key ? updated : item)));
            message.success(`${updated.displayName} 配置已保存`);
        } finally {
            setSavingKey("");
        }
    };

    const groups = useMemo(
        () => [
            { id: "builtin", title: "内置执行体", description: "随服务部署的执行体，不依赖外部命令。", icon: <Bot className="size-4" aria-hidden="true" />, runtimes: runtimes.filter((item) => item.type === "builtin") },
            { id: "cli", title: "适配 CLI", description: "由 Dramagon 骨架拉起的外部命令行执行体；命令没装或版本不满足时不可用。", icon: <Terminal className="size-4" aria-hidden="true" />, runtimes: runtimes.filter((item) => item.type === "cli") },
        ],
        [runtimes],
    );

    const availableCount = runtimes.filter((item) => item.status === "available").length;
    const configuredCount = runtimes.filter((item) => item.configured).length;

    return (
        <AdminPageFrame
            title="Agent 运行时"
            description="管理可选执行 Agent：启用状态、绑定渠道、默认模型与允许模型范围；画布「执行 Agent」选项由这里的配置驱动"
            actions={
                <Button icon={<RefreshCw className="size-4" />} loading={refreshing} disabled={loading || savingKey !== ""} onClick={() => void load(false)}>
                    刷新清单
                </Button>
            }
            scroll
        >
            <div className="admin-settings-stack">
                <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-xs" style={{ color: "var(--admin-text)" }}>
                        共 {runtimes.length} 个执行 Agent
                    </strong>
                    <AdminStatusBadge label={`${availableCount} 个可用`} tone={availableCount > 0 ? "success" : "neutral"} />
                    <AdminStatusBadge label={`${configuredCount} 个已配置`} tone="neutral" />
                    <span className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                        改动即时保存；清单里列出的候选即使还没接入生产路径也保留可见。
                    </span>
                </div>

                {loadError ? (
                    <div className="flex items-start gap-2 text-xs" role="alert" style={{ color: "var(--admin-status-error)" }}>
                        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                        <span>{loadError}</span>
                    </div>
                ) : null}

                {loading ? (
                    <section className="admin-settings-section">
                        <div className="admin-settings-section-content">
                            <p className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                                正在读取 Agent 运行时清单…
                            </p>
                        </div>
                    </section>
                ) : null}

                {!loading && runtimes.length === 0 && !loadError ? (
                    <section className="admin-settings-section">
                        <div className="admin-settings-section-content">
                            <p className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                                后端没有返回任何执行 Agent。
                            </p>
                        </div>
                    </section>
                ) : null}

                {groups.map((group) =>
                    group.runtimes.length ? (
                        <SettingsSectionCard
                            key={group.id}
                            icon={group.icon}
                            title={group.title}
                            description={group.description}
                            status={<AdminStatusBadge label={`${group.runtimes.filter((item) => item.status === "available").length} / ${group.runtimes.length} 可用`} tone="neutral" />}
                        >
                            <div className="flex flex-col gap-3">
                                {group.runtimes.map((runtime) => (
                                    <AgentRuntimeCard key={runtime.key} runtime={runtime} channels={channels} saving={savingKey === runtime.key} onSave={save} />
                                ))}
                            </div>
                        </SettingsSectionCard>
                    ) : null,
                )}
            </div>
        </AdminPageFrame>
    );
}
