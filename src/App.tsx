import { listenForAudioGesture } from "./stores/useAudioStore";
import { requestInteraction } from "./tauri/companion";
import { advance, start } from "./systems/animation/controller";
import type { Pet } from "./systems/animation/animations";
import { guest, sendHome } from "./tauri/flock";
import { roster } from "./systems/ecosystem/flock";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ecosystem, initial } from "./tauri/ecosystem";
import { chatBusy } from "./tauri/motion";
import { usePetStore } from "./stores/usePetStore";
import { useHardwareStore } from "./stores/useHardwareStore";
import { useChatStore } from "./stores/useChatStore";
import { accents, useSettingsStore } from "./stores/useSettingsStore";
import { canInteract } from "./systems/companion/interaction";
import { growthOf } from "./stores/useGrowthStore";
import { companion } from "./systems/companion/growth";
import { changeFocus, usePresenceStore } from "./stores/usePresenceStore";
import { tickBehavior } from "./systems/behavior/idle";
import { useProfileStore } from "./stores/useProfileStore";
import PetCanvas from "./components/pet/PetCanvas";
import { useToyPlay } from "./components/pet/ToyOverlay";
import DragLayer from "./components/pet/DragLayer";
import GrowthNote from "./components/overlays/GrowthNote";
import SpeechBubble from "./components/overlays/SpeechBubble";
import ChatInput from "./components/overlays/ChatInput";
import Icon from "./components/settings/Icon";
import { desktop, openSettings, role } from "./tauri/windows";
import { syncWindows } from "./tauri/sync";
import "./App.css";

const Studio = lazy(() => import("./components/settings/Studio"));
const StandaloneChatWindow = lazy(() => import("./components/chat/StandaloneChatWindow"));

const TICK_INTERVAL = 1000 / 30;

export default function App() {
  const visible = useSettingsStore(s => s.petVisible);
  const night = useSettingsStore((s) => s.night);
  const accent = useSettingsStore((s) => s.accent);
  useEffect(() => {
    document.documentElement.dataset.night = String(night);
    document.documentElement.style.setProperty("--accent", accents[accent][1]);
  }, [accent, night]);

  useEffect(syncWindows, []);
  useEffect(listenForAudioGesture, []);
  if (desktop && !visible && (guest || role === "main")) return null;
  if (guest) return <CompanionWindow id={guest} />;
  if (role === "main") return <PetMainWindowView />;
  return (
    <Suspense fallback={null}>
      {role === "chat" ? <StandaloneChatWindow /> : <Studio />}
    </Suspense>
  );
}

function CompanionWindow({ id }: { id: Pet }) {
  const main = useProfileStore(s => s.petAvatar);
  const active = useSettingsStore(s => roster(main, s.multiPet, s.petsAtHome).includes(id));
  // Hidden webviews stay reusable but own no clocks, scene polling or event streams.
  return !desktop || active ? <GuestView id={id} /> : null;
}

function GuestView({ id }: { id: Pet }) {
  const body = useSettingsStore(s => Math.min(s.size, 110) * 0.72);
  const hovering = useRef(false);
  const eco = useRef<ReturnType<typeof ecosystem> | null>(null);
  const [view, setView] = useState(initial);

  useEffect(() => {
    usePetStore.setState(start());
    const world = ecosystem(hovering, setView);
    eco.current = world;
    let last = performance.now();
    let timer: number;
    function tick() {
      const now = performance.now();
      const dt = Math.min(now - last, 200);
      last = now;
      const pet = usePetStore.getState();
      const active = world.tick(dt);
      // Keep the local atlas clock separate from growth, water and idle behaviour.
      if (!active || pet.currentClipName !== "idle") {
        usePetStore.setState(advance(usePetStore.getState(), id, dt));
      }
      timer = window.setTimeout(tick, active || pet.currentClipName !== "idle" ? 33 : 100);
    }
    function visibility() {
      clearTimeout(timer);
      last = performance.now();
      if (!document.hidden) tick();
    }
    document.addEventListener("visibilitychange", visibility);
    visibility();
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      clearTimeout(timer);
      world.stop();
      eco.current = null;
    };
  }, [id]);

  return (
    <div className="pet-area companion-area" style={{ width: body + 12, height: body + 12,
      left: 74 + view.offsetX, top: 110 + view.offsetY - body / 2 }}
      onPointerEnter={() => { hovering.current = true; }}
      onPointerLeave={() => { hovering.current = false; }}>
      <PetCanvas pose={view.pose} guide={view.guide} step={view.step} />
      <DragLayer drag={(x, y) => eco.current?.drag(x, y) ?? false} finish={() => eco.current?.release()} />
      <button className="companion-home" title="送回小屋" aria-label="送回小屋"
        onClick={() => sendHome(id)}>×</button>
    </div>
  );
}

