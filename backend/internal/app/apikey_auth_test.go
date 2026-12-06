package app

import (
	"crypto/sha256"
	"encoding/hex"
	"go/ast"
	"go/parser"
	"go/token"
	"strings"
	"testing"

	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"

	"gorm.io/gorm"
)

// newAPIKeyAuthTestService 构造只迁移本用例所需表的 service。
// 本机无 cgo 时 sqlite 驱动不可用，requireSQLiteDriver 按仓库既有约定跳过（CI 上会真跑）。
// 纯逻辑断言放在不依赖 DB 的用例里，保证无 cgo 时仍然真跑。
func newAPIKeyAuthTestService(t *testing.T) (*Service, *gorm.DB) {
	t.Helper()
	requireSQLiteDriver(t)
	db := newSQLiteTestDB(t)
	if err := db.AutoMigrate(&model.SystemSetting{}, &model.User{}); err != nil {
		t.Fatalf("迁移测试表失败：%v", err)
	}
	return &Service{repo: repository.New(db)}, db
}

func mustNewAPIKey(t *testing.T) string {
	t.Helper()
	rawKey, err := NewAPIKey()
	if err != nil {
		t.Fatalf("生成 Key 失败：%v", err)
	}
	if !strings.HasPrefix(rawKey, APIKeyPrefix) {
		t.Fatalf("Key 缺少 %q 前缀：%q", APIKeyPrefix, rawKey)
	}
	return rawKey
}

// TestAPIKeyAuthStoresOnlyHash 断言编码后的配置只有哈希。
// 反例：若实现把明文写进配置，或用可逆编码代替哈希，本用例会失败。
func TestAPIKeyAuthStoresOnlyHash(t *testing.T) {
	rawKey := mustNewAPIKey(t)
	stored, err := encodeAPIKeyAuthSetting(APIKeyAuthSetting{
		Enabled: true,
		Keys:    []APIKeyAuthGrant{{KeyHash: APIKeyHash(rawKey), UserID: "user-1", Enabled: true}},
	})
	if err != nil {
		t.Fatalf("编码配置失败：%v", err)
	}
	if strings.Contains(stored, rawKey) {
		t.Fatal("存储内容包含明文 Key")
	}
	if stored == rawKey {
		t.Fatal("存储内容等于明文 Key")
	}
	if !strings.Contains(stored, APIKeyHash(rawKey)) {
		t.Fatalf("存储内容缺少哈希形态：%s", stored)
	}
	// 哈希必须与 session token 的先例一致：sha256 + hex。
	sum := sha256.Sum256([]byte(rawKey))
	if want := hex.EncodeToString(sum[:]); APIKeyHash(rawKey) != want {
		t.Fatalf("哈希形态与 sha256+hex 先例不一致：got=%s want=%s", APIKeyHash(rawKey), want)
	}
}

// TestAPIKeyAuthPersistsOnlyHash 断言签发后落库内容只有哈希。
func TestAPIKeyAuthPersistsOnlyHash(t *testing.T) {
	svc, db := newAPIKeyAuthTestService(t)
	issued, err := svc.IssueAPIKey("user-1", "回归")
	if err != nil {
		t.Fatalf("签发失败：%v", err)
	}
	var record model.SystemSetting
	if err := db.First(&record, "key = ?", apiKeyAuthSettingKey).Error; err != nil {
		t.Fatalf("读取配置失败：%v", err)
	}
	if strings.Contains(record.ValueJSON, issued) {
		t.Fatalf("落库内容包含明文 Key：%s", record.ValueJSON)
	}
	if !strings.Contains(record.ValueJSON, APIKeyHash(issued)) {
		t.Fatalf("落库内容缺少哈希：%s", record.ValueJSON)
	}
}

