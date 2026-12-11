import { ChevronDown, ChevronRight, CornerDownRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";

import { DEPLOY_MODULES, DEPLOY_PLUGIN_TREE } from "@/lib/deploy-modules.generated";
import { Switch } from "@/pages/admin/ui/controls";
import { defaultFeatureAvailability, type FeatureAvailability } from "@/stores/use-user-store";
import { AdminStatusBadge, type AdminStatusTone } from "./admin-ui";
import { featureTitleByKey } from "./feature-availability-panel";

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

/**
 * 依赖树的建法：**前置（基石）在上，被依赖的（应用插件）缩进在下**。
 *
 * 依赖边的语义是「A 依赖 B 提供的某些能力」⇒ B 是基石，A 是建立在 B 之上的应用插件。
 * 方向与「功能开放」页的依赖树同向（那边也是前置在上、被依赖的缩进在下）——
 * 两页画同一条边时方向必须一致，否则管理员在两页之间来回看会得到相反的结论。
 *
 * 一个插件可能依赖多个前置，但树里一个节点只能有一个父：
 * 优先选「被更多插件依赖」的那个前置当父（共享前置上升为父），
 * 其余前置由 extraRequired 标出来（行内「也需 X」），与功能开放页同一套做法。
 */
export type PluginTreeLink = {
    node: PluginTreeNode;
    /** 没被承载在父节点上的其余前置（行内标「也需 X」）。 */
    extraRequired: string[];
};

export function buildPluginTree(nodes: readonly PluginTreeNode[]): {
    roots: PluginTreeLink[];
    childrenOf: Map<string, PluginTreeLink[]>;
} {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    // 每个前置被多少插件依赖 ⇒ 谁是「共享前置」。
    const dependentCount = new Map<string, number>();
    for (const node of nodes) {
        for (const dependency of node.dependencies) {
            dependentCount.set(dependency, (dependentCount.get(dependency) ?? 0) + 1);
        }
    }
    // 挑父：被依赖得最多的那个前置优先；并列时按 dependencies 里的先后。
    const parentOf = new Map<string, string>();
    const extraRequiredOf = new Map<string, string[]>();
    for (const node of nodes) {
        const prerequisites = node.dependencies.filter((id) => byId.has(id));
        if (!prerequisites.length) continue;
        const parent = [...prerequisites].sort((a, b) => (dependentCount.get(b) ?? 0) - (dependentCount.get(a) ?? 0) || node.dependencies.indexOf(a) - node.dependencies.indexOf(b))[0];
        parentOf.set(node.id, parent);
        const extra = prerequisites.filter((id) => id !== parent);
        if (extra.length) extraRequiredOf.set(node.id, extra);
    }
    const childrenOf = new Map<string, PluginTreeLink[]>();
    for (const node of nodes) {
        const parent = parentOf.get(node.id);
        if (!parent) continue;
        const link: PluginTreeLink = { node, extraRequired: (extraRequiredOf.get(node.id) ?? []).map((id) => byId.get(id)?.name ?? id) };
        childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), link]);
    }
    const roots = nodes.filter((node) => !parentOf.has(node.id)).map((node) => ({ node, extraRequired: [] }));
    return { roots, childrenOf };
}

const KIND_LABELS: Record<string, string> = { feature: "业务插件", "core-plugin": "核心插件" };

/**
 * 一个候选执行体在市场树里的读模型：编译期事实（生成物里的候选清单）与运行期状态
 * （既有执行体清单）由页面合成，树组件只负责渲染。
 */
/**
 * 市场树里「Agent 执行体」这一组的读模型：**只带市场页要显示的事实**。
 *
 * 边界（03-R3）：逐个执行体的「还差什么 / 下一步」是 Agent 运行时页的正文，
 * 市场页不复制那份表格（同一配置不出现两个入口）；市场页只回答
 * 「默认执行体是谁 / 这一组怎么去配置」。候选清单本身仍来自生成物。
 */
