import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { usePetStore } from "./stores/usePetStore";
import { useHardwareStore } from "./stores/useHardwareStore";
import { useWaterStore } from "./stores/useWaterStore";
import { useChatStore } from "./stores/useChatStore";
import { accents, useSettingsStore } from "./stores/useSettingsStore";
import { tickBehavior } from "./systems/behavior/idle";
import PetCanvas from "./components/pet/PetCanvas";
import DragLayer from "./components/pet/DragLayer";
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
  const startup = useRef(false);

  useEffect(() => {
    if (desktop && !startup.current) {
      startup.current = true;
      if (!localStorage.getItem("aeri_introduced")) {
        openSettings();
        localStorage.setItem("aeri_introduced", "1");
      }
    }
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
        const pet = usePetStore.getState();
        pet.tickStore(TICK_INTERVAL);
        const chat = useChatStore.getState();
        if (chat.showInput || chat.currentReply || chat.isStreaming || pet.currentState !== "IDLE") continue;
        const { roam, frequency } = useSettingsStore.getState();
        const { currentClipName: clip, facingDirection: direction } = pet;
        if (desktop && roam && !moving && (clip === "walk" || clip === "bounce")) {
          moving = true;
          invoke<{ direction: 1 | -1 }>("step_pet_window", { dx: clip === "walk" ? 3 : 5, dy: 0, direction })
            .then((res) => pet.setFacingDirection(res.direction))
            .catch(console.error)
            .finally(() => {
              moving = false;
            });
        }
        if (frequency === "off") {
          if (clip === "walk" && pet.animationElapsed > 2000) pet.playAnimation("idle");
          continue;
        }
        const rate = { often: 1.8, normal: 1, rare: 0.3 }[frequency];
        const action = tickBehavior(pet.idleTimer * rate, pet.emotion);
        if (action) pet.playAnimation(action);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="app-container">
      <div className="pet-layout">
        <div className="bubble-area">
          <SpeechBubble />
        </div>
        <div className="pet-interactive-cluster">
          <div className="pet-area" style={{ width: size * 0.72 + 16, height: size * 0.72 + 16 }}>
            <PetCanvas />
            <DragLayer />
          </div>
          <div className={"toolbar" + (showInput ? " is-active" : "")}>
            <ChatInput />
            <button className="toolbar-btn" title="打开设置" onClick={() => openSettings()}>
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
