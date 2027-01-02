import type { ChatMessage } from "./chat";
import { pad, redact } from "../markdown.ts";

export type HighlightPart = { text: string; hit: boolean };
export type ChatRoleFilter = "all" | "user" | "assistant";

export function isChatSearchShortcut(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
}): boolean {
  return (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey &&
    !event.isComposing && event.key.toLowerCase() === "f";
}

export function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ").toLowerCase();
}

export function filterChatMessages<T extends Pick<ChatMessage, "content"> & Partial<Pick<ChatMessage, "role">>>(
  messages: readonly T[],
  query: string,
  role: ChatRoleFilter = "all",
): T[] {
  const needle = normalizeQuery(query);
  return messages.filter((msg) =>
    (role === "all" || msg.role === role) && (!needle || msg.content.toLowerCase().includes(needle)),
  );
}

// Pure plain-text segmentation so React renders safe <mark> nodes with zero raw HTML.
export function splitHighlight(content: string, query: string): HighlightPart[] {
  const needle = normalizeQuery(query);
  if (!needle || !content) return content ? [{ text: content, hit: false }] : [];
  const lower = content.toLowerCase();
  const parts: HighlightPart[] = [];
  let cursor = 0;
  while (cursor < content.length) {
    const found = lower.indexOf(needle, cursor);
    if (found === -1) {
      parts.push({ text: content.slice(cursor), hit: false });
      break;
    }
    if (found > cursor) {
      parts.push({ text: content.slice(cursor, found), hit: false });
    }
    parts.push({ text: content.slice(found, found + needle.length), hit: true });
    cursor = found + needle.length;
  }
  return parts;
}

export function lastUserMessage<T extends Pick<ChatMessage, "role" | "content">>(
  messages: readonly T[],
): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user" && messages[i].content.trim()) {
      return messages[i].content;
    }
  }
  return undefined;
}

const roleLabels: Record<ChatRoleFilter, string> = {
  all: "全部发言",
  user: "仅看我",
  assistant: "仅看伙伴",
};

function cleanChatLine(value: string, key: string) {
  const withoutPaths = value.replace(/(^|\s)\S*[\\/].*/g, "$1【已隐藏】");
  const clean = redact(withoutPaths, key).replace(/\s+/g, " ").trim();
  return redact(clean, key);
}

export function formatFilteredChatText(
  { petName, userName, messages, query = "", role = "all" }: {
    petName: string;
    userName: string;
    messages: readonly Pick<ChatMessage, "role" | "content" | "timestamp">[];
    query?: string;
    role?: ChatRoleFilter;
  },
  runtimeKey = "",
): string {
  const key = runtimeKey.trim();
  const pet = cleanChatLine(petName, key) || "Aeri";
  const user = cleanChatLine(userName, key) || "我";
  const cleanQuery = cleanChatLine(query, key);
  const tags = [roleLabels[role] ?? roleLabels.all];
  if (cleanQuery) tags.push(`关键词「${cleanQuery}」`);
  const lines = [`${pet} 聊天筛选结果（${tags.join(" · ")} · ${messages.length} 条）`];
  if (!messages.length) {
    lines.push("当前筛选下没有匹配的聊天记录。");
    return lines.join("\n");
  }
  for (const msg of messages) {
    const at = new Date(msg.timestamp ?? NaN);
    const stamp = Number.isFinite(at.getTime()) ? `[${pad(at.getHours())}:${pad(at.getMinutes())}] ` : "";
    const speaker = msg.role === "user" ? user : pet;
    const body = cleanChatLine(msg.content, key) || "（空白消息）";
    lines.push(`${stamp}${speaker}：${body}`);
  }
  return lines.join("\n");
}
