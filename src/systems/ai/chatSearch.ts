import type { ChatMessage } from "./chat";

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
