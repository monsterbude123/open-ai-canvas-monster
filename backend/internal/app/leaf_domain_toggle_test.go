package app

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"gorm.io/driver/postgres"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"

	"yingce/backend/internal/hooks"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

// 本文件覆盖票 01-04 T3 的叶子域开关：姿势库 / 灵感流两个叶子域的装配收拢为单一布尔开关，
// 站点流量清理改经 hooks.SiteTrafficCleaner。四个叶子域可整体摘除而不破坏 build，
// 物理搬走归票 01-10。
//
// 反例说明：若实现改回「无条件装配」（去掉开关判断与 bridge 的 nil 短路），
// TestLeafDomainToggleDisabledShortCircuits 会在关闭态下 nil 解引用 panic 而失败。

// leafDomainCall 在叶子域关闭态下执行一次委托调用：panic 视为失败并带上方法名，
// 便于定位是哪条短路被删掉。返回值断言由各调用点自己写（不允许只断言"不抛异常"）。
func leafDomainCall(t *testing.T, name string, fn func()) {
	t.Helper()
	defer func() {
		if recovered := recover(); recovered != nil {
			t.Fatalf("%s 在叶子域关闭态下 panic：%v（关闭态必须按 nil 短路返回零值）", name, recovered)
		}
	}()
	fn()
}

