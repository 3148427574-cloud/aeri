import type { MemoryCategory, MemoryItem } from "./types";

export type MemorySort = "recent" | "importance" | "oldest";

export const memorySortLabels: Record<MemorySort, string> = {
  recent: "最近更新",
  importance: "重要度优先",
  oldest: "最早记录",
};

export const CORE_MEMORY_IMPORTANCE = 4;

export function isCoreMemory(item: Pick<MemoryItem, "importance">): boolean {
  return Number.isFinite(item.importance) && item.importance >= CORE_MEMORY_IMPORTANCE;
}

export function countCoreMemories(items: readonly Pick<MemoryItem, "importance">[]): number {
  let count = 0;
  for (const item of items) {
    if (isCoreMemory(item)) count++;
  }
  return count;
}

export function memoryCategoryCounts(
  items: readonly Pick<MemoryItem, "category">[],
): Record<MemoryCategory, number> {
  const counts: Record<MemoryCategory, number> = {
    profile: 0,
    preference: 0,
    habit: 0,
    fact: 0,
    interaction: 0,
  };
  for (const item of items) {
    if (Object.prototype.hasOwnProperty.call(counts, item.category)) counts[item.category]++;
  }
  return counts;
}

export function sortMemories(items: readonly MemoryItem[], sortBy: MemorySort): MemoryItem[] {
  return [...items].sort((a, b) => {
    switch (sortBy) {
      case "recent":
        return b.updatedAt - a.updatedAt || b.createdAt - a.createdAt;
      case "importance":
        return b.importance - a.importance || b.updatedAt - a.updatedAt;
      case "oldest":
        return a.createdAt - b.createdAt || a.updatedAt - b.updatedAt;
    }
  });
}

export const memoryTemplates = [
  {
    label: "饮品与口味", category: "preference", importance: 3,
    content: "平时喜欢喝温水或热茶，晚上尽量不喝咖啡",
  },
  {
    label: "作息习惯", category: "habit", importance: 4,
    content: "工作日通常晚上十一点半前准备休息",
  },
  {
    label: "工作与学习", category: "profile", importance: 3,
    content: "常用电脑写代码和阅读，专注时喜欢安静陪伴",
  },
  {
    label: "互动偏好", category: "preference", importance: 4,
    content: "累了的时候希望伙伴温柔鼓励，不必说太多道理",
  },
] as const satisfies readonly (Pick<MemoryItem, "category" | "importance" | "content"> & { label: string })[];
