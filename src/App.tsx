import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { usePetStore } from "./stores/usePetStore";
import { useHardwareStore } from "./stores/useHardwareStore";
import { useWaterStore } from "./stores/useWaterStore";
import { useChatStore } from "./stores/useChatStore";
import { accents, useSettingsStore } from "./stores/useSettingsStore";
import { canInteract } from "./systems/companion/interaction";
import { growthOf } from "./stores/useGrowthStore";
import { companion } from "./systems/companion/growth";
import { changeFocus, usePresenceStore } from "./stores/usePresenceStore";
import { tickBehavior } from "./systems/behavior/idle";
import { useProfileStore } from "./stores/useProfileStore";
import { petId } from "./systems/animation/animations";
import PetCanvas from "./components/pet/PetCanvas";
import DragLayer from "./components/pet/DragLayer";
import GrowthNote from "./components/overlays/GrowthNote";
import SpeechBubble from "./components/overlays/SpeechBubble";
import ChatInput from "./components/overlays/ChatInput";
import StandaloneChatWindow from "./components/chat/StandaloneChatWindow";
import Studio from "./components/settings/Studio";
import Icon from "./components/settings/Icon";
import { desktop, openSettings, role } from "./tauri/windows";
import { syncWindows } from "./tauri/sync";
import "./App.css";

const TICK_INTERVAL = 1000 / 30;

export default function App() {
  const night = useSettingsStore((s) => s.night);
  const accent = useSettingsStore((s) => s.accent);
  useEffect(() => {
    document.documentElement.dataset.night = String(night);
    document.documentElement.style.setProperty("--accent", accents[accent][1]);
  }, [accent, night]);

  useEffect(syncWindows, []);
  if (role === "chat") return <StandaloneChatWindow />;
  if (role === "main") return <PetMainWindowView />;
  return <Studio />;
}

function PetMainWindowView() {
  const showInput = useChatStore((s) => s.showInput);
  const size = useSettingsStore((s) => s.size);
  const busy = usePetStore((s) => !canInteract(s.currentState));
  const clipName = usePetStore((s) => s.currentClipName);
  const headroom =
    clipName === "bounce"
      ? 0.26
      : ["excited", "thinking", "happy", "curious_look"].includes(clipName)
        ? 0.19
        : 0.06;
  const bubbleGap = Math.max(8, size * headroom);
  const startup = useRef(false);
  const hovering = useRef(false);
  const focus = usePresenceStore((s) => s.focus);
  const canFocus = useProfileStore((s) => !!companion(s.petAvatar));

  useEffect(() => {
    if (desktop && !startup.current) {
      startup.current = true;
      if (!localStorage.getItem("aeri_introduced")) {
        openSettings();
        localStorage.setItem("aeri_introduced", "1");
      }
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let last = performance.now();
    let accumulator = 0;
    let moving = false;
    let frame = 0;
    const loop = (now: number) => {
      const elapsed = now - last;
      last = now;
      useWaterStore.getState().tickWater(elapsed);
      accumulator += Math.min(elapsed, 200);
      while (accumulator >= TICK_INTERVAL) {
        accumulator -= TICK_INTERVAL;
        usePetStore.getState().tickStore(TICK_INTERVAL);
        const pet = usePetStore.getState();
        const chat = useChatStore.getState();
        if (reduced.matches || pet.currentState !== "IDLE") continue;
        const { roam, frequency, size, proactive } = useSettingsStore.getState();
        if (usePresenceStore.getState().noteOpen) continue;
        if (usePresenceStore.getState().focus) {
          if (
            frequency !== "off" &&
            pet.idleTimer > 4 * 60_000 &&
            !chat.showInput &&
            !chat.currentReply &&
            !chat.isStreaming
          )
            pet.playAnimation("curious_look", true);
          continue;
        }
        const { currentClipName: clip, facingDirection: direction } = pet;
        if (desktop && roam && !moving && !hovering.current && clip === "walk") {
          const id = petId(useProfileStore.getState().petAvatar);
          const speed = { puppy: 2.6, cat: 2, bunny: 2.8, panda: 1.4, chick: 3 }[id];
          const dx = Math.max(1, Math.round((speed * size) / 100));
          moving = true;
          invoke<{ direction: 1 | -1 }>("step_pet_window", { dx, dy: 0, direction })
            .then((res) => pet.setFacingDirection(res.direction))
            .catch(console.error)
            .finally(() => {
              moving = false;
            });
        }
        if (clip !== "idle" || frequency === "off" || chat.showInput || chat.currentReply || chat.isStreaming)
          continue;
        const rate = { often: 1.8, normal: 1, rare: 0.3 }[frequency];
        const id = companion(useProfileStore.getState().petAvatar);
        const action = tickBehavior(
          pet.idleTimer * rate,
          pet.emotion,
          id && { pet: id, growth: growthOf(id), now: proactive ? Date.now() : undefined },
        );
        if (action) pet.playAnimation(action, true);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="app-container">
      <div className="pet-layout">
        <div className="bubble-area" style={{ paddingBottom: bubbleGap }}>
          <SpeechBubble />
          {/* A stationary note keeps pointer hover through changes in the pet's pose. */}
          <GrowthNote clearance={size * 0.26 - bubbleGap} />
        </div>
        <div
          className="pet-interactive-cluster"
          onPointerEnter={() => {
            hovering.current = true;
          }}
          onPointerLeave={() => {
            hovering.current = false;
          }}
        >
          <div className="pet-area" style={{ width: size * 0.72 + 16, height: size * 0.72 + 16 }}>
            <PetCanvas />
            <DragLayer />
          </div>
          <div className={"toolbar" + (showInput ? " is-active" : "")}>
            <button
              className="toolbar-btn"
              disabled={busy}
              title={busy ? "等一下再摸摸" : "摸摸"}
              aria-label="摸摸"
              onClick={() => usePetStore.getState().interact("pat")}
            >
              <Icon name="heart" size={17} />
            </button>
            <ChatInput />
            <button
              className="toolbar-btn"
              aria-label="打开设置"
              title={canFocus ? "打开设置 · 右键" + (focus ? "结束专注" : "开始专注") : "打开设置"}
              onClick={() => openSettings()}
              onContextMenu={(e) => {
                e.preventDefault();
                if (canFocus) changeFocus(focus ? 0 : useSettingsStore.getState().focusMinutes);
              }}
            >
              <Icon name="gear" size={17} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Avoid registering serial callbacks twice during React Strict Mode's effect replay.
if (desktop && role === "main") {
  const remove = useHardwareStore.getState().initListeners();
  if (import.meta.hot) import.meta.hot.dispose(() => void remove.then((off) => off()));
}
