import { pets } from "../animation/animations.ts";
import { companion, species } from "../companion/growth.ts";
import { dateLabel, markdownBody, redact } from "../markdown.ts";
import { CATEGORY_LABELS, maxMemories, type MemoryItem } from "./types.ts";

const owners = ["shared", ...pets, "custom"] as const;
const labels = { shared: "全员共享", ...species, custom: "自定义" };

export function memoryOwner({ avatar }: MemoryItem) {
  return !avatar || avatar === "shared" ? "shared" : companion(avatar) ?? "custom";
}

export function memoryScopeCounts(memories: MemoryItem[]) {
  const total = memories.length;
  const byOwner: Record<string, number> = {};
  let shared = 0;
  for (const memory of memories) {
    const owner = memoryOwner(memory);
    if (owner === "shared") shared++;
    else byOwner[owner] = (byOwner[owner] ?? 0) + 1;
  }
  return { total, shared, byOwner, percent: Math.min(100, total * 100 / maxMemories) };
}

export function formatMemoriesMarkdown(
  { memories, scope, now, preserveOrder }: {
    memories: MemoryItem[]; scope?: string; now: Date; preserveOrder?: boolean;
  },
  runtimeKey = "",
) {
  const safeScope = owners.find((owner) => owner === scope) ?? "all";
  const date = dateLabel(now);
  const key = runtimeKey.trim();
  const parts = ["# Aeri 记忆库", `导出日期：${date}`];
  // A sorted view may revisit an owner. Keep adjacent entries under one heading.
  const ordered = preserveOrder ? memories : owners.flatMap((owner) =>
    memories.filter((memory) => memoryOwner(memory) === owner));
  let previousOwner;
  for (const memory of ordered) {
    const owner = memoryOwner(memory);
    if (safeScope !== "all" && safeScope !== owner) continue;
    if (owner !== previousOwner) parts.push(`## ${labels[owner]}`);
    previousOwner = owner;
    const category = Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, memory.category)
      ? CATEGORY_LABELS[memory.category].name : "未分类";
    const importance = Number.isInteger(memory.importance) ? memory.importance : 3;
    const source = memory.source === "manual" ? "手动添加" : "自动归纳";
    parts.push(`**${category} · 重要度 ${importance} · ${source}**`, markdownBody(memory.content, key));
  }
  return {
    filename: `aeri-memories-${safeScope}-${date.replace(/-/g, "")}.md`,
    content: parts.join("\n\n") + "\n",
  };
}

function cleanSummaryLine(value: string, key: string) {
  const withoutPaths = value.replace(/(^|\s)\S*[\\/].*/g, "$1【已隐藏】");
  const clean = redact(withoutPaths, key).replace(/\s+/g, " ").trim();
  return redact(clean, key);
}

export function formatMemoriesSummaryText(
  { memories, scope, category, coreOnly, query, maxItems = 8 }: {
    memories: MemoryItem[];
    scope?: string;
    category?: string;
    coreOnly?: boolean;
    query?: string;
    maxItems?: number;
  },
  runtimeKey = "",
): string {
  const key = runtimeKey.trim();
  const safeScope = owners.find((owner) => owner === scope);
  const tags = [safeScope ? labels[safeScope] : "全部伙伴"];
  if (coreOnly) tags.push("核心记忆");
  if (category && Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)) {
    tags.push(CATEGORY_LABELS[category as keyof typeof CATEGORY_LABELS].name);
  }
  const cleanQuery = query ? cleanSummaryLine(query, key) : "";
  if (cleanQuery) tags.push(`关键词「${cleanQuery}」`);
  const limit = Number.isInteger(maxItems) && maxItems > 0 ? maxItems : 8;
  const lines = [`Aeri 记忆摘要（${tags.join(" · ")} · ${memories.length} 条）`];
  if (!memories.length) {
    lines.push("当前筛选下还没有记忆。");
    return lines.join("\n");
  }
  for (const memory of memories.slice(0, limit)) {
    const cat = Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, memory.category)
      ? CATEGORY_LABELS[memory.category].name
      : "未分类";
    const importance = Number.isInteger(memory.importance) ? memory.importance : 3;
    const body = cleanSummaryLine(memory.content, key) || "（空白记录）";
    lines.push(`- [${cat} · 重要度 ${importance}] ${body}`);
  }
  const rest = memories.length - limit;
  if (rest > 0) lines.push(`……其余 ${rest} 条请点「导出」查看完整清单`);
  return lines.join("\n");
}