function PetMainWindowView() {
  const play = useToyPlay();
  const showInput = useChatStore((s) => s.showInput);
  const size = useSettingsStore((s) => s.size);
  const busy = usePetStore((s) => !canInteract(s.currentState));
  const clip = usePetStore((s) => s.currentClipName);
  const clipName = play?.action ?? clip;
  const headroom =
    clipName === "bounce"
      ? 0.26
      : ["excited", "thinking", "happy", "curious_look"].includes(clipName)
        ? 0.19
        : 0.06;
  const bubbleGap = Math.max(8, size * headroom);
  const startup = useRef(false);
  const hovering = useRef(false);
  const eco = useRef<ReturnType<typeof ecosystem> | null>(null);
  const [view, setView] = useState(initial);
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
    const world = ecosystem(hovering, setView);
    eco.current = world;
    let frame = 0;
    const loop = (now: number) => {
      const elapsed = now - last;
      last = now;
      accumulator += Math.min(elapsed, 200);
      while (accumulator >= TICK_INTERVAL) {
        accumulator -= TICK_INTERVAL;
        usePetStore.getState().tickStore(TICK_INTERVAL);
        if (world.tick(TICK_INTERVAL) || chatBusy()) continue;
        const pet = usePetStore.getState();
        const chat = useChatStore.getState();
        if (reduced.matches || pet.currentState !== "IDLE") continue;
        const { frequency, proactive } = useSettingsStore.getState();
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
        const clip = pet.currentClipName;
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
    function visibility() {
      cancelAnimationFrame(frame);
      accumulator = 0;
      if (!document.hidden) frame = requestAnimationFrame(loop);
      last = performance.now();
    }
    document.addEventListener("visibilitychange", visibility);
    visibility();
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      world.stop();
      eco.current = null;
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="app-container">
      <div className="pet-layout">
        <div className="bubble-area" style={{ paddingBottom: bubbleGap }}>
          <SpeechBubble />
          {/* A stationary note keeps pointer hover through changes in the pet's pose. */}
          <GrowthNote clearance={size * 0.26 - bubbleGap} occupied={!!view.step} />
        </div>
        <div
          className="pet-interactive-cluster"
          data-high-toolbar={view.offsetY > 14}
          style={{ left: view.offsetX, marginBottom: -view.offsetY }}
          onPointerEnter={() => {
            hovering.current = true;
          }}
          onPointerLeave={() => {
            hovering.current = false;
          }}
        >
          <div className="pet-area" style={{ width: size * 0.72 + 16, height: size * 0.72 + 16 }}>
            <PetCanvas pose={view.pose} guide={view.guide} step={view.step} toyAction={play?.action} />
            <DragLayer drag={(x, y) => eco.current?.drag(x, y) ?? false} finish={() => eco.current?.release()} />
            {play?.overlay}
          </div>
          <div className={"toolbar" + (showInput ? " is-active" : "")}
            style={{ left: Math.max(-70, Math.min(70, view.offsetX)) - view.offsetX }}>
            <button
              className="toolbar-btn"
              disabled={busy}
              title={busy ? "等一下再互动" : "摸摸 · 右键抛玩具逗玩"}
              aria-label="摸摸"
              onClick={() => requestInteraction("pat")}
              onContextMenu={(event) => {
                event.preventDefault();
                void requestInteraction("play");
              }}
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
