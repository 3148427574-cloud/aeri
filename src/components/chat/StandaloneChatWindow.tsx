import { useGrowthStore } from "../../stores/useGrowthStore";
import { companion } from "../../systems/companion/growth";
import { personas } from "../../systems/ai/personas";
import { relationshipLabel } from "../../systems/ai/relationship";
import { sendMotion } from "../../tauri/motion";
import ConfirmButton from "../ConfirmButton";
import { Fragment, useMemo, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emitTo } from "@tauri-apps/api/event";
import { chatMode, useChatStore } from "../../stores/useChatStore";
import { activeTarget } from "../../systems/ai/connection";
import {
  type ChatRoleFilter, filterChatMessages, formatFilteredChatText, isChatSearchShortcut, lastUserMessage,
  normalizeQuery, splitHighlight,
} from "../../systems/ai/chatSearch";
import { chatStarters, formatChatMarkdown, isExportableMessage } from "../../systems/ai/offlineChat";
import { useProfileStore } from "../../stores/useProfileStore";
import { useAudioStore } from "../../stores/useAudioStore";
import { useHardwareStore } from "../../stores/useHardwareStore";
import { useConnectionStore, useKeyStatus } from "../../stores/useSettingsStore";
import { desktop, openSettings } from "../../tauri/windows";
import { useAvatar } from "../pet/avatars";
import Icon from "../settings/Icon";
import s from "./Chat.module.css";

const speakers = { all: "全部", user: "我", assistant: "伙伴" };
const roles = Object.keys(speakers) as ChatRoleFilter[];