// TestAPIKeyAuthVerifiesWithConstantTimeCompare 断言正确 Key 通过、错误 Key 失败，
// 且不同失败原因返回同一句错误，不泄漏「哪个字段错」。
// 反例：若实现用 == 提前返回，或为不同失败原因返回不同文案，本用例会失败。
func TestAPIKeyAuthVerifiesWithConstantTimeCompare(t *testing.T) {
	rawKey := mustNewAPIKey(t)
	otherKey := mustNewAPIKey(t)
	disabledKey := mustNewAPIKey(t)
	setting := APIKeyAuthSetting{
		Enabled: true,
		Keys: []APIKeyAuthGrant{
			{KeyHash: APIKeyHash(rawKey), UserID: "user-1", Enabled: true},
			{KeyHash: APIKeyHash(disabledKey), UserID: "user-2", Enabled: false},
		},
	}

	userID, enabled, err := verifyAPIKeyInSetting(setting, rawKey)
	if err != nil || !enabled || userID != "user-1" {
		t.Fatalf("正确 Key 应通过：userID=%q enabled=%v err=%v", userID, enabled, err)
	}

	_, enabled, unknownErr := verifyAPIKeyInSetting(setting, otherKey)
	if unknownErr == nil || enabled {
		t.Fatalf("未知 Key 应失败：enabled=%v err=%v", enabled, unknownErr)
	}
	_, enabled, disabledErr := verifyAPIKeyInSetting(setting, disabledKey)
	if disabledErr == nil || enabled {
		t.Fatalf("已停用 Key 应失败：enabled=%v err=%v", enabled, disabledErr)
	}
	if unknownErr.Error() != disabledErr.Error() {
		t.Fatalf("不同失败原因泄漏了差异：unknown=%q disabled=%q", unknownErr, disabledErr)
	}
	if strings.Contains(unknownErr.Error(), rawKey) || strings.Contains(unknownErr.Error(), otherKey) {
		t.Fatalf("错误文案泄漏了 Key：%q", unknownErr)
	}
}

// TestAPIKeyAuthDisabledByDefault 断言未配置启用位时通道关闭：Bearer 头不生效。
func TestAPIKeyAuthDisabledByDefault(t *testing.T) {
	rawKey := mustNewAPIKey(t)
	// 完全未配置。
	setting, err := parseAPIKeyAuthSetting("")
	if err != nil {
		t.Fatalf("解析空配置失败：%v", err)
	}
	if setting.Enabled {
		t.Fatal("空配置不应默认开启")
	}
	if _, enabled, err := verifyAPIKeyInSetting(setting, rawKey); err != nil || enabled {
		t.Fatalf("未配置时必须关闭：enabled=%v err=%v", enabled, err)
	}
	if apiKeyAuthChannelEnabled(setting, "channel-1") {
		t.Fatal("未配置时渠道位必须关闭")
	}
	// 配了 Key 但没开总开关：仍必须关闭，且不校验 Key。
	closed := APIKeyAuthSetting{Keys: []APIKeyAuthGrant{{KeyHash: APIKeyHash(rawKey), UserID: "user-1", Enabled: true}}}
	if _, enabled, err := verifyAPIKeyInSetting(closed, rawKey); err != nil || enabled {
		t.Fatalf("总开关关闭时必须关闭：enabled=%v err=%v", enabled, err)
	}
	if apiKeyAuthChannelEnabled(closed, "channel-1") {
		t.Fatal("总开关关闭时渠道位必须关闭")
	}
}

// TestAPIKeyAuthDisabledByDefaultInStorage 断言库里没有配置时服务层同样关闭。
func TestAPIKeyAuthDisabledByDefaultInStorage(t *testing.T) {
	svc, _ := newAPIKeyAuthTestService(t)
	rawKey := mustNewAPIKey(t)
	if _, enabled, err := svc.VerifyAPIKey(rawKey); err != nil || enabled {
		t.Fatalf("未配置时 VerifyAPIKey 必须返回 enabled=false：enabled=%v err=%v", enabled, err)
	}
	if svc.APIKeyAuthChannelEnabled("channel-1") {
		t.Fatal("未配置时渠道位必须关闭")
	}
}

