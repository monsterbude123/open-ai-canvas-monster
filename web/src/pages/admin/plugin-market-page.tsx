import { useCallback, useEffect, useMemo, useState } from "react";
import { App, Button } from "antd";
import { AlertTriangle, RefreshCw } from "lucide-react";

import { agentRuntimeStatusMeta, type AgentRuntimeView } from "@/lib/agent-runtime";
import { DEPLOY_MODULES, DEPLOY_PLUGIN_TREE } from "@/lib/deploy-modules.generated";
import { cn } from "@/lib/utils";
import { loadAgentRuntimes } from "@/services/api/agent-runtime";
import { getAdminFeatureAvailability, updateAdminFeatureAvailability } from "@/services/api/auth";
import { useUserStore, type FeatureAvailability } from "@/stores/use-user-store";
import { runtimeState } from "./components/agent-runtime-card";
import { AdminPageFrame } from "./components/admin-shell";
import { AdminStatusBadge } from "./components/admin-ui";
import { PluginMarketDrawer } from "./components/plugin-market-drawer";
import { PluginMarketTree, pluginRuntimeFlags, type ExecutionBodyRow, type PluginTreeCapability, type PluginTreeNode } from "./components/plugin-market-tree";

/** 生成物里的候选执行体（编译期事实：候选清单的唯一来源）。 */
type ExecutionBodyCandidate = (typeof DEPLOY_PLUGIN_TREE.executionBodies)[number];

/**
 * 候选执行体与运行期状态合成成市场树里的行。
 *
 * join 规则写死（不留给实现者临场判断）：
 *   - 候选在运行期清单里没有对应项 → 显示既有 6 态里对应的那一态（CLI 型 → CLI 未安装，
 *     内置型 → 适配器未接入），不新造状态；
 *   - 运行期清单里有、但不在生成物的候选集合里 → 忽略（生成物是候选的唯一来源）；
 *   - 运行期清单读取失败（runtimes 为 null）→ 状态未知（statusKnown = false），
 *     页面显示「读取失败」+ 重试，不显示成「不可用」。
 */
export function buildExecutionBodyRows(candidates: readonly ExecutionBodyCandidate[], defaultKey: string, runtimes: AgentRuntimeView[] | null): ExecutionBodyRow[] {
    return candidates.map((candidate) => {
        const runtime = runtimes?.find((item) => item.key === candidate.key);
        if (!runtimes) {
            return { key: candidate.key, displayName: candidate.displayName, type: candidate.type, integration: candidate.integration, label: "", tone: "neutral", blockers: [], next: "", isDefault: candidate.key === defaultKey, statusKnown: false };
        }
        if (!runtime) {
            // 候选在运行期清单里没有这一项：沿用既有 6 态里对应的那一态。
            const meta = agentRuntimeStatusMeta(candidate.type === "cli" ? "cli_missing" : "not_integrated");
            return {
                key: candidate.key,
                displayName: candidate.displayName,
                type: candidate.type,
                integration: candidate.integration,
                label: meta.label,
                tone: meta.tone,
                blockers: ["运行期清单里没有这一项"],
                next: "",
                isDefault: candidate.key === defaultKey,
                statusKnown: true,
            };
        }
        // 判定在端、展示复用执行体管理页的 runtimeState（不在前端重算可用性）。
        const state = runtimeState(runtime);
        return {
            key: candidate.key,
            displayName: candidate.displayName,
            type: candidate.type,
            integration: candidate.integration,
            label: state.label,
            tone: state.tone,
            blockers: state.blockers,
            next: state.next,
            isDefault: candidate.key === defaultKey,
            statusKnown: true,
        };
    });
}

/**
 * 插件市场（/admin/plugin-market）：部署插件的依赖树 + 运行期热开关。
 *
 * 它管的是**部署插件**（域清单 + 依赖树），与后台已有的两个页面不是同一件事：
 *   - 「插件管理」（/admin/plugins）：运行期插件注册表（协议插件、上传插件）；
 *   - 「功能开放」（/admin/settings/features）：逐项功能开关。
 * 市场按插件分组，但开关写的仍是功能开放那一批 flag —— 只有一套开关来源（D-05）。
 *
 * 数据来自 03-01 落进生成物的两件事实：树结构（DEPLOY_PLUGIN_TREE）与本档位装载位（DEPLOY_MODULES）。
 * 执行体分组是**只读**的：候选与默认来自生成物（编译期），可用性来自既有执行体清单（运行期），
 * 配置入口仍然只有既有执行体管理页那一个。
 */
