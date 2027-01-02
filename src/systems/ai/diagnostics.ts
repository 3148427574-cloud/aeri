import { dateLabel, pad, redact } from "../markdown.ts";
import type { Connection } from "./connection.ts";

type Settings = Pick<Connection, "provider" | "config" | "local"> & {
  security: "secure" | "preview" | "session";
};
export type ConnectionCheck = { ok: boolean; latencyMs?: number; error?: string };
type Diagnostics = Settings & {
  desktop: boolean;
  version: string;
  lastCheck?: ConnectionCheck;
  checkedAt?: Date;
};

const hidden = "【已隐藏】";

export function endpointHost(rawUrl: string): string {
  const raw = rawUrl.trim();
  if (!raw) return "未配置";
  if (!/^https?:\/\/[^/\\\s]/i.test(raw) || /[\s\\]/.test(raw)) return "地址无效";
  try {
    return new URL(raw).host;
  } catch {
    return "地址无效";
  }
}

export function sanitizeDiagnosticText(text: string, apiKey = ""): string {
  // Handle file URLs with spaces before Markdown URL redaction can split the path.
  const clean = redact(text.replace(/\bfile:\/\/[^\r\n]*/gi, hidden), apiKey.trim())
    .replace(/(?:[?&][^\s=]+=|\b[a-z]:[\\/]+users[\\/]+|\/(?:users|home)\/)[^\n]*/gi, hidden)
    // A bearer token can contain characters beyond the Markdown filter's token alphabet.
    .replace(/(?:\bbearer\s+|\bsk[-_]|【已隐藏】)[^\s，。]+/gi, hidden)
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > 160 ? clean.slice(0, 159) + "…" : clean;
}

function safeHost(baseUrl: string, apiKey: string) {
  const host = endpointHost(baseUrl);
  // URL parsing lowercases hostnames. Keep loopback hosts intact, unlike free-form URLs.
  const key = apiKey.trim().toLowerCase();
  return (key && host.includes(key)) || /\bsk[-_]/i.test(host) ? hidden : host;
}

export function connectionSummary({ provider, config, local, security }: Settings) {
  const key = config.apiKey.trim();
  if (provider === "local") {
    const model = local.model.trim();
    return {
      mode: "local" as const,
      badge: model ? "本地离线" : "待选模型",
      title: model ? "本地模型已就绪 · " + sanitizeDiagnosticText(model, key) : "本地模式 · 尚未选择模型",
      detail: model
        ? "本机地址 " + safeHost(local.baseUrl, key) + " · 对话与记忆均在本地完成"
        : "请先扫描本机模型（Ollama / LM Studio）或手动填写模型名。",
    };
  }
  if (!key) {
    return {
      mode: "offline" as const,
      badge: "离线陪伴",
      title: "离线陪伴模式 · 无需密钥即可对话",
      detail: "未填写云端密钥时自动使用五宠离线陪伴语；随时可填密钥或切到本地模型。",
    };
  }
  return {
    mode: "cloud" as const,
    badge: "云端就绪",
    title: "云端模型已就绪 · " + (sanitizeDiagnosticText(config.model, key) || "未填模型"),
    detail: "接口主机 " + safeHost(config.baseUrl, key) + " · " +
      (security === "secure" ? "密钥已由系统钥匙串加密" : "密钥仅在当前窗口有效"),
  };
}

export function formatDiagnostics(input: Diagnostics): string {
  const { config, local, security, desktop, version, checkedAt = new Date(), lastCheck } = input;
  const { mode } = connectionSummary(input);
  const target = mode === "local" ? local : config;
  const clean = (text: string) => sanitizeDiagnosticText(text, config.apiKey);
  const modes = { offline: "离线陪伴", cloud: "云端 API", local: "本地模型" };
  const storage = {
    offline: "未配置（离线陪伴）",
    cloud: security === "secure" ? "已配置（系统钥匙串加密）" : "已配置（仅本窗口有效）",
    local: "本地模式无需密钥",
  };
  let result = "未测试";
  if (lastCheck) {
    result = lastCheck.ok
      ? "已通过" + (lastCheck.latencyMs == null ? "" : " · " + Math.round(lastCheck.latencyMs) + "ms")
      : "失败（" + (clean(lastCheck.error ?? "") || "未知错误") + "）";
  }
  return [
    "Aeri 连接诊断 (v" + clean(version) + ")",
    "本地时间：" + dateLabel(checkedAt) + " " + pad(checkedAt.getHours()) + ":" + pad(checkedAt.getMinutes()),
    "运行环境：" + (desktop ? "桌面版" : "浏览器预览"),
    "生效模式：" + modes[mode],
    "接口主机：" + safeHost(target.baseUrl, config.apiKey),
    "模型名称：" + (clean(target.model) || "未填模型"),
    "密钥与存储：" + storage[mode],
    "最近连接测试：" + result,
  ].join("\n");
}

export type ReplyStyle = "friendly" | "brief" | "calm";

const styleLabels: Record<ReplyStyle, string> = {
  friendly: "活泼可爱",
  brief: "简明直接",
  calm: "温柔平和",
};

export function formatChatPreferencesSummary({
  style,
  history,
  memoryEnabled,
  maxInjectCount,
  growthInChat,
}: {
  style: ReplyStyle;
  history: boolean;
  memoryEnabled: boolean;
  maxInjectCount: number;
  growthInChat: boolean;
}): string {
  const styleLabel = styleLabels[style] ?? styleLabels.friendly;
  const historyText = history ? "关联最近 10 条对话" : "不关联历史对话";
  const inject = Number.isFinite(maxInjectCount) ? Math.min(10, Math.max(1, Math.trunc(maxInjectCount))) : 1;
  const memoryText = memoryEnabled
    ? `长期记忆开（最多 ${inject} 条${growthInChat ? " · 含性格摘要" : ""}）`
    : "长期记忆关";
  return `${styleLabel} · ${historyText} · ${memoryText}`;
}

export function formatChatPreferencesText(input: {
  style: ReplyStyle;
  history: boolean;
  memoryEnabled: boolean;
  maxInjectCount: number;
  growthInChat: boolean;
}): string {
  const styleLabel = styleLabels[input.style] ?? styleLabels.friendly;
  const historyText = input.history ? "开启（最近 10 条）" : "关闭";
  const inject = Number.isFinite(input.maxInjectCount) ? Math.min(10, Math.max(1, Math.trunc(input.maxInjectCount))) : 1;
  const memoryText = input.memoryEnabled
    ? `开启（最多引用 ${inject} 条 · 性格融入${input.growthInChat ? "开" : "关"}）`
    : "关闭";
  return `Aeri 聊天偏好（${styleLabel}）\n关联最近对话：${historyText} · 长期记忆：${memoryText}`;
}