export type ExecutionBodyRow = {
    key: string;
    displayName: string;
    /** 内置执行体 / 适配 CLI。 */
    type: string;
    /** ready = 已接入生产路径；pending = 候选，适配器尚未接入。 */
    integration: string;
    /** 当前默认执行体（默认值的唯一来源是生成物里的 defaultExecutionBody）。 */
    isDefault: boolean;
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
}: {
    nodes?: readonly PluginTreeNode[];
    modules?: Readonly<Record<string, boolean>>;
    features: FeatureAvailability;
    selectedId?: string;
    onSelect?: (node: PluginTreeNode) => void;
    /** 插件总开关：一次改掉该插件提供的全部能力开关（含嵌套子行那种）。 */
    onTogglePlugin?: (node: PluginTreeNode, enabled: boolean) => void;
    savingId?: string;
    /** 候选执行体（页面合成：生成物的候选清单 + 默认执行体）。 */
    executionBodies?: readonly ExecutionBodyRow[];
}) {
    const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
    const { roots, childrenOf } = useMemo(() => buildPluginTree(nodes), [nodes]);
    // 候选执行体挂在核心插件节点下（核心插件随部署常驻，不占档位模块位）。
    const corePluginId = useMemo(() => nodes.find((node) => node.kind === "core-plugin")?.id, [nodes]);

    return (
        <ul className="flex flex-col" aria-label="部署插件依赖树">
            {roots.map((root) => (
                <PluginTreeBranch
                    key={root.node.id}
                    node={root.node}
                    extraRequired={root.extraRequired}
                    depth={0}
                    byId={byId}
                    childrenOf={childrenOf}
                    modules={modules}
                    features={features}
                    selectedId={selectedId}
                    onSelect={onSelect}
                    onTogglePlugin={onTogglePlugin}
                    savingId={savingId}
                    executionBodies={root.node.id === corePluginId ? executionBodies : undefined}
                />
            ))}
        </ul>
    );
}