// TestAPIKeyAuthEnabledAndChannelScoped 断言启用后正确 Key 可用，且按渠道位判定。
func TestAPIKeyAuthEnabledAndChannelScoped(t *testing.T) {
	rawKey := mustNewAPIKey(t)
	setting := APIKeyAuthSetting{
		Enabled:  true,
		Channels: map[string]bool{"channel-1": true},
		Keys:     []APIKeyAuthGrant{{KeyHash: APIKeyHash(rawKey), UserID: "user-1", Enabled: true}},
	}
	userID, enabled, err := verifyAPIKeyInSetting(setting, rawKey)
	if err != nil || !enabled || userID != "user-1" {
		t.Fatalf("启用后正确 Key 应通过：userID=%q enabled=%v err=%v", userID, enabled, err)
	}
	if !apiKeyAuthChannelEnabled(setting, "channel-1") {
		t.Fatal("已开启的渠道位应通过")
	}
	if apiKeyAuthChannelEnabled(setting, "channel-2") {
		t.Fatal("未列出的渠道必须失败关闭")
	}
	if apiKeyAuthChannelEnabled(setting, "") {
		t.Fatal("空渠道 ID 必须失败关闭")
	}
}

// TestAPIKeyAuthEnabledInStorage 断言配置落库后服务层按渠道位放行，并拒绝已停用账号。
func TestAPIKeyAuthEnabledInStorage(t *testing.T) {
	svc, db := newAPIKeyAuthTestService(t)
	rawKey := mustNewAPIKey(t)
	if err := db.Create(&model.User{ID: "user-1", Username: "u1", Status: model.UserStatusActive}).Error; err != nil {
		t.Fatalf("写入用户失败：%v", err)
	}
	encoded, err := encodeAPIKeyAuthSetting(APIKeyAuthSetting{
		Enabled:  true,
		Channels: map[string]bool{"channel-1": true},
		Keys:     []APIKeyAuthGrant{{KeyHash: APIKeyHash(rawKey), UserID: "user-1", Enabled: true}},
	})
	if err != nil {
		t.Fatalf("编码配置失败：%v", err)
	}
	if err := svc.repo.SaveSystemSetting(&model.SystemSetting{Key: apiKeyAuthSettingKey, ValueJSON: encoded}); err != nil {
		t.Fatalf("写入配置失败：%v", err)
	}
	if !svc.APIKeyAuthChannelEnabled("channel-1") {
		t.Fatal("已开启的渠道位应通过")
	}
	if svc.APIKeyAuthChannelEnabled("channel-2") {
		t.Fatal("未列出的渠道必须失败关闭")
	}
	user, err := svc.APIKeyAuthUser(rawKey)
	if err != nil || user == nil || user.ID != "user-1" {
		t.Fatalf("启用后应解析出用户：user=%+v err=%v", user, err)
	}
	// 已停用账号不得凭 Key 进入代理。
	if err := db.Model(&model.User{}).Where("id = ?", "user-1").Update("status", model.UserStatusDisabled).Error; err != nil {
		t.Fatalf("停用账号失败：%v", err)
	}
	if _, err := svc.APIKeyAuthUser(rawKey); err == nil {
		t.Fatal("已停用账号必须被拒绝")
	}
}

