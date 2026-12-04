package app

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"yingce/backend/internal/model"

	"gorm.io/gorm"
)

// 系统渠道代理的 API Key 鉴权通道：Authorization: Bearer yck-... 与 session cookie 并存。
// 通道默认关闭；只落库哈希，明文只在签发时返回一次，且不进入日志、错误文案或 URL。

const (
	// apiKeyAuthSettingKey 是 API Key 鉴权配置的 SystemSetting 键。
	apiKeyAuthSettingKey = "system_proxy_api_key_auth"
	// APIKeyPrefix 是 API Key 明文前缀。
	APIKeyPrefix = "yck-"
	// apiKeySecretBytes 是随机串字节数，hex 编码后长度翻倍。
	apiKeySecretBytes = 32
	// apiKeyMinSecretLength 与 apiKeyMaxLength 是形状校验边界。
	apiKeyMinSecretLength = 32
	apiKeyMaxLength       = 128
)

// errAPIKeyInvalid 是不区分失败原因的固定错误：格式错误、Key 不存在、Key 被停用都返回
// 同一句，避免调用方用错误文案区分「哪个字段错」。
var errAPIKeyInvalid = errors.New("API Key 无效")

// APIKeyAuthGrant 是一条 Key 授权记录；只保存哈希，不保存明文。
type APIKeyAuthGrant struct {
	KeyHash   string `json:"keyHash"`
	UserID    string `json:"userId"`
	Label     string `json:"label,omitempty"`
	Enabled   bool   `json:"enabled"`
	CreatedAt string `json:"createdAt,omitempty"`
}

// APIKeyAuthSetting 是 API Key 鉴权配置。Enabled 与 Channels 缺省都是关闭，
// 因此未配置时 Bearer 头不生效，行为与只认 session cookie 的现状一致。
type APIKeyAuthSetting struct {
	Enabled  bool              `json:"enabled"`
	Channels map[string]bool   `json:"channels,omitempty"`
	Keys     []APIKeyAuthGrant `json:"keys,omitempty"`
}

// APIKeyHash 返回 API Key 的存储形态：与 session token 相同的 sha256 + hex。
func APIKeyHash(rawKey string) string { return hashToken(rawKey) }

// NewAPIKey 生成一把新的 API Key。
func NewAPIKey() (string, error) {
	var secret [apiKeySecretBytes]byte
	if _, err := rand.Read(secret[:]); err != nil {
		return "", err
	}
	return APIKeyPrefix + hex.EncodeToString(secret[:]), nil
}

// validAPIKeyFormat 只做形状校验：前缀、长度与字符集。空白、超长、缺前缀和空串一律拒绝。
func validAPIKeyFormat(rawKey string) bool {
	if !strings.HasPrefix(rawKey, APIKeyPrefix) || len(rawKey) > apiKeyMaxLength {
		return false
	}
	secret := rawKey[len(APIKeyPrefix):]
	if len(secret) < apiKeyMinSecretLength {
		return false
	}
	for i := 0; i < len(secret); i++ {
		ch := secret[i]
		if (ch < '0' || ch > '9') && (ch < 'a' || ch > 'z') && (ch < 'A' || ch > 'Z') {
			return false
		}
	}
	return true
}

func parseAPIKeyAuthSetting(raw string) (APIKeyAuthSetting, error) {
	if strings.TrimSpace(raw) == "" {
		return APIKeyAuthSetting{}, nil
	}
	setting := APIKeyAuthSetting{}
	if err := json.Unmarshal([]byte(raw), &setting); err != nil {
		return APIKeyAuthSetting{}, err
	}
	return setting, nil
}

func encodeAPIKeyAuthSetting(setting APIKeyAuthSetting) (string, error) {
	encoded, err := json.Marshal(setting)
	if err != nil {
		return "", err
	}
	return string(encoded), nil
}

func (s *Service) apiKeyAuthSetting() (APIKeyAuthSetting, error) {
	record, err := s.repo.SystemSettingOptional(apiKeyAuthSettingKey)
	if err != nil {
		return APIKeyAuthSetting{}, err
	}
	if record == nil {
		return APIKeyAuthSetting{}, nil
	}
	return parseAPIKeyAuthSetting(record.ValueJSON)
}

