import { useProfileStore } from "./useProfileStore";
import { remember } from "./useGrowthStore";
import { companion } from "../systems/companion/growth";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { streamChat, type ChatMessage } from "../systems/ai/chat";
import { useConnectionStore, useSettingsStore } from "./useSettingsStore";
import { usePetStore } from "./usePetStore";
import { useMemoryStore } from "./useMemoryStore";
import { extractMemoriesFromConversation } from "../systems/memory/engine";
import { useAudioStore } from "./useAudioStore";

interface ChatState {
  messages: ChatMessage[];
  isStreaming: boolean;
  currentReply: string;
  showInput: boolean;
}

interface ChatActions {
  sendMessage: (text: string) => Promise<void>;
  toggleInput: () => void;
  openChat: () => void;
  closeChat: () => void;
  clearReply: () => void;
  clearMessages: () => void;
  addAssistantMessage: (text: string) => void;
}

// A restored message is conversation history, not a new reply for the pet bubble.
let initialLoad = true;
export const useChatStore = create<ChatState & ChatActions>()(
  persist(
    (set, get) => ({
      messages: [
        {
          id: "msg_init_01",
          role: "assistant",
          content: "主人你好呀！我是 Aeri，随时准备陪你聊天~ (｡･ω･｡)",
          timestamp: Date.now() - 3600000,
        },
      ],
      isStreaming: false,
      currentReply: "",
      showInput: false,
      sendMessage: async (text: string) => {
        const { messages } = get();
        const avatar = useProfileStore.getState().petAvatar;
        const pet = companion(avatar);
        const { config, city } = useConnectionStore.getState();
        const trimmed = text.trim();
        if (!trimmed || get().isStreaming) return;

        // 用户互动 → 情绪事件
        usePetStore.getState().emitEmotionEvent({ type: "user_interaction" });

        const userMsg: ChatMessage = {
          id: `msg_${Date.now()}_u`,
          avatar,
          role: "user",
          content: trimmed,
          timestamp: Date.now(),
        };

        const newMessages = [...messages, userMsg];
        set({
          messages: newMessages,
          isStreaming: true,
          currentReply: "",
        });

        try {
          let reply = "";
          for await (const chunk of streamChat(
            config,
            useSettingsStore.getState().history ? messages.filter((m) => m.avatar === avatar) : [],
            trimmed,
            city || undefined,
          )) {
            reply += chunk;
            if (useProfileStore.getState().petAvatar === avatar) set({ currentReply: reply });
          }

          const assistantMsg: ChatMessage = {
            id: `msg_${Date.now()}_a`,
            role: "assistant",
            avatar,
            content: reply,
            timestamp: Date.now(),
          };

          set({
            messages: [...get().messages, assistantMsg],
          });

          if (pet && reply.trim()) remember(pet, "chat");

          // 甜妹音语音合成朗读
          if (useProfileStore.getState().petAvatar === avatar) useAudioStore.getState().speak(reply);

          // AI 回复完成 → 积极聊天事件
          if (useProfileStore.getState().petAvatar === avatar && reply.trim())
            usePetStore.getState().emitEmotionEvent({ type: "chat_positive" });

          // 异步记忆萃取 (后台运行，不阻塞用户UI体验)
          const memoryStore = useMemoryStore.getState();
          if (memoryStore.enabled && memoryStore.autoExtract && reply) {
            extractMemoriesFromConversation(trimmed, reply, config)
              .then((newMemories) => {
                if (!useMemoryStore.getState().enabled || !useMemoryStore.getState().autoExtract) return;
                for (const item of newMemories) {
                  memoryStore.addMemory({
                    category: item.category,
                    content: item.content,
                    importance: item.importance,
                    avatar,
                    source: "auto",
                  });
                }
              })
              .catch(() => {});
          }
        } catch (err) {
          const errMsg = `(出错了: ${String(err)})`;
          set({
            currentReply: useProfileStore.getState().petAvatar === avatar ? errMsg : "",
            messages: [
              ...get().messages,
              {
                id: `msg_${Date.now()}_err`,
                role: "assistant",
                avatar,
                content: errMsg,
                timestamp: Date.now(),
              },
            ],
          });
        } finally {
          set({ isStreaming: false });
        }
      },

      toggleInput: () => set((s) => ({ showInput: !s.showInput })),
      openChat: () => set({ showInput: true }),
      closeChat: () => set({ showInput: false }),

      clearReply: () => {
        useAudioStore.getState().stop();
        set({ currentReply: "" });
      },

      clearMessages: () => {
        useAudioStore.getState().stop();
        const avatar = useProfileStore.getState().petAvatar;
        set({ messages: get().messages.filter((m) => m.avatar && m.avatar !== avatar), currentReply: "" });
      },

      addAssistantMessage: (text: string) => {
        const assistantMsg: ChatMessage = {
          id: `msg_${Date.now()}_a`,
          role: "assistant",
          avatar: useProfileStore.getState().petAvatar,
          content: text,
          timestamp: Date.now(),
        };
        set((state) => ({
          currentReply: text,
          messages: [...state.messages, assistantMsg],
        }));
        useAudioStore.getState().speak(text);
      },
    }),
    {
      name: "aeri_chat_store",
      onRehydrateStorage: () => () => {
        initialLoad = false;
      },
      partialize: (state) => ({
        messages: state.messages.slice(-80), // 持久化最近 80 条聊天记录
      }),
      merge: (persisted, current) => {
        const messages = (persisted as { messages?: ChatMessage[] } | null)?.messages;
        if (!Array.isArray(messages)) return current;
        const last = messages[messages.length - 1];
        const incoming =
          !initialLoad &&
          last?.role === "assistant" &&
          (!last.avatar || last.avatar === useProfileStore.getState().petAvatar) &&
          !current.messages.some((m) => m.id === last.id);
        return {
          ...current,
          messages,
          currentReply: !last ? "" : incoming ? last.content : current.currentReply,
        };
      },
    },
  ),
);
