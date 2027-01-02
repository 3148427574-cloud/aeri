import { useLayoutEffect, useRef, useState } from "react";
import type { Pet } from "../../systems/animation/animations";
import { searchQuickJumpItems, type QuickJumpContext, type QuickJumpResult } from "../../systems/release/quickJump";
import type { PageKey } from "../../systems/release/shortcuts";
import { avatars } from "../pet/avatars";
import Icon from "./Icon";
import s from "./Studio.module.css";

type Props = {
  currentPage: PageKey;
  currentPet: string;
  night: boolean;
  indoors: boolean;
  muted: boolean;
  quick: QuickJumpContext;
  onClose: () => void;
  onJump: (page: PageKey) => void;
  onToggleNight: () => void;
  onToggleAutoDaylight: () => void;
  onToggleIndoors: () => void;
  onToggleMute: () => void;
  onLogDrink: () => void;
  onLogStretch: () => void;
  onToggleFocus: () => void;
  onSwitchPet: (pet: Pet) => void;
};

export default function QuickJump({
  currentPage,
  currentPet,
  night,
  indoors,
  muted,
  quick,
  onClose,
  onJump,
  onToggleNight,
  onToggleAutoDaylight,
  onToggleIndoors,
  onToggleMute,
  onLogDrink,
  onLogStretch,
  onToggleFocus,
  onSwitchPet,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const selected = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [selection, setIndex] = useState(0);
  const results = searchQuickJumpItems(query, night, currentPet, indoors, muted, quick);
  const index = selection < results.length ? selection : 0;

  useLayoutEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);

  useLayoutEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [index, query]);

  function search(value: string) {
    setQuery(value);
    setIndex(0);
  }

  function activate(item: QuickJumpResult) {
    if ("action" in item) {
      if (item.action === "toggle-night") onToggleNight();
      else if (item.action === "toggle-auto-daylight") onToggleAutoDaylight();
      else if (item.action === "toggle-indoors") onToggleIndoors();
      else if (item.action === "toggle-mute") onToggleMute();
      else if (item.action === "log-drink") onLogDrink();
      else if (item.action === "log-stretch") onLogStretch();
      else if (item.action === "toggle-focus") onToggleFocus();
      else onSwitchPet(item.pet);
      return;
    }
    onJump(item.page);
  }

  return (
    <dialog
      ref={dialog}
      className={s.jump}
      role="dialog"
      aria-modal="true"
      aria-label="快速跳转"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        e.preventDefault();
        onClose();
      }}
    >
      <div className={s.jumpPanel}>
        <div className={s.jumpSearch}>
          <Icon name="search" />
          <input
            ref={input}
            type="search"
            autoFocus
            aria-label="搜索设置项"
            aria-controls="jump-results"
            aria-activedescendant={results.length ? "jump-option-" + index : undefined}
            placeholder="搜索页面、伙伴或操作，如「橘猫」「深色」「备份」…"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !results.length) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const delta = e.key === "ArrowDown" ? 1 : -1;
                setIndex((index + delta + results.length) % results.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                activate(results[index]);
              }
            }}
          />
          <button aria-label="关闭快速跳转" onClick={onClose}>关闭</button>
        </div>
        <div id="jump-results" className={s.jumpList} role="listbox" aria-label="搜索结果">
          {results.map((item, i) => {
            const isAction = "action" in item;
            const isCurrent = !isAction && item.primary && item.page === currentPage;
            const petAvatar = isAction && item.action === "switch-pet"
              ? avatars.find((a) => a.id === item.pet)?.image
              : undefined;
            return (
              <div
                key={isAction ? (item.action === "switch-pet" ? "pet-" + item.pet : item.action) : item.title}
                id={"jump-option-" + i}
                ref={index === i ? selected : undefined}
                role="option"
                aria-selected={index === i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => activate(item)}
              >
                {petAvatar ? (
                  <img className={s.jumpPet} src={petAvatar} alt="" width="20" height="20" />
                ) : (
                  <Icon name={isAction ? item.icon : item.page} size={18} />
                )}
                <span>{item.title}</span>
                {isAction ? (
                  <>
                    <small className={s.jumpActionTag}>{item.section}</small>
                    <kbd>↵</kbd>
                  </>
                ) : (
                  <>
                    <small className={isCurrent ? s.jumpCurrent : undefined}>
                      {isCurrent ? "当前页" : item.primary ? "主页面" : item.section}
                    </small>
                    <kbd>⌘{item.shortcut}</kbd>
                  </>
                )}
              </div>
            );
          })}
        </div>
        {!results.length && (
          <div className={s.jumpEmpty}>
            <p role="status">没有找到「{query.trim()}」相关设置</p>
            <button className={s.link} onClick={() => {
              search("");
              input.current?.focus();
            }}>清空搜索</button>
          </div>
        )}
        <footer className={s.jumpHint}>↑↓ 选择 · Enter 跳转 · Esc 关闭 · ⌘1–9 直达页面</footer>
      </div>
    </dialog>
  );
}