// verifyAPIKeyInSetting 在已解析的配置里校验一把 Key。
// 全量遍历加常量时间比较，不提前返回，避免用响应时间区分「Key 不存在」和「Key 被停用」。
func verifyAPIKeyInSetting(setting APIKeyAuthSetting, rawKey string) (string, bool, error) {
	if !setting.Enabled {
		// 通道关闭时不校验任何 Key，避免成为「Key 是否存在」的判定口。
		return "", false, nil
	}
	if !validAPIKeyFormat(rawKey) {
		return "", false, errAPIKeyInvalid
	}
	candidate := APIKeyHash(rawKey)
	matched := ""
	authorized := 0
	for _, grant := range setting.Keys {
		if subtle.ConstantTimeCompare([]byte(grant.KeyHash), []byte(candidate)) != 1 {
			continue
		}
		matched = grant.UserID
		if grant.Enabled && strings.TrimSpace(grant.UserID) != "" {
			authorized = 1
		}
	}
	if authorized != 1 {
		return "", false, errAPIKeyInvalid
	}
	return matched, true, nil
}

// VerifyAPIKey 校验一把 API Key。enabled 表示 API Key 通道是否开启；
// 通道关闭时直接返回 enabled=false 且不校验 Key。
func (s *Service) VerifyAPIKey(rawKey string) (userID string, enabled bool, err error) {
	setting, err := s.apiKeyAuthSetting()
	if err != nil {
		return "", false, err
	}
	return verifyAPIKeyInSetting(setting, rawKey)
}

// apiKeyAuthChannelEnabled 在已解析的配置里判断某个渠道是否开启。
// 总开关与渠道位都必须显式打开，缺配置即失败关闭。
func apiKeyAuthChannelEnabled(setting APIKeyAuthSetting, channelID string) bool {
	if !setting.Enabled {
		return false
	}
	return setting.Channels[strings.TrimSpace(channelID)]
}

// APIKeyAuthChannelEnabled 判断某个系统渠道是否开启 API Key 鉴权。
func (s *Service) APIKeyAuthChannelEnabled(channelID string) bool {
	setting, err := s.apiKeyAuthSetting()
	if err != nil {
		return false
	}
	return apiKeyAuthChannelEnabled(setting, channelID)
}

// APIKeyAuthUser 按 API Key 解析系统渠道代理的调用者；账号必须处于启用状态。
func (s *Service) APIKeyAuthUser(rawKey string) (*model.User, error) {
	userID, enabled, err := s.VerifyAPIKey(rawKey)
	if err != nil {
		return nil, err
	}
	if !enabled {
		return nil, errAPIKeyInvalid
	}
	user, err := s.repo.User(userID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errAPIKeyInvalid
		}
		return nil, err
	}
	if user.Status != model.UserStatusActive {
		return nil, Forbidden("该账号已被禁用")
	}
	return user, nil
}

// IssueAPIKey 为指定用户签发一把 API Key：明文只在本次返回，落库只存哈希。
// 签发不会打开通道，Enabled 与 Channels 仍需单独配置。
func (s *Service) IssueAPIKey(userID string, label string) (string, error) {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return "", errors.New("缺少用户 ID")
	}
	rawKey, err := NewAPIKey()
	if err != nil {
		return "", err
	}
	setting, err := s.apiKeyAuthSetting()
	if err != nil {
		return "", err
	}
	setting.Keys = append(setting.Keys, APIKeyAuthGrant{
		KeyHash:   APIKeyHash(rawKey),
		UserID:    userID,
		Label:     strings.TrimSpace(label),
		Enabled:   true,
		CreatedAt: time.Now().UTC().Format(time.RFC3339),
	})
	encoded, err := encodeAPIKeyAuthSetting(setting)
	if err != nil {
		return "", err
	}
	if err := s.repo.SaveSystemSetting(&model.SystemSetting{Key: apiKeyAuthSettingKey, ValueJSON: encoded}); err != nil {
		return "", err
	}
	return rawKey, nil
}
