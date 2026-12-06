// 核心侧的上报入口：访问统计属「流量」域，按部署档位 gate。
// 档位关闭时整条省略为 null（不置成空函数），摇树会把动态 import 连同 chunk 一起删掉；
// 调用点据此静默跳过——该域根本没装，上报没有去处。
//
// 部署档位模块开关，由 vite.config.ts 的 define 注入（生成器见 backend/cmd/deploy-profile）。
// 必须是构建期常量：档位关闭时下面的 import() 落在死分支里。
declare const __M_TRAFFIC__: boolean;

const loadSiteTrafficModule = __M_TRAFFIC__ ? () => import("@/services/site-traffic") : null;

type SiteTrafficModule = Awaited<ReturnType<NonNullable<typeof loadSiteTrafficModule>>>;

/** 上报动作的类型取自域内客户端的签名，核心不静态依赖域内类型边。 */
export type SiteTrafficAction = Parameters<SiteTrafficModule["trackSiteTrafficAction"]>[0];

let cached: SiteTrafficModule | null = null;
// 模块级预热：档位开启时立刻把域内模块取回来。采集器按「当前页面」归因，
// 补报落在跳转之后就记错页面了——所以调用点必须走同步路径。
void loadSiteTrafficModule?.()
    .then((module) => {
        cached = module;
    })
    .catch(() => undefined);

/**
 * 上报一次用户意图。
 *
 * 档位关闭时静默跳过；模块还没到（首帧就点）时异步补报，失败只记一行日志，
 * 不打断用户的点击与提交。
 */
export function trackSiteTrafficAction(action: SiteTrafficAction) {
    const domain = cached;
    if (domain) {
        domain.trackSiteTrafficAction(action);
        return;
    }
    void loadSiteTrafficModule?.()
        .then((module) => {
            cached = module;
            module.trackSiteTrafficAction(action);
        })
        .catch(() => {
            console.warn("[site-traffic] 动作上报失败");
        });
}
