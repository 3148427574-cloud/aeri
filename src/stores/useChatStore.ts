import { activeTarget, type ModelTarget } from "../systems/ai/connection";
import { generateOfflineReply, isOfflineChatMode } from "../systems/ai/offlineChat";
import { sendMotion } from "../tauri/motion";
import { todayKey } from "../systems/water/journal";
import { useWaterStore } from "./useWaterStore";
import { useProfileStore } from "./useProfileStore";
import { remember } from "./useGrowthStore";
import { companion } from "../systems/companion/growth";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ChatMessage } from "../systems/ai/chat";
import { useConnectionStore, useKeyStatus, useSettingsStore } from "./useSettingsStore";
import { usePetStore } from "./usePetStore";
import { useMemoryStore } from "./useMemoryStore";
import { extractMemoriesFromConversation, maxMemories } from "../systems/memory/engine";
import { useAudioStore } from "./useAudioStore";

// Desktop hydration restores the origin-bound Keychain value into activeTarget.
// A blank public config alone does not establish that no key is stored.
export function chatMode(target: ModelTarget, status: ReturnType<typeof useKeyStatus.getState>["status"]) {
  if (target.provider === "local") return "local";
  if (status === "loading" || status === "failed") return status;
  return isOfflineChatMode(target) ? "offline" : "cloud";
}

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
let pending: AbortController | undefined;
let generation = 0;
export function restoreChat() {
  generation++;
  pending?.abort();
  initialLoad = true;
  void useChatStore.persist.rehydrate();
}
export const useChatStore = create<ChatState & ChatActions>()(
  persist(
    (set, get) => ({
      messages: [],
      isStreaming: false,
      currentReply: "",
      showInput: false,
      sendMessage: async (text: string) => {
        const { messages } = get();
        const { petAvatar: avatar, petName, userName } = useProfileStore.getState();
        const pet = companion(avatar);
        const connection = useConnectionStore.getState();
        const target = activeTarget(connection);
        const trimmed = text.trim();
        const mode = chatMode(target, useKeyStatus.getState().status);
        if (!trimmed || get().isStreaming || mode === "loading" || mode === "failed") return;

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

        const epoch = generation;
        const controller = new AbortController();
        pending = controller;
        const cancel = () => {
          controller.abort();
          set({ currentReply: "", isStreaming: false });
        };
        const stopPet = useProfileStore.subscribe((p) => {
          if (!controller.signal.aborted && p.petAvatar !== avatar) cancel();
        });
        const stopProvider = useConnectionStore.subscribe((c) => {
          if (!controller.signal.aborted && c.provider !== target.provider) cancel();
        });
        try {
          let reply = "";
          if (mode === "offline") {
            const { journal, error } = useWaterStore.getState();
            const response = generateOfflineReply({
              pet, text: trimmed, petName, userName,
              focusMinutes: useSettingsStore.getState().focusMinutes,
              todayCups: error ? undefined : journal.history[todayKey()],
            });
            reply = response.reply;
            set({ currentReply: reply });
            sendMotion(response.action);
          } else {
            const { streamChat } = await import("../systems/ai/chat");
            if (controller.signal.aborted) return;
            for await (const chunk of streamChat(
              target,
              useSettingsStore.getState().history
                ? messages.filter((m) => m.avatar === avatar && !m.id?.endsWith("_err"))
                : [],
              trimmed,
              controller.signal,
              connection.city || undefined,
            )) {
              if (controller.signal.aborted) return;
              reply += chunk;
              if (useProfileStore.getState().petAvatar === avatar) set({ currentReply: reply });
            }
          }

          if (controller.signal.aborted) return;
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
          if (useProfileStore.getState().petAvatar === avatar)
            useAudioStore.getState().speak(reply, mode === "offline");

          // AI 回复完成 → 积极聊天事件
          if (useProfileStore.getState().petAvatar === avatar && reply.trim())
            usePetStore.getState().emitEmotionEvent({ type: "chat_positive" });

          // 异步记忆萃取 (后台运行，不阻塞用户UI体验)
          if (mode === "offline") return;
          const memoryStore = useMemoryStore.getState();
          if (
            memoryStore.enabled &&
            memoryStore.autoExtract &&
            memoryStore.memories.length < maxMemories &&
            reply
          ) {
            extractMemoriesFromConversation(trimmed, target, avatar, petName)
              .then((newMemories) => {
                if (generation !== epoch || !useMemoryStore.getState().enabled || !useMemoryStore.getState().autoExtract) return;
                for (const item of newMemories) {
                  memoryStore.addMemory({
                    category: item.category,
                    content: item.content,
                    importance: item.importance,
                    avatar: item.avatar,
                    source: "auto",
                  });
                }
              })
              .catch(() => {});
          }
        } catch (err) {
          if (controller.signal.aborted) return;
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
          if (pending === controller) pending = undefined;
          stopPet();
          stopProvider();
          if (!controller.signal.aborted) set({ isStreaming: false });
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
        const saved = (persisted as { messages?: ChatMessage[] } | null)?.messages;
        if (!Array.isArray(saved)) return current;
        const messages = saved.filter((m) => m.id !== "msg_init_01");
        const last = messages[messages.length - 1];
        const incoming =
          !initialLoad &&
          last?.role === "assistant" &&
          (!last.avatar || last.avatar === useProfileStore.getState().petAvatar) &&
          !current.messages.some((m) => m.id === last.id);
        return {
          ...current,
          messages,
          ...(initialLoad && { isStreaming: false }),
          currentReply: initialLoad || !last ? "" : incoming ? last.content : current.currentReply,
        };
      },
    },
  ),
);
