import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { MemoryCategory, MemoryConfig, MemoryItem } from "../systems/memory/types";
import { maxMemories, retrieveRelevantMemories, similarMemory } from "../systems/memory/engine.ts";

interface MemoryStoreState extends MemoryConfig {
  memories: MemoryItem[];
}

interface MemoryStoreActions {
  addMemory: (item: {
    avatar?: string;
    category: MemoryCategory;
    content: string;
    importance?: number;
    source?: "auto" | "manual";
  }) => boolean;
  updateMemory: (
    id: string,
    updates: Partial<Pick<MemoryItem, "content" | "category" | "importance" | "avatar">>,
  ) => void;
  deleteMemory: (id: string) => void;
  restoreMemory: (item: MemoryItem) => boolean;
  clearAllMemories: () => void;
  setConfig: (cfg: Partial<MemoryConfig>) => void;
  getRelevantMemories: (query: string, avatar: string) => MemoryItem[];
  recordAccess: (ids: string[]) => void;
}

export const useMemoryStore = create<MemoryStoreState & MemoryStoreActions>()(
  persist(
    (set, get) => ({
      enabled: true,
      autoExtract: true,
      maxInjectCount: 4,
      memories: [],

      addMemory: ({ avatar, category, content, importance = 3, source = "manual" }) => {
        const cleanContent = content.trim();
        if (!cleanContent) return false;

        // 去重：如果已有非常接近的记忆内容，直接更新重要度和时间戳
        const existing = get().memories.find(
          (m) => m.avatar === avatar && similarMemory(m.content, cleanContent),
        );

        if (existing) {
          get().updateMemory(existing.id, {
            importance: Math.max(existing.importance, importance),
          });
          return true;
        }
        const current = get().memories;
        if (current.length >= maxMemories) return false;

        const newMem: MemoryItem = {
          id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          avatar,
          category,
          content: cleanContent,
          importance: Math.min(5, Math.max(1, importance)),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          lastAccessedAt: Date.now(),
          accessCount: 0,
          source,
        };

        set({ memories: [newMem, ...current] });
        return true;
      },

      updateMemory: (id, updates) => {
        set((s) => ({
          memories: s.memories.map((m) => (m.id === id ? { ...m, ...updates, updatedAt: Date.now() } : m)),
        }));
      },

      deleteMemory: (id) => {
        set((s) => ({
          memories: s.memories.filter((m) => m.id !== id),
        }));
      },

      restoreMemory: (item) => {
        const { memories } = get();
        if (memories.length >= maxMemories) return false;
        if (memories.some((m) =>
          m.id === item.id || (m.avatar === item.avatar && similarMemory(m.content, item.content))
        )) return false;
        set({ memories: [item, ...memories] });
        return true;
      },

      clearAllMemories: () => {
        set({ memories: [] });
      },

      setConfig: (cfg) => {
        set((s) => ({ ...s, ...cfg }));
      },

      getRelevantMemories: (query: string, avatar: string) => {
        const { enabled, memories, maxInjectCount } = get();
        if (!enabled || memories.length === 0) return [];
        return retrieveRelevantMemories(query, memories, avatar, maxInjectCount);
      },

      recordAccess: (ids: string[]) => {
        if (!ids || ids.length === 0) return;
        const now = Date.now();
        set((s) => ({
          memories: s.memories.map((m) =>
            ids.includes(m.id) ? { ...m, lastAccessedAt: now, accessCount: m.accessCount + 1 } : m,
          ),
        }));
      },
    }),
    {
      name: "aeri_memory_palace",
      partialize: (s) => ({
        enabled: s.enabled,
        autoExtract: s.autoExtract,
        maxInjectCount: s.maxInjectCount,
        memories: s.memories,
      }),
    },
  ),
);
