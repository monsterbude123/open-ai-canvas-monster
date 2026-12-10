package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// writeManifest 在临时仓库根下写一份插件清单：读清单、算闭包、生成产物都只认目录里的事实。
func writeManifest(t *testing.T, root, id, content string) {
	t.Helper()
	dir := filepath.Join(root, "deploy", "plugins", id)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatalf("建插件目录失败：%v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "manifest.json"), []byte(content), 0o644); err != nil {
		t.Fatalf("写插件清单失败：%v", err)
	}
}

// nodeBlock 从生成的插件树里取出某个节点的文本块（到该节点的收尾行为止）。
func nodeBlock(source, id string) string {
	start := strings.Index(source, `id: "`+id+`"`)
	if start < 0 {
		return ""
	}
	rest := source[start:]
	if end := strings.Index(rest, "\n        },"); end >= 0 {
		return rest[:end]
	}
	return rest
}

// TestPluginDependencyClosure：能力声明推出的依赖边进闭包，且出现在生成物里。
// 电商 Agent 需要「图片生成」能力 → 提供方创建台自动成为它的构建期依赖（清单里没有手写的插件依赖边）。
func TestPluginDependencyClosure(t *testing.T) {
	root := t.TempDir()
	writeManifest(t, root, "workbench", `{
  "apiVersion": "yingce.plugin/v3",
  "id": "workbench",
  "kind": "feature",
  "name": "创建台",
  "dependencies": [],
  "contributes": {
    "capabilities": [{ "id": "image-generation", "feature": "imageWorkbenchEnabled" }]
  }
}`)
	writeManifest(t, root, "ecommerce", `{
  "apiVersion": "yingce.plugin/v3",
  "id": "ecommerce",
  "kind": "feature",
  "name": "电商 Agent",
  "dependencies": [],
  "requires": {
    "capabilities": ["image-generation"]
  },
  "contributes": {
    "capabilities": [{ "id": "ecommerce-agent", "feature": "ecommerceEnabled" }]
  }
}`)

	reg, err := loadRegistry(root)
	if err != nil {
		t.Fatalf("读插件清单失败：%v", err)
	}
	enabled := map[string]bool{"ecommerce": true, "workbench": false}
	if err := validateModules(enabled, reg.keys); err != nil {
		t.Fatalf("档位档案校验失败：%v", err)
	}
	resolved, err := resolveClosure(reg, enabled)
	if err != nil {
		t.Fatalf("求依赖闭包失败：%v", err)
	}
	if !resolved["ecommerce"] {
		t.Fatalf("闭包里没有档位显式启用的电商：%v", resolved)
	}
	if !resolved["workbench"] {
		t.Fatalf("能力推导出的依赖边没进闭包（电商需要图片生成 → 创建台）：%v", resolved)
	}

	source := string(tsSource(profileFile{Profile: "test", Modules: resolved}, reg))
	node := nodeBlock(source, "ecommerce")
	if node == "" {
		t.Fatalf("生成物里没有电商节点：\n%s", source)
	}
	if !strings.Contains(node, `"workbench"`) {
		t.Fatalf("生成物里「电商 Agent 依赖 创建台」这条边查不到：\n%s", source)
	}
}

// TestPluginCapabilityMissingProvider：需要的能力没有提供方时构建失败，并指名缺哪个能力、哪个插件需要它。
func TestPluginCapabilityMissingProvider(t *testing.T) {
	root := t.TempDir()
	writeManifest(t, root, "ecommerce", `{
  "apiVersion": "yingce.plugin/v3",
  "id": "ecommerce",
  "kind": "feature",
  "name": "电商 Agent",
  "dependencies": [],
  "requires": {
    "capabilities": ["image-generation"]
  },
  "contributes": {
    "capabilities": [{ "id": "ecommerce-agent", "feature": "ecommerceEnabled" }]
  }
}`)

	_, err := loadRegistry(root)
	if err == nil {
		t.Fatal("能力没有提供方时构建必须失败（缺依赖不能等到线上才发现）")
	}
	message := err.Error()
	if !strings.Contains(message, "image-generation") {
		t.Fatalf("报错必须指名缺哪个能力：%v", err)
	}
	if !strings.Contains(message, "ecommerce") {
		t.Fatalf("报错必须指名哪个插件需要它：%v", err)
	}
}
