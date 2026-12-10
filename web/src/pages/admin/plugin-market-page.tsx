import { useCallback, useEffect, useMemo, useState } from "react";
import { App, Button } from "antd";
import { AlertTriangle, RefreshCw } from "lucide-react";

import { DEPLOY_MODULES, DEPLOY_PLUGIN_TREE } from "@/lib/deploy-modules.generated";
import { cn } from "@/lib/utils";
import { getAdminFeatureAvailability, updateAdminFeatureAvailability } from "@/services/api/auth";
import { useUserStore, type FeatureAvailability } from "@/stores/use-user-store";
import { AdminPageFrame } from "./components/admin-shell";
import { AdminStatusBadge } from "./components/admin-ui";
import { PluginMarketDrawer } from "./components/plugin-market-drawer";
import { PluginMarketTree, pluginRuntimeFlags, type PluginTreeCapability, type PluginTreeNode } from "./components/plugin-market-tree";

/**
 * 插件市场（/admin/plugin-market）：部署插件的依赖树 + 运行期热开关。
 *
 * 它管的是**部署插件**（域清单 + 依赖树），与后台已有的两个页面不是同一件事：
 *   - 「插件管理」（/admin/plugins）：运行期插件注册表（协议插件、上传插件）；
 *   - 「功能开放」（/admin/settings/features）：逐项功能开关。
 * 市场按插件分组，但开关写的仍是功能开放那一批 flag —— 只有一套开关来源（D-05）。
 *
 * 数据来自 03-01 落进生成物的两件事实：树结构（DEPLOY_PLUGIN_TREE）与本档位装载位（DEPLOY_MODULES）。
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

    const nodes = DEPLOY_PLUGIN_TREE.nodes;
    const byId = useMemo(() => new Map<string, PluginTreeNode>(nodes.map((node) => [node.id, node])), [nodes]);
    const selected = selectedId ? (byId.get(selectedId) ?? null) : null;
    // 档位模块表里只有业务插件（kind: feature）：核心插件随部署常驻，不占档位模块位。
    const modules: Readonly<Record<string, boolean>> = DEPLOY_MODULES;
    const moduleCount = Object.keys(modules).length;
    const loadedCount = Object.values(modules).filter(Boolean).length;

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

                <PluginMarketTree nodes={nodes} modules={DEPLOY_MODULES} features={features} selectedId={selectedId} onSelect={(node) => setSelectedId(node.id)} onTogglePlugin={togglePlugin} savingId={savingId} />
            </div>

            <PluginMarketDrawer node={selected} nodes={nodes} modules={DEPLOY_MODULES} features={features} open={Boolean(selected)} onClose={() => setSelectedId("")} onToggleCapability={toggleCapability} savingId={savingId} />
        </AdminPageFrame>
    );
}
