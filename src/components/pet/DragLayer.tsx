import { useEffect, useRef, type PointerEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useChatStore } from "../../stores/useChatStore";
import { usePetStore } from "../../stores/usePetStore";
import { doubleTapMs, isDrag } from "../../systems/companion/interaction";
import { openSettings, desktop } from "../../tauri/windows";

function chat() {
  const store = useChatStore.getState();
  if (store.isStreaming) return;
  const pet = usePetStore.getState();
  if (pet.currentState === "DRAGGED" || pet.currentState === "THINKING") return;
  if (pet.currentState !== "TALKING") pet.playAnimation("idle");
  pet.emitEmotionEvent({ type: "user_interaction" });
  store.toggleInput();
}

export default function DragLayer() {
  const doubleTap = useSettingsStore((s) => s.doubleTap);
  const down = useRef<{ pointerId: number; screenX: number; screenY: number } | null>(null);
  const pending = useRef<number | null>(null);
  const cancel = () => {
    down.current = null;
    if (pending.current !== null) window.clearTimeout(pending.current);
    pending.current = null;
  };

  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, [doubleTap]);

  function move(e: PointerEvent<HTMLButtonElement>) {
    const origin = down.current;
    if (!origin || origin.pointerId !== e.pointerId || !isDrag(origin, e)) return;
    cancel();
    if (!desktop) return;
    const pet = usePetStore.getState();
    pet.changeState("DRAGGED");
    void getCurrentWindow()
      .startDragging()
      .catch(console.error)
      .finally(() => pet.changeState("IDLE"));
  }

  function release(e: PointerEvent<HTMLButtonElement>) {
    if (!down.current || e.pointerId !== down.current.pointerId) return;
    if (isDrag(down.current, e)) return cancel();
    down.current = null;
    if (!doubleTap) return chat();
    if (pending.current !== null) {
      cancel();
      usePetStore.getState().interact("pat");
    } else {
      pending.current = window.setTimeout(() => {
        pending.current = null;
        if (!down.current) chat();
      }, doubleTapMs);
    }
  }

  return (
    <button
      type="button"
      className="pet-touch"
      aria-label={doubleTap ? "单击聊天，双击摸摸，拖动移动桌宠" : "单击聊天，拖动移动桌宠"}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || e.ctrlKey) return;
        const { pointerId, screenX, screenY } = e;
        e.currentTarget.setPointerCapture(pointerId);
        down.current = { pointerId, screenX, screenY };
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={cancel}
      onLostPointerCapture={() => {
        if (down.current) cancel();
      }}
      onClick={(event) => {
        if (event.detail === 0) chat();
      }}
      onContextMenu={(event) => {
        cancel();
        event.preventDefault();
        openSettings();
      }}
    />
  );
}