function PluginTreeBranch({
    node,
    extraRequired,
    depth,
    byId,
    childrenOf,
    modules,
    features,
    selectedId,
    onSelect,
    onTogglePlugin,
    savingId,
    executionBodies,
}: {
    node: PluginTreeNode;
    /** 没被承载在父节点上的其余前置（行内标「也需 X」）。 */
    extraRequired: string[];
    depth: number;
    byId: Map<string, PluginTreeNode>;
    childrenOf: Map<string, PluginTreeLink[]>;
    modules: Readonly<Record<string, boolean>>;
    features: FeatureAvailability;
    selectedId?: string;
    onSelect?: (node: PluginTreeNode) => void;
    onTogglePlugin?: (node: PluginTreeNode, enabled: boolean) => void;
    savingId?: string;
    executionBodies?: readonly ExecutionBodyRow[];
}) {
    const [expanded, setExpanded] = useState(true);
    const state = pluginNodeState(node, byId, modules, features);
    const badge = pluginStateBadge(node, state, features);
    const flags = pluginRuntimeFlags(node);
    // 开关只在「这一行真的能改」时才摆：本档位未装载 / 装配型插件改了也不生效，
    // 摆一个点不动的开关只会让人反复试。
    const switchable = state !== "notLoaded" && flags.length > 0;
    const enabled = switchable && flags.every((flag) => features[flag]);
    // 子节点 = 依赖我的插件（我在树上是它们的基石）。
    const children = childrenOf.get(node.id) ?? [];
    const selected = selectedId === node.id;
    const defaultBody = executionBodies?.find((row) => row.isDefault);
    // 这个插件在「功能开放」里对应哪几项能力（那边的行标题是开关文案的事实源）。
    const capabilityTitles = node.capabilities.map((capability) => (capability.feature ? featureTitleByKey.get(capability.feature) : undefined)).filter((title): title is string => Boolean(title));

    return (
        <li className="flex flex-col">
            {/* 行骨架照管理台表格：1px 发丝线分隔、40px 行高、状态徽标紧邻标签。 */}
            <div className="flex min-h-10 items-center gap-2 border-b border-[var(--admin-row-border)] px-3 py-1.5 transition-colors hover:bg-[var(--admin-row-hover)]" style={selected ? { background: "var(--admin-row-hover)" } : undefined}>
                {children.length || executionBodies?.length ? (
                    <button type="button" className="shrink-0 text-[var(--admin-text-muted)]" aria-expanded={expanded} aria-label={`${node.name} 的依赖`} onClick={() => setExpanded((value) => !value)}>
                        {expanded ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
                    </button>
                ) : (
                    <span className="size-4 shrink-0" aria-hidden="true" />
                )}
                <button type="button" className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left" onClick={() => onSelect?.(node)} aria-label={`${node.name}：查看说明与依赖`}>
                    <span className="flex min-w-0 items-center gap-2">
                        {depth > 0 ? <CornerDownRight className="size-3.5 shrink-0 text-[var(--admin-text-muted)]" aria-hidden="true" /> : null}
                        <strong className="truncate text-sm">{node.name}</strong>
                        {/* 类型只在「与默认不同」时标出：核心插件与业务插件的差别在行为上真实存在
                            （随部署常驻 vs 随档位装载），逐行都写一遍「业务插件」只是重复噪声。 */}
                        {node.kind !== "feature" ? <span className="shrink-0 text-xs text-[var(--admin-text-muted)]">{KIND_LABELS[node.kind] ?? node.kind}</span> : null}
                        {/* 多个前置时，其余前置在行内标出（与功能开放页同一套做法）。 */}
                        {extraRequired.length ? <span className="shrink-0 text-xs text-[var(--admin-text-muted)]">也需 {extraRequired.join("、")}</span> : null}
                    </span>
                    {/* 次级行 = 这个插件在「功能开放」里对应哪几项能力（那边是开关文案的事实源）。
                        两页用同一套叫法，管理员才知道两处说的是不是同一件事。 */}
                    {capabilityTitles.length ? <span className="truncate text-xs text-[var(--admin-text-muted)]">{capabilityTitles.join("、")}</span> : null}
                    {/* 折叠时依赖信息仍留在行内：窄屏退化成列表也不丢依赖。
                        措辞与树的方向一致：这一行是基石，缩进在下面的是依赖它的插件。 */}
                    {!expanded && children.length ? <span className="truncate text-xs text-[var(--admin-text-secondary)]">被 {children.map((child) => child.node.name).join("、")} 依赖</span> : null}
                    {/* 折叠时执行体摘要仍留在行内。 */}
                    {!expanded && executionBodies?.length ? (
                        <span className="truncate text-xs text-[var(--admin-text-secondary)]">
                            {executionBodies.length} 个候选执行体，当前默认 {defaultBody?.displayName ?? "未指定"}
                        </span>
                    ) : null}
                </button>
                {/* 徽标紧邻标签（不再推到屏幕最右缘），状态与开关成组。 */}
                <div className="flex shrink-0 items-center gap-2">
                    <AdminStatusBadge label={badge.label} tone={badge.tone} />
                    {switchable ? <Switch checked={enabled} loading={savingId === node.id} disabled={Boolean(savingId)} onChange={(checked) => onTogglePlugin?.(node, checked)} aria-label={`${node.name} 的全部能力总开关`} /> : null}
                </div>
            </div>
            {expanded && executionBodies?.length ? <ExecutionBodyGroup rows={executionBodies} /> : null}
            {expanded && children.length ? (
                <ul className="ml-2 flex flex-col border-l border-[var(--admin-border)] pl-3" style={{ borderColor: "var(--admin-border)" }}>
                    {children.map((child) => (
                        <PluginTreeBranch
                            key={child.node.id}
                            node={child.node}
                            extraRequired={child.extraRequired}
                            depth={depth + 1}
                            byId={byId}
                            childrenOf={childrenOf}
                            modules={modules}
                            features={features}
                            selectedId={selectedId}
                            onSelect={onSelect}
                            onTogglePlugin={onTogglePlugin}
                            savingId={savingId}
                        />
                    ))}
                </ul>
            ) : null}
        </li>
    );
}

/**
 * 执行体分组：市场树里这一组 core plugin 的**摘要**，不是执行体表格的副本。
 *
 * 边界（03-R3）：逐个执行体的「还差什么 / 下一步」与启停配置是 Agent 运行时页的正文，
 * 市场页只回答三个问题——默认执行体是谁、有哪些候选可切换、去哪儿配置。
 * 这样三个页面各说各的：功能开放说能力、插件市场说插件、Agent 运行时说执行体。
 */
function ExecutionBodyGroup({ rows }: { rows: readonly ExecutionBodyRow[] }) {
    const defaultBody = rows.find((row) => row.isDefault);
    const readyCount = rows.filter((row) => row.integration === "ready").length;
    return (
        <div className="border-b border-[var(--admin-row-border)] px-3 py-2 pl-9">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--admin-text-secondary)]">
                <span>当前默认：{defaultBody ? `${defaultBody.displayName}（${defaultBody.key}）` : "未指定"}</span>
                <span className="text-[var(--admin-text-muted)]">·</span>
                {/* 候选名留在这里：意图基准 P5 说执行体是同一棵树上的 core plugin，
                    管理员在这里就该看得见「有哪些运行期核心可切」，但看不到它们的配置细节。 */}
                <span>
                    候选 {rows.map((row) => row.displayName).join("、")}（{readyCount} 个已接入生产路径）
                </span>
                {/* 配置入口只有既有执行体管理页那一个（同一配置不出现两个入口）。 */}
                <Link to="/admin/agent-runtimes" className="text-xs" style={{ color: "var(--admin-accent)" }}>
                    在「Agent 运行时」页配置执行体
                </Link>
            </div>
        </div>
    );
}