export default function PluginMarketPage() {
    const { message } = App.useApp();
    const features = useUserStore((state) => state.features);
    const setGlobalFeatures = useUserStore((state) => state.setFeatures);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [savingId, setSavingId] = useState("");
    const [selectedId, setSelectedId] = useState("");
    const [runtimes, setRuntimes] = useState<AgentRuntimeView[] | null>(null);
    const [runtimeError, setRuntimeError] = useState("");

    const nodes = DEPLOY_PLUGIN_TREE.nodes;
    const byId = useMemo(() => new Map<string, PluginTreeNode>(nodes.map((node) => [node.id, node])), [nodes]);
    const selected = selectedId ? (byId.get(selectedId) ?? null) : null;
    // 档位模块表里只有业务插件（kind: feature）：核心插件随部署常驻，不占档位模块位。
    const modules: Readonly<Record<string, boolean>> = DEPLOY_MODULES;
    const moduleCount = Object.keys(modules).length;
    const loadedCount = Object.values(modules).filter(Boolean).length;
    // 候选与默认来自生成物（默认执行体的唯一来源）；运行期状态来自既有执行体清单。
    const executionBodies = useMemo(() => buildExecutionBodyRows(DEPLOY_PLUGIN_TREE.executionBodies, DEPLOY_PLUGIN_TREE.defaultExecutionBody, runtimes), [runtimes]);

    /** 执行体清单：走既有共享读（会话级缓存，省一轮 CLI 版本探测）。 */
    const loadRuntimes = useCallback(async () => {
        setRuntimeError("");
        try {
            setRuntimes(await loadAgentRuntimes());
        } catch (cause) {
            setRuntimes(null);
            setRuntimeError(cause instanceof Error ? cause.message : "读取 Agent 运行时清单失败");
        }
    }, []);

    useEffect(() => {
        void loadRuntimes();
    }, [loadRuntimes]);

    const load = useCallback(
        async (initial = false) => {
            if (initial) setLoading(true);
            else setRefreshing(true);
            setLoadError("");
            try {
                const result = await getAdminFeatureAvailability();
                setGlobalFeatures(result.features);
            } catch (cause) {
                setLoadError(cause instanceof Error ? cause.message : "读取功能开放配置失败");
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [setGlobalFeatures],
    );

    useEffect(() => {
        void load(true);
    }, [load]);

    /** 写开关：一次 PATCH 落库 + 回写共享状态（前台入口当场消失，不必重新部署）。 */
    const applyFlags = async (ownerId: string, flags: Partial<FeatureAvailability>) => {
        setSavingId(ownerId);
        try {
            const result = await updateAdminFeatureAvailability(flags);
            // 服务端返回的状态必须与本次保存一致：不一致就不回写，界面会撒谎。
            const mismatched = Object.entries(flags).filter(([key, expected]) => result.features[key as keyof FeatureAvailability] !== expected);
            if (mismatched.length) throw new Error("服务端返回的功能状态与本次保存内容不一致，请重新读取后核对");
            setGlobalFeatures(result.features);
            message.success("已保存，前台立即生效");
        } catch (cause) {
            message.error(cause instanceof Error ? cause.message : "保存功能开放配置失败");
        } finally {
            setSavingId("");
        }
    };

    /** 插件总开关：一次改掉该插件提供的全部能力开关（含商品视频这种嵌套子行）。 */
    const togglePlugin = (node: PluginTreeNode, enabled: boolean) => {
        const flags = pluginRuntimeFlags(node);
        if (!flags.length) return;
        const patch: Partial<FeatureAvailability> = {};
        for (const flag of flags) patch[flag] = enabled;
        void applyFlags(node.id, patch);
    };

    /** 单个能力的开关：改的还是功能开放那一批 flag，不另立状态。 */
    const toggleCapability = (node: PluginTreeNode, capability: PluginTreeCapability, enabled: boolean) => {
        if (!capability.feature) return;
        void applyFlags(node.id, { [capability.feature]: enabled } as Partial<FeatureAvailability>);
    };

    return (
        <AdminPageFrame
            title="插件市场"
            description="部署插件（域清单 + 依赖树）：按插件看它提供什么能力、依赖谁，并在这里热开关"
            scroll
            actions={
                <div className="flex items-center gap-2">
                    <AdminStatusBadge label={`${loadedCount} / ${moduleCount} 个业务插件本档位已装载`} tone="neutral" />
                    <button type="button" className="admin-icon-button shrink-0" aria-label="刷新状态" disabled={loading || Boolean(savingId)} onClick={() => void load(false)}>
                        <RefreshCw className={cn("size-4", refreshing && "animate-spin")} aria-hidden="true" />
                    </button>
                </div>
            }
        >
            <div className="flex flex-col gap-3">
                <p className="text-xs leading-relaxed text-[var(--admin-text-secondary)]">
                    这里管的是<strong className="text-[var(--admin-text)]">部署插件</strong>（域清单 + 依赖树）。它与「插件管理」（运行期插件注册表）、「功能开放」（逐项功能开关）不是同一件事：市场按插件分组，开关写的仍是功能开放那一批 flag，只有
                    一处开关状态。
                </p>

                {loadError ? (
                    <div className="flex items-start gap-2 text-xs" role="alert" style={{ color: "var(--admin-status-error)" }}>
                        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                        <span>{loadError}</span>
                        <Button size="small" onClick={() => void load(true)}>
                            重新读取
                        </Button>
                    </div>
                ) : null}

                {loading ? (
                    <p className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                        正在读取当前功能状态…
                    </p>
                ) : null}

                <PluginMarketTree
                    nodes={nodes}
                    modules={DEPLOY_MODULES}
                    features={features}
                    selectedId={selectedId}
                    onSelect={(node) => setSelectedId(node.id)}
                    onTogglePlugin={togglePlugin}
                    savingId={savingId}
                    executionBodies={executionBodies}
                    runtimeError={runtimeError}
                    onRetryRuntime={() => void loadRuntimes()}
                />
            </div>

            <PluginMarketDrawer node={selected} nodes={nodes} modules={DEPLOY_MODULES} features={features} open={Boolean(selected)} onClose={() => setSelectedId("")} onToggleCapability={toggleCapability} savingId={savingId} />
        </AdminPageFrame>
    );
}
