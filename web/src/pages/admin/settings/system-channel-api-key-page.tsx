import { App, Button, Form, Input, InputNumber, Select, Space, Typography } from "antd";
import { Copy, KeyRound, Plus, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
    listAdminSystemChannelApiKeys,
    issueAdminSystemChannelApiKey,
    revokeAdminSystemChannelApiKey,
    setAdminSystemChannelApiKeyAuthEnabled,
    setAdminSystemChannelApiKeyChannelEnabled,
    type AdminSystemChannelApiKey,
    type AdminSystemChannelApiKeyList,
} from "@/services/api/auth";
import { useAdminContext } from "../admin-context";
import { AdminPageFrame } from "../components/admin-shell";
import { AdminDataTable, SettingsSectionCard } from "../components/admin-ui";
import { Switch } from "../ui/controls";
import { AdminModal } from "../ui/overlays";

type IssueFormValues = {
    userId: string;
    label?: string;
    channels?: string[];
    rateLimitPerMinute?: number;
};

function formatTime(value?: string) {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleString("zh-CN");
}

export default function SystemChannelApiKeyPage() {
    const { message, modal } = App.useApp();
    const { references } = useAdminContext();
    const [data, setData] = useState<AdminSystemChannelApiKeyList | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [issueOpen, setIssueOpen] = useState(false);
    const [issuing, setIssuing] = useState(false);
    const [issuedKey, setIssuedKey] = useState("");
    const [form] = Form.useForm<IssueFormValues>();

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData(await listAdminSystemChannelApiKeys());
            setLoadError("");
        } catch (error) {
            setLoadError(error instanceof Error ? error.message : "读取渠道 API Key 失败");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const toggleAuth = async (enabled: boolean) => {
        try {
            await setAdminSystemChannelApiKeyAuthEnabled(enabled);
            message.success(enabled ? "已开启 API Key 通道总开关" : "已关闭 API Key 通道总开关");
            await load();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "调整通道总开关失败");
        }
    };

    const toggleChannel = async (channelId: string, enabled: boolean) => {
        try {
            await setAdminSystemChannelApiKeyChannelEnabled(channelId, enabled);
            await load();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "调整渠道开关失败");
        }
    };

    const submitIssue = async () => {
        const values = await form.validateFields();
        setIssuing(true);
        try {
            const issued = await issueAdminSystemChannelApiKey({
                userId: values.userId,
                label: values.label ?? "",
                channels: values.channels ?? [],
                rateLimitPerMinute: values.rateLimitPerMinute ?? 0,
            });
            setIssueOpen(false);
            form.resetFields();
            // 明文只在这一次显示：不写任何持久存储，关闭弹窗后不再保留。
            setIssuedKey(issued.key);
            await load();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "签发渠道 API Key 失败");
        } finally {
            setIssuing(false);
        }
    };

    const revoke = (item: AdminSystemChannelApiKey) => {
        modal.confirm({
            title: "吊销这把渠道 API Key？",
            content: `吊销后使用该 Key 的请求会立刻失败，且无法恢复。归属用户：${item.userId}。`,
            okText: "确认吊销",
            cancelText: "取消",
            okButtonProps: { danger: true },
            onOk: async () => {
                try {
                    await revokeAdminSystemChannelApiKey(item.id);
                    message.success("已吊销该渠道 API Key");
                    await load();
                } catch (error) {
                    message.error(error instanceof Error ? error.message : "吊销渠道 API Key 失败");
                }
            },
        });
    };

    const copyIssuedKey = async () => {
        try {
            await navigator.clipboard.writeText(issuedKey);
            message.success("已复制明文 Key");
        } catch {
            message.error("复制失败，请手动选择文本复制");
        }
    };

    const userName = (userId: string) => {
        const user = references.users.find((item) => item.id === userId);
        if (!user) return userId || "—";
        return user.displayName || user.username || userId;
    };

    const channelName = (channelId: string) => {
        const channel = references.channels.find((item) => item.id === channelId);
        return channel ? channel.name || channelId : channelId;
    };

    const authOn = Boolean(data?.enabled);

    return (
        <AdminPageFrame
            title="渠道 API Key"
            description="为系统渠道签发调用凭据：明文只在签发时显示一次，服务端只保存哈希。"
            actions={
                <Space>
                    <Button icon={<RefreshCw className="size-4" />} loading={loading} onClick={() => void load()}>
                        刷新
                    </Button>
                    <Button type="primary" icon={<Plus className="size-4" />} onClick={() => setIssueOpen(true)}>
                        签发 API Key
                    </Button>
                </Space>
            }
        >
            <div className="flex flex-col gap-4">
                {/* 通道开关：总开关是闸门，单独一行说清；渠道位收成紧凑清单。 */}
                <SettingsSectionCard icon={<KeyRound className="size-4" />} title="通道开关" description="总开关与渠道位都打开时，绑定该渠道的 Key 才会生效。">
                    <div className="flex flex-col">
                        <div className="flex items-start justify-between gap-4 pb-3">
                            <div className="flex min-w-0 flex-col gap-0.5">
                                <div className="flex items-baseline gap-2">
                                    <span className="size-1.5 shrink-0 rounded-full" style={{ background: authOn ? "var(--admin-status-success)" : "var(--admin-text-muted)" }} aria-hidden="true" />
                                    <strong style={{ color: "var(--admin-text)" }}>API Key 通道</strong>
                                    <span className="text-xs" style={{ color: authOn ? "var(--admin-status-success)" : "var(--admin-text-secondary)" }}>
                                        {authOn ? "已开启" : "已关闭"}
                                    </span>
                                </div>
                                <p className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                                    {authOn ? "Bearer 凭据现在会生效（仍需对应的渠道位也打开）。" : "关闭时任何 Bearer 凭据都不生效。"}
                                </p>
                            </div>
                            <Switch aria-label="API Key 通道总开关" checked={authOn} disabled={loading} onChange={(checked) => void toggleAuth(checked)} />
                        </div>
                        {references.channels.length ? (
                            <div className="flex flex-col">
                                {references.channels.map((channel, index) => (
                                    <div key={channel.id} className="flex items-center justify-between gap-4 py-2.5" style={index > 0 ? { borderTop: "1px solid var(--admin-divider)" } : undefined}>
                                        <div className="flex min-w-0 flex-col gap-0.5">
                                            <span className="truncate text-sm font-semibold" style={{ color: "var(--admin-text)" }}>
                                                {channel.name || channel.id}
                                            </span>
                                            <span className="truncate font-mono text-xs" style={{ color: "var(--admin-text-muted)" }}>
                                                {channel.id}
                                            </span>
                                        </div>
                                        <Switch aria-label={`渠道 ${channel.name || channel.id} 的 API Key 开关`} checked={Boolean(data?.channelEnabled?.[channel.id])} disabled={loading} onChange={(checked) => void toggleChannel(channel.id, checked)} />
                                    </div>
                                ))}
                            </div>
                        ) : null}
                    </div>
                </SettingsSectionCard>

                {/* Key 清单：标签是锚点（状态点 + 签发时间收在同一格），其余列压成次级信息。 */}
                <SettingsSectionCard icon={<KeyRound className="size-4" />} title="已签发的 Key" description="列表只有元数据，不含明文与哈希。">
                    {loadError ? (
                        <Typography.Text type="danger">{loadError}</Typography.Text>
                    ) : (
                        <AdminDataTable<AdminSystemChannelApiKey>
                            table={{
                                rowKey: (item) => item.id,
                                size: "small",
                                loading,
                                dataSource: data?.keys ?? [],
                                pagination: false,
                                scroll: { x: 720 },
                                columns: [
                                    {
                                        title: "标签",
                                        dataIndex: "label",
                                        key: "label",
                                        render: (value: string, item: AdminSystemChannelApiKey) => (
                                            <div className="flex flex-col gap-0.5 py-0.5">
                                                <div className="flex items-center gap-2">
                                                    <span className="size-1.5 shrink-0 rounded-full" style={{ background: item.enabled ? "var(--admin-status-success)" : "var(--admin-text-muted)" }} aria-hidden="true" />
                                                    <span className="font-semibold" style={{ color: "var(--admin-text)" }}>
                                                        {value || "未命名"}
                                                    </span>
                                                </div>
                                                <span className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                                                    {item.enabled ? "可用" : "已吊销"}
                                                    {item.createdAt ? ` · 签发于 ${formatTime(item.createdAt)}` : ""}
                                                </span>
                                            </div>
                                        ),
                                    },
                                    { title: "归属用户", dataIndex: "userId", key: "userId", render: (value: string) => <span style={{ color: "var(--admin-text-secondary)" }}>{userName(value)}</span> },
                                    {
                                        title: "绑定渠道",
                                        dataIndex: "channels",
                                        key: "channels",
                                        render: (values: string[]) => <span style={{ color: "var(--admin-text-secondary)" }}>{values.length ? values.map(channelName).join("、") : "跟随渠道开关"}</span>,
                                    },
                                    {
                                        title: "频次上限",
                                        dataIndex: "rateLimitPerMinute",
                                        key: "rateLimitPerMinute",
                                        render: (value: number) => <span style={{ color: "var(--admin-text-secondary)" }}>{value > 0 ? `${value} 次/分钟` : "跟随账号统一限流"}</span>,
                                    },
                                    {
                                        title: "最近使用",
                                        dataIndex: "lastUsedAt",
                                        key: "lastUsedAt",
                                        render: (value?: string) => <span style={{ color: "var(--admin-text-muted)" }}>{formatTime(value)}</span>,
                                    },
                                    {
                                        title: "操作",
                                        key: "actions",
                                        align: "right",
                                        render: (_, item) =>
                                            item.enabled ? (
                                                <Button size="small" danger onClick={() => revoke(item)}>
                                                    吊销
                                                </Button>
                                            ) : (
                                                <span className="text-xs" style={{ color: "var(--admin-text-muted)" }}>
                                                    已吊销
                                                </span>
                                            ),
                                    },
                                ],
                            }}
                        />
                    )}
                </SettingsSectionCard>
            </div>

            <AdminModal title="签发渠道 API Key" open={issueOpen} onCancel={() => setIssueOpen(false)} onOk={() => void submitIssue()} confirmLoading={issuing} okText="签发" cancelText="取消" destroyOnHidden>
                <Form form={form} layout="vertical" className="pt-2">
                    <Form.Item name="userId" label="归属用户" rules={[{ required: true, message: "请选择归属用户" }]}>
                        <Select showSearch optionFilterProp="label" placeholder="选择这把 Key 归属的账号" options={references.users.map((user) => ({ value: user.id, label: user.displayName || user.username || user.id }))} />
                    </Form.Item>
                    <Form.Item name="label" label="标签">
                        <Input placeholder="例如：运营侧调用" maxLength={60} />
                    </Form.Item>
                    <Form.Item name="channels" label="绑定渠道" extra="留空表示跟随渠道开关；选定后这把 Key 只能在这些渠道上使用。">
                        <Select mode="multiple" allowClear placeholder="选择可用的系统渠道" options={references.channels.map((channel) => ({ value: channel.id, label: channel.name || channel.id }))} />
                    </Form.Item>
                    <Form.Item name="rateLimitPerMinute" label="调用频次上限（次/分钟）" extra="留空或 0 表示沿用账号维度的统一限流。">
                        <InputNumber min={0} max={10000} precision={0} className="w-full" />
                    </Form.Item>
                </Form>
            </AdminModal>

            <AdminModal title="API Key 已签发" open={Boolean(issuedKey)} onCancel={() => setIssuedKey("")} onOk={() => setIssuedKey("")} okText="我已保存" cancelButtonProps={{ style: { display: "none" } }} destroyOnHidden>
                <div className="flex flex-col gap-3 pt-2">
                    <Typography.Text type="secondary">明文只在这一次显示，关闭后无法再次查看。服务端只保存哈希。</Typography.Text>
                    <Typography.Paragraph copyable={{ text: issuedKey, tooltips: ["复制明文 Key", "已复制"] }} className="!mb-0">
                        <code className="break-all">{issuedKey}</code>
                    </Typography.Paragraph>
                    <Button icon={<Copy className="size-4" />} onClick={() => void copyIssuedKey()}>
                        复制明文
                    </Button>
                </div>
            </AdminModal>
        </AdminPageFrame>
    );
}