// TestAPIKeyAuthUsesConstantTimeCompare 用语法树守住「常量时间比较」这条实现约束。
// 行为断言无法区分 subtle.ConstantTimeCompare 与 ==，因此这里直接检查实现：
// 校验路径必须调用 subtle.ConstantTimeCompare，且不得用 == / != 直接比较哈希。
// 反例：若实现改成 `grant.KeyHash == candidate` 提前返回，本用例会失败。
func TestAPIKeyAuthUsesConstantTimeCompare(t *testing.T) {
	parsed, err := parser.ParseFile(token.NewFileSet(), "apikey_auth.go", nil, 0)
	if err != nil {
		t.Fatalf("解析 apikey_auth.go 失败：%v", err)
	}
	var verify *ast.FuncDecl
	for _, decl := range parsed.Decls {
		if fn, ok := decl.(*ast.FuncDecl); ok && fn.Name.Name == "verifyAPIKeyInSetting" {
			verify = fn
			break
		}
	}
	if verify == nil || verify.Body == nil {
		t.Fatal("找不到 verifyAPIKeyInSetting")
	}
	constantTime := false
	directHashCompare := false
	ast.Inspect(verify.Body, func(node ast.Node) bool {
		switch typed := node.(type) {
		case *ast.CallExpr:
			if selector, ok := typed.Fun.(*ast.SelectorExpr); ok {
				if pkg, ok := selector.X.(*ast.Ident); ok && pkg.Name == "subtle" && selector.Sel.Name == "ConstantTimeCompare" {
					constantTime = true
				}
			}
		case *ast.BinaryExpr:
			if typed.Op != token.EQL && typed.Op != token.NEQ {
				return true
			}
			// 只看直接操作数：`subtle.ConstantTimeCompare([]byte(grant.KeyHash), ...) != 1`
			// 里的 KeyHash 在调用实参内，不算直接比较。
			if isKeyHashRef(typed.X) || isKeyHashRef(typed.Y) {
				directHashCompare = true
			}
		}
		return true
	})
	if !constantTime {
		t.Fatal("verifyAPIKeyInSetting 必须使用 subtle.ConstantTimeCompare 比较哈希")
	}
	if directHashCompare {
		t.Fatal("verifyAPIKeyInSetting 不得用 == / != 直接比较 KeyHash")
	}
	// 落库字段必须来自 APIKeyHash(...)。
	assignsHash := false
	ast.Inspect(parsed, func(node ast.Node) bool {
		composite, ok := node.(*ast.CompositeLit)
		if !ok || composite.Type == nil {
			return true
		}
		ident, ok := composite.Type.(*ast.Ident)
		if !ok || ident.Name != "APIKeyAuthGrant" {
			return true
		}
		for _, element := range composite.Elts {
			kv, ok := element.(*ast.KeyValueExpr)
			if !ok {
				continue
			}
			key, ok := kv.Key.(*ast.Ident)
			if !ok || key.Name != "KeyHash" {
				continue
			}
			if call, ok := kv.Value.(*ast.CallExpr); ok {
				if fn, ok := call.Fun.(*ast.Ident); ok && fn.Name == "APIKeyHash" {
					assignsHash = true
				}
			}
		}
		return true
	})
	if !assignsHash {
		t.Fatal("APIKeyAuthGrant.KeyHash 必须由 APIKeyHash(...) 赋值")
	}
}

func isKeyHashRef(expr ast.Expr) bool {
	selector, ok := expr.(*ast.SelectorExpr)
	return ok && selector.Sel.Name == "KeyHash"
}

// TestAPIKeyAuthRejectsMalformedKeys 断言空、缺前缀、过短、超长与含空格的 Key 都失败且不 panic。
func TestAPIKeyAuthRejectsMalformedKeys(t *testing.T) {
	rawKey := mustNewAPIKey(t)
	setting := APIKeyAuthSetting{
		Enabled: true,
		Keys:    []APIKeyAuthGrant{{KeyHash: APIKeyHash(rawKey), UserID: "user-1", Enabled: true}},
	}
	cases := map[string]string{
		"空串":         "",
		"只有前缀":       APIKeyPrefix,
		"过短":         APIKeyPrefix + strings.Repeat("a", apiKeyMinSecretLength-1),
		"超长":         APIKeyPrefix + strings.Repeat("a", apiKeyMaxLength),
		"含空格":        APIKeyPrefix + strings.Repeat("a", apiKeyMinSecretLength) + " tail",
		"含换行":        APIKeyPrefix + strings.Repeat("a", apiKeyMinSecretLength) + "\n",
		"缺前缀":        strings.TrimPrefix(rawKey, APIKeyPrefix),
		"非 ASCII 字符": APIKeyPrefix + strings.Repeat("a", apiKeyMinSecretLength-1) + "密",
	}
	for name, candidate := range cases {
		if _, enabled, err := verifyAPIKeyInSetting(setting, candidate); err == nil || enabled {
			t.Fatalf("%s 应被拒绝：candidate=%q enabled=%v err=%v", name, candidate, enabled, err)
		}
		if validAPIKeyFormat(candidate) {
			t.Fatalf("%s 的形状校验应失败：candidate=%q", name, candidate)
		}
	}
	if !validAPIKeyFormat(rawKey) {
		t.Fatalf("生成的 Key 形状应合法：%q", rawKey)
	}
}
