import { pets } from "../animation/animations.ts";
import { companion, species } from "../companion/growth.ts";
import { dateLabel, markdownBody } from "../markdown.ts";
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
