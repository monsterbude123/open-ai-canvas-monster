package app

import (
	"testing"

	agenttool "yingce/backend/internal/agent/tool"
)

func TestCloudAgentActionContractDetectsDirectDramaWrite(t *testing.T) {
	contract := cloudAgentActionContractFor("把刚才生成的小说直接写入短剧制作台", &CloudAgentPageContext{Kind: "workspace", PageID: "home"})
	if contract.RequiredTool != agenttool.DramaProjectCreate {
		t.Fatalf("required tool = %q", contract.RequiredTool)
	}
	if cloudAgentActionContractFor("帮我想一个短剧方向", &CloudAgentPageContext{Kind: "workspace", PageID: "home"}).RequiredTool != "" {
		t.Fatal("creative discussion was treated as an immediate write")
	}
}

func TestCloudAgentActionContractSeparatesQuestionsNegationsAndEpisodes(t *testing.T) {
	for _, prompt := range []string{
		"怎么创建短剧",
		"能不能直接写入短剧制作台",
		"不要创建短剧",
		"我想了解创建短剧的流程",
	} {
		if contract := cloudAgentActionContractFor(prompt, &CloudAgentPageContext{Kind: "workspace", PageID: "home"}); contract.RequiredTool != "" {
			t.Fatalf("prompt %q incorrectly required %s", prompt, contract.RequiredTool)
		}
	}
	if contract := cloudAgentActionContractFor("创建一个短剧项目", &CloudAgentPageContext{Kind: "workspace", PageID: "home"}); contract.RequiredTool != agenttool.DramaProjectCreate {
		t.Fatalf("project creation contract = %+v", contract)
	}
	if contract := cloudAgentActionContractFor("添加第三章正文", &CloudAgentPageContext{Kind: "drama", ProjectID: "project"}); contract.RequiredTool != agenttool.DramaEpisodeCreate {
		t.Fatalf("episode creation contract = %+v", contract)
	}
	if contract := cloudAgentActionContractFor("添加第三章正文", &CloudAgentPageContext{Kind: "workspace", PageID: "home"}); contract.RequiredTool != "" {
		t.Fatalf("episode creation escaped its drama page scope: %+v", contract)
	}
}

func TestCloudAgentActionContractRequiresARealToolReceipt(t *testing.T) {
	call := cloudAgentStoryboardCall(t, agenttool.DramaProjectCreate, "create", map[string]any{"title": "作品", "sourceText": "第一章 正文", "sourceFormat": "novel"})
	state := &cloudAgentRuntime{
		Request: CloudAgentRequest{ActionContract: cloudAgentActionContract{RequiredTool: agenttool.DramaProjectCreate}},
		Canonical: canonicalAgentRequest{Messages: []map[string]any{
			{"role": "assistant", "tool_calls": []map[string]any{{"id": call.ID, "function": map[string]any{"name": call.Function.Name, "arguments": call.Function.Arguments}}}},
			{"role": "tool", "tool_call_id": call.ID, "content": `{"status":"requested"}`},
		}},
	}
	if cloudAgentActionContractSatisfied(state) {
		t.Fatal("a requested but unapplied tool receipt satisfied the contract")
	}
	state.Canonical.Messages[1]["content"] = `{"status":"applied","projectId":"project-1"}`
	if !cloudAgentActionContractSatisfied(state) {
		t.Fatal("applied tool receipt did not satisfy the contract")
	}
}

// 必需工具在本 run 不可用时不得留下契约：否则收尾闸会在模型没调用那个工具时把整轮判失败，
// 而模型这一轮根本拿不到该工具——成败取决于模型碰巧怎么回，是随机不是判据。
//
// 反例注释：如果去掉 cloudAgentActionContractForRun 的可用性判定，下面 read_only 的两行
// 会拿到 drama_project_create 并失败。
func TestCloudAgentActionContractClearedWhenRequiredToolUnavailable(t *testing.T) {
	// 真实触发文本：模型输出里带「短剧」+「立」（立刻）即被推导成创建短剧作品。
	prompt := "你是团队成员 worker（角色 worker）。\n任务：团队任务\n任务说明：趁现在灵感正盛，正是构思短剧开局的绝佳契机，请立刻着手搭起最抓人的那一幕。\n只回复最终结果本身（一句话即可），不要调用任何工具，不要复述任务。"
	if contract := cloudAgentActionContractFor(prompt, nil); contract.RequiredTool != agenttool.DramaProjectCreate {
		t.Fatalf("前置条件被破坏：这条提示词应推导出必需工具，实际 %+v", contract)
	}

	// read_only 的平台级 run：写工具不进工具集，契约必须被清掉。
	readOnly := CloudAgentRequest{Prompt: prompt, PermissionMode: "read_only"}
	if contract := cloudAgentActionContractForRun(readOnly); contract.RequiredTool != "" || contract.Label != "" {
		t.Fatalf("read_only run 不得留下不可满足的契约：%+v", contract)
	}
	// 同一提示词在可写 run 上契约原样保留：可用性判定不是无差别清空。
	writable := CloudAgentRequest{Prompt: prompt, PermissionMode: "auto"}
	if contract := cloudAgentActionContractForRun(writable); contract.RequiredTool != agenttool.DramaProjectCreate {
		t.Fatalf("工具可用时契约必须保留：%+v", contract)
	}
	// 短剧集工具需要短剧页面上下文：没有该上下文时同样不设契约。
	episode := CloudAgentRequest{Prompt: "添加第三章正文", PermissionMode: "auto", PageContext: &CloudAgentPageContext{Kind: "drama", ProjectID: "project"}}
	if contract := cloudAgentActionContractForRun(episode); contract.RequiredTool != agenttool.DramaEpisodeCreate {
		t.Fatalf("短剧页面上集工具可用，契约应保留：%+v", contract)
	}
	if contract := cloudAgentActionContractForRun(CloudAgentRequest{Prompt: "添加第三章正文", PermissionMode: "auto", PageContext: &CloudAgentPageContext{Kind: "workspace", PageID: "home"}}); contract.RequiredTool != "" {
		t.Fatalf("非短剧页面不得留下集工具契约：%+v", contract)
	}
	// 不推导契约的提示词不受影响。
	if contract := cloudAgentActionContractForRun(CloudAgentRequest{Prompt: "帮我想一个短剧方向", PermissionMode: "read_only"}); contract.RequiredTool != "" {
		t.Fatalf("讨论类提示词不应产生契约：%+v", contract)
	}
}
