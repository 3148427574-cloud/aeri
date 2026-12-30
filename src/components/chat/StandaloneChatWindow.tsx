import { useGrowthStore } from "../../stores/useGrowthStore";
import { companion } from "../../systems/companion/growth";
import { personas } from "../../systems/ai/personas";
import { relationshipLabel } from "../../systems/ai/relationship";
import { sendMotion } from "../../tauri/motion";
import ConfirmButton from "../ConfirmButton";
import { useMemo, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emitTo } from "@tauri-apps/api/event";
import { useChatStore } from "../../stores/useChatStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useAudioStore } from "../../stores/useAudioStore";
import { useHardwareStore } from "../../stores/useHardwareStore";
import { useConnectionStore } from "../../stores/useSettingsStore";
import { desktop, openSettings } from "../../tauri/windows";
import { useAvatar } from "../pet/avatars";
import Icon from "../settings/Icon";
import s from "./Chat.module.css";

function timeLabel(timestamp: number) {
  const date = new Date(timestamp);
  const today = new Date().toDateString() === date.toDateString();
  return date.toLocaleString("zh-CN", {
    month: today ? undefined : "short",
    day: today ? undefined : "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function StandaloneChatWindow({ compact = false }: { compact?: boolean }) {
  const {
    messages: allMessages,
    isStreaming,
    currentReply,
    sendMessage,
    clearMessages,
    closeChat,
  } = useChatStore();
  const { userName, userAvatar, petName, petAvatar } = useProfileStore();
  const pet = companion(petAvatar);
  const growth = useGrowthStore((s) => pet && s[pet]);
  const relationship = pet && growth ? relationshipLabel(pet, growth.data) : "自定义伙伴";
  const messages = useMemo(
    () => allMessages.filter((m) => !m.avatar || m.avatar === petAvatar),
    [allMessages, petAvatar],
  );
  const { ttsEnabled, toggleTts, outputChannel, toggleOutputChannel, speak } = useAudioStore();
  const { connected, isConnecting, connect, disconnect, errorMessage } = useHardwareStore();
  const { config, provider, local } = useConnectionStore();
  const isLocal = provider === "local";
  const greeting = pet ? personas[pet].greet(petName) : userName + "你好，我是 " + petName + "。想聊点什么？";
  const image = useAvatar();
  const [text, setText] = useState("");
  const feed = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const hardware = outputChannel === "hardware";

  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages, currentReply]);

  useEffect(() => {
    if (compact) return;
    const sync = () =>
      sendMotion(
        document.hasFocus() && document.activeElement === input.current ? "input-focus" : "input-blur",
      );
    window.addEventListener("blur", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("blur", sync);
      window.removeEventListener("focus", sync);
    };
  }, [compact]);

  function close() {
    if (!compact) sendMotion("input-blur");
    if (compact) closeChat();
    else if (desktop) void invoke("close_chat_window");
    else location.href = "./";
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || isStreaming) return;
    void sendMessage(text);
    if (desktop && !compact) void emitTo("main", "aeri-pet-sync");
    setText("");
    input.current?.focus();
  }

  return (
    <div
      className={s.chat}
      data-compact={compact}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.nativeEvent.isComposing) close();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <header data-tauri-drag-region>
        <button className={s.portrait} title="编辑个人资料" onClick={() => openSettings("user")}>
          <img src={image} alt={petName} />
        </button>
        <div className={s.identity} data-tauri-drag-region>
          <strong data-tauri-drag-region>{petName} 聊天室</strong>
          {!compact && (
            <div className={s.relationship} data-tauri-drag-region>
              <span>{relationship}</span>
              <small data-local={isLocal}>{isLocal ? "本地" : "云端"}</small>
            </div>
          )}
        </div>
        <button title="对话设置" onClick={() => openSettings("chat")}>
          <Icon name="gear" size={17} />
        </button>
        <ConfirmButton
          title="清空聊天记录"
          disabled={!messages.length || isStreaming}
          question="清空当前伙伴的聊天和旧版共享记录？其他伙伴的专属聊天与长期记忆将保留。"
          confirm="清空"
          onConfirm={clearMessages}
        >
          <Icon name="remove" size={16} />
        </ConfirmButton>
        <button title="关闭对话" onClick={close}>
          <Icon name="close" size={17} />
        </button>
      </header>
      {!compact && (
        <div className={s.tools}>
          <button
            title={connected ? "断开开发板" : "连接开发板"}
            disabled={!desktop || isConnecting}
            onClick={() => (connected ? disconnect() : connect())}
          >
            <i data-on={connected} />
            {connected ? "已连接" : isConnecting ? "连接中" : "未连接"}
          </button>
          <button aria-pressed={ttsEnabled} onClick={toggleTts}>
            <Icon name="sound" size={14} />
            {ttsEnabled ? "朗读" : "静音"}
          </button>
          <button title="切换输出设备" onClick={toggleOutputChannel}>
            {hardware ? "SM 模块" : "电脑"}
          </button>
          <button
            title={hardware && !connected ? "请先连接开发板" : "试听语音"}
            disabled={!ttsEnabled || (hardware && !connected)}
            onClick={() => speak("你好呀，我是" + petName + "！")}
          >
            试听
          </button>
        </div>
      )}
      <div className={s.feed} ref={feed} role="log">
        {messages.map((msg, i) => {
          const mine = msg.role === "user";
          const showTime = msg.timestamp && (!i || msg.timestamp - (messages[i - 1].timestamp || 0) > 180000);
          return (
            <div key={msg.id ?? i}>
              {showTime && msg.timestamp && <time>{timeLabel(msg.timestamp)}</time>}
              <div className={s.message} data-mine={mine}>
                {!mine && (
                  <span>
                    <img src={image} alt={petName} />
                  </span>
                )}
                <p title={msg.timestamp ? timeLabel(msg.timestamp) : undefined}>{msg.content}</p>
                {mine && (
                  <span title={userName}>
                    {/^(data:image\/|https?:)/.test(userAvatar) ? (
                      <img src={userAvatar} alt={userName} />
                    ) : (
                      userAvatar
                    )}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {!messages.some((m) => m.avatar === petAvatar) && (
          <div className={s.message}>
            <span>
              <img src={image} alt={petName} />
            </span>
            <p className={s.greeting}>{greeting}</p>
          </div>
        )}
        {isStreaming && (
          <div className={s.message}>
            <span>
              <img src={image} alt={petName} />
            </span>
            <p>{currentReply || "思考中…"}</p>
          </div>
        )}
        {(isLocal ? !local.model : !config.apiKey) && (
          <button className={s.setup} onClick={() => openSettings("chat")}>
            {isLocal ? "选择本地模型，开始聊天" : "设置 API 密钥，开始聊天"} <Icon name="right" size={13} />
          </button>
        )}
        {errorMessage && (
          <button className={s.setup} onClick={() => openSettings("chip")}>
            检查硬件连接
            <Icon name="right" size={13} />
          </button>
        )}
      </div>
      <form onSubmit={send}>
        <input
          ref={input}
          autoFocus={compact}
          onFocus={() => !compact && sendMotion("input-focus")}
          onBlur={() => !compact && sendMotion("input-blur")}
          aria-label="输入消息"
          placeholder="输入消息…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
          }}
        />
        <button disabled={!text.trim() || isStreaming}>发送</button>
      </form>
    </div>
  );
}
