import { requestInteraction } from "../../tauri/companion";
import { playSfx } from "../../stores/useAudioStore";
import { guest, quietGuest } from "../../tauri/flock";
import { patGuest } from "../../stores/useGrowthStore";
import type { Drag } from "../../tauri/ecosystem";
import { useEffect, useRef, type PointerEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useChatStore } from "../../stores/useChatStore";
import { usePetStore } from "../../stores/usePetStore";
import { doubleTapMs, isDrag } from "../../systems/companion/interaction";
import { openSettings, desktop } from "../../tauri/windows";

function tap() {
  if (guest) {
    patGuest(guest);
    if (!quietGuest()) playSfx("pat");
    usePetStore.getState().playAnimation(guest === "puppy" || guest === "cat" ? "wag_tail" : "happy");
    return;
  }
  const store = useChatStore.getState();
  if (store.isStreaming) return;
  const pet = usePetStore.getState();
  if (pet.currentState === "DRAGGED" || pet.currentState === "THINKING") return;
  if (pet.currentState !== "TALKING") pet.playAnimation("idle");
  pet.emitEmotionEvent({ type: "user_interaction" });
  store.toggleInput();
}

type Press = { pointerId: number; screenX: number; screenY: number; clientY: number; ySign?: number };

function travelY(origin: Press, e: PointerEvent<HTMLButtonElement>) {
  // WebKit on macOS can report screenY from the bottom. Calibrate against
  // the first vertical movement before moving the host, then keep that axis.
  const dy = e.screenY - origin.screenY;
  if (dy && !origin.ySign && e.clientY !== origin.clientY) {
    origin.ySign = (e.clientY - origin.clientY) * dy < 0 ? -1 : 1;
  }
  return dy * (origin.ySign ?? 1);
}

export default function DragLayer({ drag, finish }: { drag: Drag; finish: () => void }) {
  const dragging = useRef(false);
  const end = useRef(finish);
  end.current = finish;
  const doubleTap = useSettingsStore((s) => !guest && s.doubleTap);
  const down = useRef<Press | null>(null);
  const pending = useRef<number | null>(null);
  const cancel = () => {
    if (dragging.current) end.current();
    dragging.current = false;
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
    if (!origin || origin.pointerId !== e.pointerId || (!dragging.current && !isDrag(origin, e))) return;
    if (desktop && drag(e.screenX - origin.screenX, travelY(origin, e))) {
      dragging.current = true;
      if (pending.current !== null) window.clearTimeout(pending.current);
      pending.current = null;
      return;
    }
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
    if (dragging.current) {
      drag(e.screenX - down.current.screenX, travelY(down.current, e));
      return cancel();
    }
    if (isDrag(down.current, e)) return cancel();
    down.current = null;
    if (!doubleTap) return tap();
    if (pending.current !== null) {
      cancel();
      void requestInteraction("pat");
    } else {
      pending.current = window.setTimeout(() => {
        pending.current = null;
        if (!down.current) tap();
      }, doubleTapMs);
    }
  }

  return (
    <button
      type="button"
      className="pet-touch"
      aria-label={guest ? "单击摸摸，拖动移动同伴" : doubleTap ? "单击聊天，双击摸摸，拖动移动桌宠" : "单击聊天，拖动移动桌宠"}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || e.ctrlKey) return;
        const { pointerId, screenX, screenY, clientY } = e;
        e.currentTarget.setPointerCapture(pointerId);
        down.current = { pointerId, screenX, screenY, clientY };
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={cancel}
      onLostPointerCapture={() => {
        if (down.current) cancel();
      }}
      onClick={(event) => {
        if (event.detail === 0) tap();
      }}
      onContextMenu={(event) => {
        cancel();
        event.preventDefault();
        if (!guest) openSettings();
      }}
    />
  );
}