function CopyFilteredChat({ disabled, getText }: { disabled: boolean; getText: () => string }) {
  const [status, setStatus] = useState<"writing" | "copied" | "failed">();
  const copied = status === "copied";

  useEffect(() => {
    if (status !== "copied" && status !== "failed") return;
    const timer = window.setTimeout(() => setStatus(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy() {
    if (disabled) return;
    setStatus("writing");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("unavailable");
      await navigator.clipboard.writeText(getText());
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button
      type="button"
      className={s.copyFiltered}
      aria-label="复制筛选结果"
      title="复制筛选后的脱敏聊天片段"
      data-copied={copied}
      disabled={disabled || status === "writing"}
      onClick={copy}
    >
      <Icon name={copied ? "check" : "copy"} size={12} />
      {copied ? "已复制" : status === "failed" ? "无法复制" : "复制结果"}
    </button>
  );
}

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
  const connection = useConnectionStore();
  const keyStatus = useKeyStatus((s) => s.status);
  const mode = chatMode(activeTarget(connection), keyStatus);
  const blocked = mode === "loading" || mode === "failed";
  const avatar = mode === "offline" && /^https?:/i.test(userAvatar) ? "🦊" : userAvatar;
  const canExport = !isStreaming && keyStatus !== "loading" && keyStatus !== "failed" &&
    messages.some((m) => isExportableMessage(m, petAvatar));
  const greeting = pet ? personas[pet].greet(petName) : userName + "你好，我是 " + petName + "。想聊点什么？";
  const image = useAvatar();
  const [text, setText] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<ChatRoleFilter>("all");
  const [topicsOpen, setTopicsOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string>();
  const [atBottom, setAtBottom] = useState(true);
  const feed = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const hardware = outputChannel === "hardware";
  const activeQuery = searchOpen ? normalizeQuery(query) : "";
  const filtering = searchOpen && (activeQuery !== "" || roleFilter !== "all");
  const visibleMessages = useMemo(
    () => (filtering ? filterChatMessages(messages, activeQuery, roleFilter) : messages),
    [messages, filtering, activeQuery, roleFilter],
  );

  function clearFilters() {
    setQuery("");
    setRoleFilter("all");
  }

  function closeSearch() {
    setSearchOpen(false);
    clearFilters();
  }

  useEffect(() => {
    closeSearch();
    setTopicsOpen(false);
    setCopiedId(undefined);
    setAtBottom(true);
  }, [petAvatar]);

  useEffect(() => {
    if (!messages.length) {
      closeSearch();
      setTopicsOpen(false);
    }
  }, [messages.length]);

  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(undefined), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (compact || !messages.length) return;
    function onKeyDown(event: KeyboardEvent) {
      if (isChatSearchShortcut(event)) {
        event.preventDefault();
        if (searchInput.current) {
          searchInput.current.focus();
          searchInput.current.select();
        } else {
          setSearchOpen(true);
        }
      } else if (searchOpen && event.key === "Escape" && !event.isComposing) {
        event.preventDefault();
        closeSearch();
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [compact, messages.length, searchOpen]);

  useEffect(() => {
    if (!filtering && feed.current) {
      feed.current.scrollTop = feed.current.scrollHeight;
      setAtBottom(true);
    }
  }, [messages, currentReply, filtering]);

  function syncBottom() {
    const el = feed.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight <= 40);
  }

  function jumpToLatest() {
    const el = feed.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setAtBottom(true);
  }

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

  function send(message = text) {
    if (!message.trim() || isStreaming || blocked) return;
    void sendMessage(message);
    if (message === text) setText("");
    setTopicsOpen(false);
    closeSearch();
    if (desktop && !compact) void emitTo("main", "aeri-pet-sync");
    input.current?.focus();
  }

  async function copyMessage(id: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
    } catch {
      setCopiedId(undefined);
    }
  }

  function download() {
    if (!canExport) return;
    const { filename, content } = formatChatMarkdown(
      { petAvatar, petName, userName, messages, now: new Date() },
      connection.config.apiKey,
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
    link.download = filename;
    try {
      link.click();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  }

  return (
    <div
      className={s.chat}
      data-compact={compact}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || searchOpen) return;
        if (e.key === "Escape") {
          if (topicsOpen) {
            e.preventDefault();
            setTopicsOpen(false);
            return;
          }
          close();
        }
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <header data-tauri-drag-region>
        <button className={s.portrait} title="编辑个人资料" onClick={() => openSettings("user")}>
          <img src={image} alt={petName} />
        </button>
        <div className={s.identity} data-tauri-drag-region>
          <strong data-tauri-drag-region>{petName} 聊天室</strong>
          <div className={s.relationship} data-tauri-drag-region>
            {!compact && <span>{relationship}</span>}
            <small data-mode={mode} title={mode === "offline" ? "离线轻聊 · 使用预设回复，可在对话设置中切换模型" : undefined}>
              {mode === "local" ? "本地" : mode === "offline" ? "离线" : "云端"}
            </small>
          </div>
        </div>
        <button title="对话设置" onClick={() => openSettings("chat")}>
          <Icon name="gear" size={17} />
        </button>
        <button title="导出聊天记录 (Markdown)" disabled={!canExport} onClick={download}>
          <Icon name="download" size={17} />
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
            onClick={() => speak("你好呀，我是" + petName + "！", mode === "offline")}
          >
            试听
          </button>
          <button
            type="button"
            title="搜索聊天记录 (⌘/Ctrl+F)"
            aria-label="搜索聊天记录"
            aria-pressed={searchOpen}
            disabled={!messages.length}
            onClick={() => searchOpen ? closeSearch() : setSearchOpen(true)}
          >
            <Icon name="search" size={14} />
          </button>
          <button
            type="button"
            title="快捷话题"
            aria-pressed={topicsOpen}
            disabled={!messages.length || blocked || isStreaming}
            onClick={() => setTopicsOpen((v) => !v)}
          >
            话题
          </button>
        </div>
      )}
      {!compact && searchOpen && (
        <div className={s.searchBar} role="search" aria-label="搜索聊天记录">
          <Icon name="search" size={14} />
          <input
            ref={searchInput}
            type="search"
            aria-label="搜索聊天记录"
            placeholder="搜索当前伙伴的聊天…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {filtering && (
            <span className={s.searchCount} role="status">
              {visibleMessages.length ? `${visibleMessages.length}/${messages.length}` : "无匹配"}
            </span>
          )}
          <button
            type="button"
            title="关闭搜索"
            aria-label="关闭搜索"
            onClick={() => {
              closeSearch();
              input.current?.focus();
            }}
          >
            <Icon name="close" size={14} />
          </button>
          <div className={s.filters}>
            <div className={s.speakers} role="group" aria-label="按发言方筛选">
              {roles.map((role) => (
                <button
                  key={role}
                  type="button"
                  aria-pressed={roleFilter === role}
                  onClick={() => setRoleFilter(role)}
                >
                  {speakers[role]}
                </button>
              ))}
            </div>
            {filtering && (
              <div className={s.filterActions}>
                {visibleMessages.length > 0 && (
                  <CopyFilteredChat
                    key={`${petAvatar}|${roleFilter}|${activeQuery}|${visibleMessages.length}`}
                    disabled={keyStatus === "loading" || keyStatus === "failed"}
                    getText={() => formatFilteredChatText(
                      { petName, userName, messages: visibleMessages, query, role: roleFilter },
                      connection.config.apiKey,
                    )}
                  />
                )}
                <button type="button" onClick={() => { clearFilters(); searchInput.current?.focus(); }}>
                  {roleFilter === "all" ? "清空搜索" : "清空筛选"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      <div className={s.feedWrap}>
        <div className={s.feed} ref={feed} role="log" onScroll={syncBottom}>
        {visibleMessages.map((msg, i) => {
          const mine = msg.role === "user";
          const showTime =
            msg.timestamp && (!i || msg.timestamp - (visibleMessages[i - 1].timestamp || 0) > 180000);
          const key = msg.id ?? String(i);
          const parts = activeQuery ? splitHighlight(msg.content, activeQuery) : null;
          return (
            <div key={key}>
              {showTime && msg.timestamp && <time>{timeLabel(msg.timestamp)}</time>}
              <div className={s.message} data-mine={mine}>
                {!mine && (
                  <span>
                    <img src={image} alt={petName} />
                  </span>
                )}
                {mine && !compact && (
                  <button
                    type="button"
                    className={s.copyBtn}
                    data-copied={copiedId === key}
                    aria-label={copiedId === key ? "已复制消息" : "复制消息"}
                    title={copiedId === key ? "已复制" : "复制消息"}
                    onClick={() => void copyMessage(key, msg.content)}
                  >
                    <Icon name={copiedId === key ? "check" : "copy"} size={13} />
                  </button>
                )}
                <p title={msg.timestamp ? timeLabel(msg.timestamp) : undefined}>
                  {parts
                    ? parts.map((part, idx) =>
                        part.hit ? <mark key={idx}>{part.text}</mark> : <Fragment key={idx}>{part.text}</Fragment>,
                      )
                    : msg.content}
                </p>
                {!mine && !compact && (
                  <button
                    type="button"
                    className={s.copyBtn}
                    data-copied={copiedId === key}
                    aria-label={copiedId === key ? "已复制消息" : "复制消息"}
                    title={copiedId === key ? "已复制" : "复制消息"}
                    onClick={() => void copyMessage(key, msg.content)}
                  >
                    <Icon name={copiedId === key ? "check" : "copy"} size={13} />
                  </button>
                )}
                {mine && (
                  <span title={userName}>
                    {/^(data:image\/|https?:)/.test(avatar) ? (
                      <img src={avatar} alt={userName} />
                    ) : (
                      avatar
                    )}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {filtering && !visibleMessages.length && (
          <div className={s.searchEmpty} role="status">
            {roleFilter === "all"
              ? `未找到包含「${query.trim()}」的聊天记录`
              : activeQuery
                ? `${speakers[roleFilter]}的消息中未找到「${query.trim()}」`
                : `暂无${speakers[roleFilter]}发的消息`}
          </div>
        )}
        {!messages.length && !isStreaming && (
          <>
            <div className={s.message}>
              <span>
                <img src={image} alt={petName} />
              </span>
              <p className={s.greeting}>{greeting}</p>
            </div>
            <div className={s.starters} role="group" aria-label="快捷话题">
              {chatStarters(pet).map((topic) => (
                <button key={topic} disabled={blocked} onClick={() => send(topic)}>{topic}</button>
              ))}
            </div>
          </>
        )}
        {isStreaming && !filtering && (
          <div className={s.message}>
            <span>
              <img src={image} alt={petName} />
            </span>
            <p>{currentReply || "思考中…"}</p>
          </div>
        )}
        {mode === "loading" && <p role="status">正在读取本机连接设置…</p>}
        {(mode === "failed" || (mode === "local" && !connection.local.model)) && (
          <button className={s.setup} onClick={() => openSettings("chat")}>
            {mode === "failed" ? "无法读取密钥，请检查对话设置" : "选择本地模型，开始聊天"} <Icon name="right" size={13} />
          </button>
        )}
        {errorMessage && (
          <button className={s.setup} onClick={() => openSettings("chip")}>
            检查硬件连接
            <Icon name="right" size={13} />
          </button>
        )}
        </div>
        {!compact && !filtering && messages.length > 0 && !atBottom && (
          <button
            type="button"
            className={s.toBottom}
            aria-label="回到最新消息"
            onClick={jumpToLatest}
          >
            回到底部 ↓
          </button>
        )}
      </div>
      {!compact && topicsOpen && messages.length > 0 && (
        <div className={s.topicDrawer} role="group" aria-label="快捷话题">
          {chatStarters(pet).map((topic) => (
            <button key={topic} type="button" disabled={blocked || isStreaming} onClick={() => send(topic)}>
              {topic}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={(e) => {
        e.preventDefault();
        send();
      }}>
        <input
          ref={input}
          autoFocus={compact}
          onFocus={() => !compact && sendMotion("input-focus")}
          onBlur={() => !compact && sendMotion("input-blur")}
          aria-label="输入消息"
          placeholder={mode === "offline" ? "离线轻聊，输入消息…" : "输入消息…"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) {
              if (e.key === "Enter") e.preventDefault();
              return;
            }
            if (e.key === "ArrowUp" && !text && !e.metaKey && !e.ctrlKey && !e.altKey) {
              const prev = lastUserMessage(messages);
              if (prev) {
                e.preventDefault();
                setText(prev);
              }
            }
          }}
        />
        <button disabled={!text.trim() || isStreaming || blocked}>发送</button>
      </form>
    </div>
  );
}