// TestLeafDomainToggleDisabledShortCircuits 断言两个开关关闭时，bridge 的每个公开方法
// 都不 panic 且返回零值 / nil 错误（逐方法断言返回值）。
func TestLeafDomainToggleDisabledShortCircuits(t *testing.T) {
	svc := &Service{poseLibraryEnabled: false, inspirationFeedEnabled: false}
	if svc.poseLibrary != nil || svc.inspirationFeed != nil {
		t.Fatalf("关闭态字面量不应持有域实例，got poseLibrary=%v inspirationFeed=%v", svc.poseLibrary, svc.inspirationFeed)
	}
	actor := &model.User{ID: "leaf-domain-toggle-user"}
	ctx := context.Background()

	// 关闭态下的装配分支：开关为 false 时不得再构造域实例（nil repo 也不会被触碰）。
	leafDomainCall(t, "assembleLeafDomains", func() {
		svc.assembleLeafDomains()
		if svc.poseLibrary != nil {
			t.Errorf("poseLibraryEnabled=false 时装配分支不得装配姿势库，got %v", svc.poseLibrary)
		}
		if svc.inspirationFeed != nil {
			t.Errorf("inspirationFeedEnabled=false 时装配分支不得装配灵感流，got %v", svc.inspirationFeed)
		}
	})

	leafDomainCall(t, "PoseLibraryCatalog", func() {
		page, err := svc.PoseLibraryCatalog(actor, PoseLibraryCatalogQuery{})
		if page != nil || err != nil {
			t.Errorf("PoseLibraryCatalog 关闭态应返回 (nil, nil)，got (%v, %v)", page, err)
		}
	})
	leafDomainCall(t, "OpenPoseLibraryFile", func() {
		file, err := svc.OpenPoseLibraryFile(actor, "pose-1", PoseLibraryFileVariant(""))
		if file != nil || err != nil {
			t.Errorf("OpenPoseLibraryFile 关闭态应返回 (nil, nil)，got (%v, %v)", file, err)
		}
	})
	leafDomainCall(t, "UsePoseLibraryItems", func() {
		results, err := svc.UsePoseLibraryItems(actor, []string{"pose-1"})
		if results != nil || err != nil {
			t.Errorf("UsePoseLibraryItems 关闭态应返回 (nil, nil)，got (%v, %v)", results, err)
		}
	})
	leafDomainCall(t, "AdminPoseLibraryItems", func() {
		page, err := svc.AdminPoseLibraryItems(actor, PoseLibraryAdminQuery{})
		if page != nil || err != nil {
			t.Errorf("AdminPoseLibraryItems 关闭态应返回 (nil, nil)，got (%v, %v)", page, err)
		}
	})
	leafDomainCall(t, "ImportPoseLibrary", func() {
		result, err := svc.ImportPoseLibrary(actor, PoseLibraryImportRequest{})
		if result != nil || err != nil {
			t.Errorf("ImportPoseLibrary 关闭态应返回 (nil, nil)，got (%v, %v)", result, err)
		}
	})
	leafDomainCall(t, "SyncPoseLibraryImages", func() {
		result, err := svc.SyncPoseLibraryImages(ctx, actor, PoseLibrarySyncRequest{})
		if result != nil || err != nil {
			t.Errorf("SyncPoseLibraryImages 关闭态应返回 (nil, nil)，got (%v, %v)", result, err)
		}
	})
	leafDomainCall(t, "UpdatePoseLibraryItem", func() {
		item, err := svc.UpdatePoseLibraryItem(actor, "pose-1", PoseLibraryUpdateItemRequest{})
		if item != nil || err != nil {
			t.Errorf("UpdatePoseLibraryItem 关闭态应返回 (nil, nil)，got (%v, %v)", item, err)
		}
	})
	leafDomainCall(t, "DeletePoseLibraryItem", func() {
		if err := svc.DeletePoseLibraryItem(actor, "pose-1"); err != nil {
			t.Errorf("DeletePoseLibraryItem 关闭态应返回 nil 错误，got %v", err)
		}
	})
	leafDomainCall(t, "BulkPoseLibraryItems", func() {
		result, err := svc.BulkPoseLibraryItems(actor, PoseLibraryBulkRequest{})
		if result != nil || err != nil {
			t.Errorf("BulkPoseLibraryItems 关闭态应返回 (nil, nil)，got (%v, %v)", result, err)
		}
	})
	leafDomainCall(t, "CreatePoseLibraryItem", func() {
		item, err := svc.CreatePoseLibraryItem(actor, PoseLibraryCreateItemRequest{})
		if item != nil || err != nil {
			t.Errorf("CreatePoseLibraryItem 关闭态应返回 (nil, nil)，got (%v, %v)", item, err)
		}
	})

	leafDomainCall(t, "startInspirationFeedWorker", func() {
		// 关闭态不得启动同步 worker：无返回值，短路即为直接返回。
		svc.startInspirationFeedWorker()
	})
	leafDomainCall(t, "InspirationFeed", func() {
		feed, err := svc.InspirationFeed()
		if feed != nil || err != nil {
			t.Errorf("InspirationFeed 关闭态应返回 (nil, nil)，got (%v, %v)", feed, err)
		}
	})
	leafDomainCall(t, "AdminInspirationFeed", func() {
		status, err := svc.AdminInspirationFeed(actor)
		if status != nil || err != nil {
			t.Errorf("AdminInspirationFeed 关闭态应返回 (nil, nil)，got (%v, %v)", status, err)
		}
	})
	leafDomainCall(t, "UpdateInspirationFeedSettings", func() {
		status, err := svc.UpdateInspirationFeedSettings(actor, InspirationFeedSettingsUpdate{})
		if status != nil || err != nil {
			t.Errorf("UpdateInspirationFeedSettings 关闭态应返回 (nil, nil)，got (%v, %v)", status, err)
		}
	})
	leafDomainCall(t, "SyncInspirationFeed", func() {
		status, err := svc.SyncInspirationFeed(ctx, actor)
		if status != nil || err != nil {
			t.Errorf("SyncInspirationFeed 关闭态应返回 (nil, nil)，got (%v, %v)", status, err)
		}
	})
}

// TestLeafDomainToggleAssemblyBranchHonorsSwitch 断言装配分支的 if 条件：
// 开关为 true 才装配域实例，开关为 false 保持 nil（域构造器是纯构造，无需数据库）。
func TestLeafDomainToggleAssemblyBranchHonorsSwitch(t *testing.T) {
	enabled := &Service{poseLibraryEnabled: true, inspirationFeedEnabled: true}
	enabled.assembleLeafDomains()
	if enabled.poseLibrary == nil {
		t.Error("poseLibraryEnabled=true 时装配分支必须装配姿势库")
	}
	if enabled.inspirationFeed == nil {
		t.Error("inspirationFeedEnabled=true 时装配分支必须装配灵感流")
	}

	disabled := &Service{poseLibraryEnabled: false, inspirationFeedEnabled: true}
	disabled.assembleLeafDomains()
	if disabled.poseLibrary != nil {
		t.Error("poseLibraryEnabled=false 时不得装配姿势库")
	}
	if disabled.inspirationFeed == nil {
		t.Error("inspirationFeedEnabled=true 时仍必须装配灵感流（开关互相独立）")
	}
}

