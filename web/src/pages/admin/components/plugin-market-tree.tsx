import { AlertTriangle, ChevronDown, ChevronRight, CornerDownRight, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";

import { DEPLOY_MODULES, DEPLOY_PLUGIN_TREE } from "@/lib/deploy-modules.generated";
import { Switch } from "@/pages/admin/ui/controls";
import { defaultFeatureAvailability, type FeatureAvailability } from "@/stores/use-user-store";
import { AdminStatusBadge, type AdminStatusTone } from "./admin-ui";

/**
 * 插件市场的树视图：节点 = 插件，能力是节点内的条目，依赖边是节点之间的关系。
 *
 * 事实只有一处（03-01 落地）：
 *   - 树结构（节点 / 能力条目 / 依赖边）= 生成物 DEPLOY_PLUGIN_TREE；
 *   - 「本档位是否装载」= 同文件的 DEPLOY_MODULES（键 = 插件 id）。
 * 组件**不自己再算一遍依赖**，也不从别处取能力 → 开关的映射：那会变成第二份事实源。
 *
 * 节点状态沿用功能开放面板的既有词汇（见 feature-availability-panel.tsx 的 rowState）：
 *   - notLoaded：本档位未装载（装配位为 false）——不摆开关，不可点；
 *   - assembly：装配型插件（没有运行期开关），随档位装载；
 *   - partial：依赖未满足（面板里「依赖没满足」是 partial，不是 blocked）；
 *   - on：已装配且可开关，开关位置由徽标说明。
 */
export type PluginTreeCapability = {
    readonly id: string;
    /** 绑定的运行期开关 key；没有就是装配型能力（只随档位装载）。 */
    readonly feature?: string;
};

export type PluginTreeNode = {
    readonly id: string;
    readonly kind: string;
    readonly name: string;
    readonly capabilities: readonly PluginTreeCapability[];
    readonly dependencies: readonly string[];
};

/** 节点状态：与功能开放面板同一套词汇，不另造。 */
export type PluginNodeState = "on" | "partial" | "notLoaded" | "assembly";

/** 运行期开关 key：features 里布尔的那部分（homeHallMode 是枚举，不是开关）。 */
export type RuntimeFlagKey = Exclude<
    {
        [K in keyof FeatureAvailability]: FeatureAvailability[K] extends boolean ? K : never;
    }[keyof FeatureAvailability],
    undefined
>;

/** 能力条目里的 feature 是不是一个运行期开关。判据取自 store 的默认值，不是手抄的名单。 */
export function isRuntimeFlag(value: string | undefined): value is RuntimeFlagKey {
    return typeof value === "string" && typeof defaultFeatureAvailability[value as keyof FeatureAvailability] === "boolean";
}

/** 插件提供的运行期开关（能力条目里带 feature 的那些）。 */
export function pluginRuntimeFlags(node: PluginTreeNode): RuntimeFlagKey[] {
    return node.capabilities.map((capability) => capability.feature).filter(isRuntimeFlag);
}

/** 插件是否「全开」：它提供的每个运行期开关都开着（装配型插件没有开关，视为满足）。 */
export function pluginFullyEnabled(node: PluginTreeNode, features: FeatureAvailability): boolean {
    const flags = pluginRuntimeFlags(node);
    if (!flags.length) return true;
    return flags.every((flag) => features[flag]);
}

/** 节点状态：装配位 → 依赖是否满足 → 可开关。 */
export function pluginNodeState(node: PluginTreeNode, byId: Map<string, PluginTreeNode>, modules: Readonly<Record<string, boolean>>, features: FeatureAvailability): PluginNodeState {
    // 核心插件（kind: core-plugin）随部署常驻：它不占档位模块位，所以不在档位模块表里——
    // 那不是「本档位未装载」。它的可切换性在运行期（每个执行体各自的启用配置）。
    if (node.kind !== "core-plugin" && !modules[node.id]) return "notLoaded";
    if (!pluginRuntimeFlags(node).length) return "assembly";
    for (const dependencyId of node.dependencies) {
        const dependency = byId.get(dependencyId);
        if (!dependency) continue;
        if (!modules[dependency.id]) return "partial";
        if (!pluginFullyEnabled(dependency, features)) return "partial";
    }
    return "on";
}

/** 节点的唯一状态标记（面板里「已开放 / 缺少依赖 / 本档位未装载 / 已关闭」那套词）。 */
export function pluginStateBadge(node: PluginTreeNode, state: PluginNodeState, features: FeatureAvailability): { label: string; tone: AdminStatusTone } {
    if (state === "notLoaded") return { label: "本档位未装载", tone: "neutral" };
    // 核心插件随部署常驻、不占档位模块位：不能说成「随档位装载」——
    // 那会引导管理员去改档位档案，而那条路会直接构建失败（登记核心插件 = 未知模块 key）。
    if (state === "assembly") return { label: node.kind === "core-plugin" ? "随部署常驻" : "随档位装载", tone: "neutral" };
    if (state === "partial") return { label: "缺少依赖", tone: "warning" };
    const flags = pluginRuntimeFlags(node);
    const opened = flags.filter((flag) => features[flag]).length;
    if (opened === flags.length) return { label: "已开放", tone: "success" };
    if (opened === 0) return { label: "已关闭", tone: "neutral" };
    return { label: "部分开放", tone: "neutral" };
}

/** 树的根：没有被任何插件依赖的那些节点。 */
export function pluginTreeRoots(nodes: readonly PluginTreeNode[]): PluginTreeNode[] {
    const depended = new Set(nodes.flatMap((node) => node.dependencies));
    return nodes.filter((node) => !depended.has(node.id));
}

const KIND_LABELS: Record<string, string> = { feature: "业务插件", "core-plugin": "核心插件" };

/** 层级缩进：宽屏缩进画依赖连线，窄屏收成扁平列表（依赖信息仍在行内，不丢）。 */
const INDENT_CLASSES = ["", "sm:ml-6", "sm:ml-12"];

/**
 * 一个候选执行体在市场树里的读模型：编译期事实（生成物里的候选清单）与运行期状态
 * （既有执行体清单）由页面合成，树组件只负责渲染。
 */
export type ExecutionBodyRow = {
    key: string;
    displayName: string;
    /** 内置执行体 / 适配 CLI。 */
    type: string;
    /** ready = 已接入生产路径；pending = 候选，适配器尚未接入。 */
    integration: string;
    /** 运行期状态标签（既有 6 态闭集里的标签，不新造状态）。 */
    label: string;
    tone: "success" | "warning" | "neutral" | "info" | "error";
    /** 还差什么（既有 runtimeState 的 blockers）。 */
    blockers: string[];
    /** 下一步提示。 */
    next: string;
    /** 当前默认执行体（默认值的唯一来源是生成物里的 defaultExecutionBody）。 */
    isDefault: boolean;
    /** 运行期状态读到了吗（false = 清单读取失败：状态未知，不等于「不可用」）。 */
    statusKnown: boolean;
};

export function PluginMarketTree({
    nodes = DEPLOY_PLUGIN_TREE.nodes,
    modules = DEPLOY_MODULES,
    features,
    selectedId,
    onSelect,
    onTogglePlugin,
    savingId,
    executionBodies,
    runtimeError,
    onRetryRuntime,
}: {
    nodes?: readonly PluginTreeNode[];
    modules?: Readonly<Record<string, boolean>>;
    features: FeatureAvailability;
    selectedId?: string;
    onSelect?: (node: PluginTreeNode) => void;
    /** 插件总开关：一次改掉该插件提供的全部能力开关（含嵌套子行那种）。 */
    onTogglePlugin?: (node: PluginTreeNode, enabled: boolean) => void;
    savingId?: string;
    /** 候选执行体（页面合成：生成物的候选清单 + 运行期状态）。 */
    executionBodies?: readonly ExecutionBodyRow[];
    /** 执行体清单读取失败：显示「读取失败」+ 重试，不显示成「不可用」。 */
    runtimeError?: string;
    onRetryRuntime?: () => void;
}) {
    const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
    const roots = useMemo(() => pluginTreeRoots(nodes), [nodes]);
    // 候选执行体挂在核心插件节点下（核心插件随部署常驻，不占档位模块位）。
    const corePluginId = useMemo(() => nodes.find((node) => node.kind === "core-plugin")?.id, [nodes]);

    return (
        <ul className="flex flex-col gap-1" aria-label="部署插件依赖树">
            {roots.map((root) => (
                <PluginTreeBranch
                    key={root.id}
                    node={root}
                    depth={0}
                    byId={byId}
                    modules={modules}
                    features={features}
                    selectedId={selectedId}
                    onSelect={onSelect}
                    onTogglePlugin={onTogglePlugin}
                    savingId={savingId}
                    executionBodies={root.id === corePluginId ? executionBodies : undefined}
                    runtimeError={root.id === corePluginId ? runtimeError : undefined}
                    onRetryRuntime={onRetryRuntime}
                />
            ))}
        </ul>
    );
}

function PluginTreeBranch({
    node,
    depth,
    byId,
    modules,
    features,
    selectedId,
    onSelect,
    onTogglePlugin,
    savingId,
    executionBodies,
    runtimeError,
    onRetryRuntime,
}: {
    node: PluginTreeNode;
    depth: number;
    byId: Map<string, PluginTreeNode>;
    modules: Readonly<Record<string, boolean>>;
    features: FeatureAvailability;
    selectedId?: string;
    onSelect?: (node: PluginTreeNode) => void;
    onTogglePlugin?: (node: PluginTreeNode, enabled: boolean) => void;
    savingId?: string;
    executionBodies?: readonly ExecutionBodyRow[];
    runtimeError?: string;
    onRetryRuntime?: () => void;
}) {
    const [expanded, setExpanded] = useState(true);
    const state = pluginNodeState(node, byId, modules, features);
    const badge = pluginStateBadge(node, state, features);
    const flags = pluginRuntimeFlags(node);
    // 开关只在「这一行真的能改」时才摆：本档位未装载 / 装配型插件改了也不生效，
    // 摆一个点不动的开关只会让人反复试。
    const switchable = state !== "notLoaded" && flags.length > 0;
    const enabled = switchable && flags.every((flag) => features[flag]);
    const children = node.dependencies.map((id) => byId.get(id)).filter((item): item is PluginTreeNode => Boolean(item));
    const selected = selectedId === node.id;
    const defaultBody = executionBodies?.find((row) => row.isDefault);

    return (
        <li className="flex flex-col">
            <div className="flex items-start gap-2 rounded-md px-2 py-1.5" style={selected ? { background: "var(--admin-row-hover)" } : undefined}>
                {children.length || executionBodies?.length ? (
                    <button type="button" className="mt-0.5 shrink-0 text-[var(--admin-text-muted)]" aria-expanded={expanded} aria-label={`${node.name} 的依赖`} onClick={() => setExpanded((value) => !value)}>
                        {expanded ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
                    </button>
                ) : (
                    <span className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                )}
                <button type="button" className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left" onClick={() => onSelect?.(node)} aria-label={`${node.name}：查看说明与依赖`}>
                    <span className="flex min-w-0 items-center gap-2">
                        {depth > 0 ? <CornerDownRight className="size-3.5 shrink-0 text-[var(--admin-text-muted)]" aria-hidden="true" /> : null}
                        <strong className="truncate text-sm">{node.name}</strong>
                        <span className="shrink-0 text-xs text-[var(--admin-text-muted)]">{KIND_LABELS[node.kind] ?? node.kind}</span>
                    </span>
                    {depth > 0 ? <span className="text-xs text-[var(--admin-text-muted)]">依赖</span> : null}
                    {/* 折叠时依赖信息仍留在行内：窄屏退化成列表也不丢依赖。 */}
                    {!expanded && children.length ? <span className="truncate text-xs text-[var(--admin-text-secondary)]">依赖 {children.map((child) => child.name).join("、")}</span> : null}
                    {/* 候选执行体的摘要同样留在行内：折叠时也看得见有几个、默认是谁。 */}
                    {!expanded && executionBodies?.length ? (
                        <span className="truncate text-xs text-[var(--admin-text-secondary)]">
                            {executionBodies.length} 个候选执行体，当前默认 {defaultBody?.displayName ?? "未指定"}
                        </span>
                    ) : null}
                </button>
                <div className="flex shrink-0 items-center gap-2">
                    <AdminStatusBadge label={badge.label} tone={badge.tone} />
                    {switchable ? <Switch checked={enabled} loading={savingId === node.id} disabled={Boolean(savingId)} onChange={(checked) => onTogglePlugin?.(node, checked)} aria-label={`${node.name} 的全部能力总开关`} /> : null}
                </div>
            </div>
            {expanded && executionBodies?.length ? <ExecutionBodyGroup rows={executionBodies} runtimeError={runtimeError} onRetry={onRetryRuntime} /> : null}
            {expanded && children.length ? (
                <ul className="mt-1 ml-2 flex flex-col gap-1 border-l pl-3" style={{ borderColor: "var(--admin-border)" }}>
                    {children.map((child) => (
                        <PluginTreeBranch key={child.id} node={child} depth={depth + 1} byId={byId} modules={modules} features={features} selectedId={selectedId} onSelect={onSelect} onTogglePlugin={onTogglePlugin} savingId={savingId} />
                    ))}
                </ul>
            ) : null}
        </li>
    );
}

/**
 * 候选执行体分组：市场页**只读**——展示接入态、可用性与「还差什么」，
 * 配置入口只有既有执行体管理页那一个（同一个配置不出现两个入口）。
 */
function ExecutionBodyGroup({ rows, runtimeError, onRetry }: { rows: readonly ExecutionBodyRow[]; runtimeError?: string; onRetry?: () => void }) {
    const defaultBody = rows.find((row) => row.isDefault);
    return (
        <div className="mt-1 ml-2 flex flex-col gap-1.5 border-l pl-3" style={{ borderColor: "var(--admin-border)" }}>
            <p className="text-xs text-[var(--admin-text-secondary)]">当前默认：{defaultBody ? `${defaultBody.displayName}（${defaultBody.key}）` : "未指定"}</p>
            {runtimeError ? (
                <div className="flex items-center gap-2 text-xs" role="alert" style={{ color: "var(--admin-status-error)" }}>
                    <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>读取失败：执行体状态读不到（读不到不等于不可用）。</span>
                    {onRetry ? (
                        <button type="button" className="admin-icon-button shrink-0" aria-label="重新读取执行体状态" onClick={onRetry}>
                            <RefreshCw className="size-3.5" aria-hidden="true" />
                        </button>
                    ) : null}
                </div>
            ) : null}
            <ul className="flex flex-col gap-1.5">
                {rows.map((row) => (
                    <li key={row.key} className="flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-sm">{row.displayName}</strong>
                            {row.isDefault ? <span className="text-xs text-[var(--admin-text-secondary)]">当前默认</span> : null}
                            {row.statusKnown ? <AdminStatusBadge label={row.label} tone={row.tone} /> : null}
                        </div>
                        <span className="text-xs text-[var(--admin-text-muted)]">
                            {row.type === "builtin" ? "内置执行体" : "适配 CLI"} · {row.integration === "ready" ? "已接入生产路径" : "候选，适配器尚未接入"}
                        </span>
                        {row.blockers.length ? <span className="text-xs text-[var(--admin-text-secondary)]">还差什么：{row.blockers.join("、")}</span> : null}
                        {row.next ? <span className="text-xs text-[var(--admin-text-secondary)]">下一步：{row.next}</span> : null}
                    </li>
                ))}
            </ul>
            <Link to="/admin/agent-runtimes" className="text-xs" style={{ color: "var(--admin-accent)" }}>
                在「Agent 运行时」页配置执行体
            </Link>
        </div>
    );
}
