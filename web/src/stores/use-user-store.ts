import { create } from "zustand";

import { DEFAULT_DRAWING_ENGINE, type CanvasDrawingEngineSetting } from "@/lib/canvas/canvas-drawing-engine";
import { defaultWidgetAvailability, type WidgetAvailability, type PartialWidgetAvailability } from "@/lib/widget-registry";
import type { PublicUserGroup } from "@/services/api/user-groups";

export type LocalUser = {
    id: string;
    username: string;
    email?: string;
    phone?: string;
    emailVerifiedAt?: string;
    phoneVerifiedAt?: string;
    displayName: string;
    avatarUrl?: string;
    avatarMode?: "custom" | "default" | "";
    avatarPreset?: string;
    identityProvider?: string;
    identityId?: string;
    identityUsername?: string;
    role: "admin" | "user";
    status: "active" | "disabled";
    userGroup?: string;
    lastLoginAt?: string;
    createdAt?: string;
    updatedAt?: string;
};

export type RuntimeLimits = {
    activeTaskLimit: number;
    resourceUploadMB: number;
    recycleBinRetentionDays?: number;
};

export type FeatureAvailability = {
    welcomeEnabled: boolean;
    shortDramaEnabled: boolean;
    taskCenterEnabled: boolean;
    creditsEnabled: boolean;
    teamsEnabled: boolean;
    customChannelsEnabled: boolean;
    frontendModelsEnabled: boolean;
    pluginCenterEnabled: boolean;
    systemPluginsVisibleToUsers: boolean;
    inspirationSourcesVisible: boolean;
    imageWorkbenchEnabled: boolean;
    videoWorkbenchEnabled: boolean;
    ecommerceEnabled: boolean;
    ecommerceVideoEnabled: boolean;
    configured?: boolean;
    updatedBy?: string;
    updatedAt?: string;
};

export const defaultFeatureAvailability: FeatureAvailability = {
    welcomeEnabled: true,
    shortDramaEnabled: true,
    taskCenterEnabled: true,
    creditsEnabled: true,
    teamsEnabled: false,
    customChannelsEnabled: true,
    frontendModelsEnabled: false,
    pluginCenterEnabled: true,
    systemPluginsVisibleToUsers: true,
    inspirationSourcesVisible: true,
    imageWorkbenchEnabled: false,
    videoWorkbenchEnabled: false,
    ecommerceEnabled: false,
    ecommerceVideoEnabled: false,
};

type UserStore = {
    hydrated: boolean;
    user: LocalUser | null;
    runtimeLimits: RuntimeLimits;
    drawingEngine: CanvasDrawingEngineSetting;
    features: FeatureAvailability;
    /** 挂件显隐（/features 的 widgets 投影）；键与值见 @/lib/widget-registry。 */
    widgets: WidgetAvailability;
    referralAvailable: boolean;
    /** 当前账号分组的展示信息（徽章、折扣）；由会话接口下发。 */
    userGroup: PublicUserGroup | null;
    setUser: (user: LocalUser | null) => void;
    setRuntimeLimits: (limits?: RuntimeLimits) => void;
    setDrawingEngine: (setting?: CanvasDrawingEngineSetting) => void;
    setFeatures: (features?: FeatureAvailability, widgets?: PartialWidgetAvailability) => void;
    setReferralAvailable: (available?: boolean) => void;
    setUserGroup: (group?: PublicUserGroup | null) => void;
    setHydrated: (hydrated: boolean) => void;
    clearSession: () => void;
};

export const useUserStore = create<UserStore>()((set) => ({
    hydrated: false,
    user: null,
    runtimeLimits: { activeTaskLimit: 5, resourceUploadMB: 50, recycleBinRetentionDays: 30 },
    drawingEngine: { defaultEngine: DEFAULT_DRAWING_ENGINE },
    features: defaultFeatureAvailability,
    widgets: defaultWidgetAvailability,
    referralAvailable: false,
    userGroup: null,
    setUser: (user) => set({ user }),
    setRuntimeLimits: (runtimeLimits) => set({ runtimeLimits: runtimeLimits || { activeTaskLimit: 5, resourceUploadMB: 50, recycleBinRetentionDays: 30 } }),
    setDrawingEngine: (drawingEngine) => set({ drawingEngine: drawingEngine || { defaultEngine: DEFAULT_DRAWING_ENGINE } }),
    // widgets 是部分投影合并：缺省 key 保持默认值，整体缺省时降级为默认全开。
    setFeatures: (features, widgets) => set({ features: features ? { ...defaultFeatureAvailability, ...features } : defaultFeatureAvailability, widgets: { ...defaultWidgetAvailability, ...widgets } }),
    setReferralAvailable: (available) => set({ referralAvailable: Boolean(available) }),
    setUserGroup: (userGroup) => set({ userGroup: userGroup || null }),
    setHydrated: (hydrated) => set({ hydrated }),
    clearSession: () =>
        set({
            user: null,
            runtimeLimits: { activeTaskLimit: 5, resourceUploadMB: 50, recycleBinRetentionDays: 30 },
            drawingEngine: { defaultEngine: DEFAULT_DRAWING_ENGINE },
            features: defaultFeatureAvailability,
            widgets: defaultWidgetAvailability,
            referralAvailable: false,
            userGroup: null,
        }),
}));

/** 挂件显隐消费入口：组件统一从这里取 widgets，不直接读 features 的对应 flag。 */
export function useWidgets(): WidgetAvailability {
    return useUserStore((state) => state.widgets);
}