// TestLeafDomainToggleEnabledByDefault 断言 newService 产出的 Service 上两个开关默认为 true
// （= 现状行为）且两个叶子域都已装配。
func TestLeafDomainToggleEnabledByDefault(t *testing.T) {
	repo := leafDomainToggleRepo(t)
	svc := newService(repo, t.TempDir())
	if !svc.poseLibraryEnabled || !svc.inspirationFeedEnabled {
		t.Fatalf("叶子域开关默认值必须为 true（现状行为），got poseLibrary=%v inspirationFeed=%v", svc.poseLibraryEnabled, svc.inspirationFeedEnabled)
	}
	if svc.poseLibrary == nil {
		t.Error("默认开启时 newService 必须装配姿势库")
	}
	if svc.inspirationFeed == nil {
		t.Error("默认开启时 newService 必须装配灵感流")
	}
}

// leafDomainToggleRepo 构造一个只用于装配断言的仓库：优先用不需要连接的 postgres 方言
// （DisableAutomaticPing，构造期不产生真实连接）；退化到 sqlite，sqlite 因本机无 cgo
// 不可用时按票面要求 skip，其它错误照常失败。
func leafDomainToggleRepo(t *testing.T) *repository.Repository {
	t.Helper()
	db, err := gorm.Open(
		postgres.New(postgres.Config{DSN: "host=127.0.0.1 port=1 user=leaf dbname=leaf sslmode=disable"}),
		&gorm.Config{DisableAutomaticPing: true},
	)
	if err == nil {
		return repository.New(db)
	}
	sqliteDB, sqliteErr := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	if sqliteErr != nil {
		if strings.Contains(sqliteErr.Error(), "requires cgo") {
			t.Skip("本机无 cgo，sqlite 驱动不可用（CI 上会真跑）")
		}
		t.Fatalf("构造测试仓库失败：postgres=%v sqlite=%v", err, sqliteErr)
	}
	return repository.New(sqliteDB)
}

type recordingSiteTrafficCleaner struct{ contexts []context.Context }

func (r *recordingSiteTrafficCleaner) StartCleanup(ctx context.Context) {
	r.contexts = append(r.contexts, ctx)
}

// TestLeafDomainToggleSiteTrafficHook 断言站点流量清理钩子的关闭态与注册态：
// 零值 / nil Registry 返回 Noop 且调用不做任何事；注册假实现后参数原样穿透。
func TestLeafDomainToggleSiteTrafficHook(t *testing.T) {
	ctx := context.Background()

	zero := &hooks.Registry{}
	noop := zero.SiteTrafficFor()
	if noop == nil {
		t.Fatal("零值 Registry 的 SiteTrafficFor 必须返回 Noop，got nil 接口")
	}
	if got := fmt.Sprintf("%T", noop); got != "hooks.noopSiteTraffic" {
		t.Fatalf("零值 Registry 的 SiteTrafficFor 必须返回 noopSiteTraffic，got %s", got)
	}
	leafDomainCall(t, "noopSiteTraffic.StartCleanup", func() {
		noop.StartCleanup(ctx)
	})

	var nilRegistry *hooks.Registry
	if got := fmt.Sprintf("%T", nilRegistry.SiteTrafficFor()); got != "hooks.noopSiteTraffic" {
		t.Fatalf("nil Registry 的 SiteTrafficFor 必须返回 noopSiteTraffic，got %s", got)
	}

	fake := &recordingSiteTrafficCleaner{}
	registered := &hooks.Registry{SiteTraffic: fake}
	if registered.SiteTrafficFor() != hooks.SiteTrafficCleaner(fake) {
		t.Fatal("注册后 SiteTrafficFor 必须返回注册的实现本身")
	}
	registered.SiteTrafficFor().StartCleanup(ctx)
	if len(fake.contexts) != 1 {
		t.Fatalf("注册实现必须收到恰好一次调用，got %d", len(fake.contexts))
	}
	if fake.contexts[0] != ctx {
		t.Fatal("注册实现必须收到调用方传入的同一个 ctx")
	}

	// 宿主侧：defaultHooks() 必须注册站点流量适配器（不在此处调用，避免真的起清理循环）。
	if registry := (&Service{}).defaultHooks(); registry.SiteTraffic == nil {
		t.Fatal("defaultHooks() 必须注册 SiteTraffic 适配器")
	}
	if registry := (&Service{}).hooksRegistry(); registry.SiteTraffic == nil {
		t.Fatal("hooksRegistry() 必须带上 SiteTraffic 适配器")
	}
}
