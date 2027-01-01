import { connectTray, persistFocus } from "./tray";
import { guest } from "./flock";
import { emitTo, listen } from "@tauri-apps/api/event";
import { useAudioStore } from "../stores/useAudioStore";
import { restoreChat, useChatStore } from "../stores/useChatStore";
import { useHardwareStore } from "../stores/useHardwareStore";
import { useMemoryStore } from "../stores/useMemoryStore";
import { useProfileStore } from "../stores/useProfileStore";
import { syncPresence, usePresenceStore } from "../stores/usePresenceStore";
import { companion, restoredMood } from "../systems/companion/growth";
import { growthOf, syncGrowth } from "../stores/useGrowthStore";
import { listenPetSwitch, usePetStore } from "../stores/usePetStore";
import { waterKey } from "../systems/water/journal";
import { isNightHour, nextDaylightFlipMs } from "../systems/release/daylight";
import { syncWater, useWaterStore } from "../stores/useWaterStore";
import { useConnectionStore, useSettingsStore } from "../stores/useSettingsStore";
import { syncCompanion, tickAmbient } from "./companion";
import { listenMotion, sendMotion } from "./motion";
import { desktop, role, setOnTop } from "./windows";

// The pet window owns the sensor listeners, timers and physical reactions.
function snapshot() {
  const { connected, selectedPort, sensorData } = useHardwareStore.getState();
  const { secondsSinceLastDrink, filteredDistance, cupPresent, wasDrinking, error } =
    useWaterStore.getState();
  return {
    hardware: { connected, selectedPort, sensorData },
    water: {
      secondsSinceLastDrink: Math.floor(secondsSinceLastDrink),
      error,
      filteredDistance,
      cupPresent,
      wasDrinking,
    },
    avatar: useProfileStore.getState().petAvatar,
    emotion: usePetStore.getState().emotion,
  };
}

const stores = [
  useSettingsStore,
  useConnectionStore,
  useProfileStore,
  useChatStore,
  useMemoryStore,
  useAudioStore,
  useHardwareStore,
];

// Fill missing preferences from the original defaults, never from the later session.
export function storageDefaults() {
  return Object.fromEntries(
    stores
      .filter((store) => store !== useConnectionStore)
      .map((store) => {
        const { name, partialize } = store.persist.getOptions();
        const state = store.getInitialState();
        return [name, partialize ? partialize(state as never) : state];
      }),
  );
}

function restoreMarker() {
  try {
    return localStorage.getItem("aeri_restore");
  } catch {
    return null;
  }
}
let restored = restoreMarker();
export function refreshArchive() {
  restored = restoreMarker();
  usePresenceStore.setState({ focus: undefined, noteOpen: false });
  syncGrowth(null);
  syncWater(null);
  syncPresence(null);
  window.dispatchEvent(new Event("aeri-restored"));
  restoreChat();
  for (const store of stores) if (store !== useChatStore) void store.persist.rehydrate();
  const pet = companion(useProfileStore.getState().petAvatar);
  usePetStore.setState({ emotion: restoredMood(pet && growthOf(pet)) });
  if (desktop && role === "main") void setOnTop(useSettingsStore.getState().onTop).catch(console.error);
}

function syncDaylight() {
  let timer: number | undefined;
  function sync() {
    clearTimeout(timer);
    const { autoDayNight, night, update } = useSettingsStore.getState();
    if (!autoDayNight) return;
    const now = new Date();
    // A changed theme re-enters sync through the subscription below.
    if (night !== isNightHour(now)) return update({ autoDayNight: true });
    timer = window.setTimeout(sync, nextDaylightFlipMs(now));
  }
  const unsubscribe = useSettingsStore.subscribe((settings, prev) => {
    if (settings.autoDayNight !== prev.autoDayNight || settings.night !== prev.night) sync();
  });
  document.addEventListener("visibilitychange", sync);
  sync();
  return () => {
    clearTimeout(timer);
    unsubscribe();
    document.removeEventListener("visibilitychange", sync);
  };
}

export function syncWindows() {
  const rehydrate = (e: StorageEvent) => {
    // Storage events arrive after the writer's synchronous batch. Consume the
    // commit marker once, including when a restore removed a whole journal.
    if (restored !== restoreMarker()) return refreshArchive();
    syncGrowth(e.key);
    syncWater(e.key);
    if (guest && e.key !== "aeri_preferences" && e.key !== "aeri_user_profile" && e.key !== "aeri_audio_settings") return;
    syncPresence(e.key);
    const store = stores.find((x) => x.persist.getOptions().name === e.key);
    if (store && e.newValue) void store.persist.rehydrate();
  };
  window.addEventListener("storage", rehydrate);

  if (guest) return () => window.removeEventListener("storage", rehydrate);
  const settings = useSettingsStore.getState();
  useWaterStore.getState().setConfig(settings.water);
  const unsubscribe = useSettingsStore.subscribe(({ water }, prev) => {
    if (water !== prev.water) useWaterStore.getState().setConfig(water);
  });
  const stopSwitch = listenPetSwitch();
  const stopReply = useProfileStore.subscribe((profile, prev) => {
    if (profile.petAvatar !== prev.petAvatar && useChatStore.getState().currentReply)
      useChatStore.getState().clearReply();
  });
  const stopCompanion = syncCompanion();
  const stopFocus = role === "main" ? persistFocus() : undefined;
  const stopTray = desktop && role === "main" ? connectTray() : undefined;
  const stopMotion =
    role === "main"
      ? listenMotion()
      : role === "chat"
        ? useChatStore.subscribe((state, prev) => {
            if (state.isStreaming !== prev.isStreaming) {
              sendMotion(
                state.isStreaming ? "stream-start" : state.currentReply ? "stream-end" : "stream-empty",
              );
            }
          })
        : undefined;
  const listeners: Promise<() => void>[] = [];
  let timer: number | undefined;
  let stopDaylight: (() => void) | undefined;
  // Use elapsed time, independent of animation frame rate and background throttling.
  if (role === "main" || (!desktop && role === "settings")) {
    stopDaylight = syncDaylight();
    syncWater(waterKey, true);
    let last = performance.now();
    timer = window.setInterval(() => {
      const now = performance.now();
      useWaterStore.getState().tickWater(now - last);
      tickAmbient();
      last = now;
      if (desktop) {
        const state = snapshot();
        void emitTo("settings", "pet-status", state);
        if (state.hardware.connected) void emitTo("chat", "pet-status", state);
      }
    }, 1000);
  }
  if (desktop && role === "main") {
    void setOnTop(settings.onTop).catch(console.error);
    listeners.push(
      listen("aeri-pet-sync", () => usePetStore.getState().emitEmotionEvent({ type: "user_interaction" })),
    );
  } else if (desktop) {
    listeners.push(
      listen<ReturnType<typeof snapshot>>("pet-status", ({ payload }) => {
        const hw = useHardwareStore.getState();
        if (payload.hardware.connected || hw.connected) {
          useHardwareStore.setState({
            ...payload.hardware,
            selectedPort: payload.hardware.connected ? payload.hardware.selectedPort : hw.selectedPort,
            lastConnectedPort: payload.hardware.connected ? payload.hardware.selectedPort : "",
          });
        }
        useWaterStore.setState(payload.water);
        if (payload.avatar === useProfileStore.getState().petAvatar)
          usePetStore.setState({ emotion: payload.emotion });
      }),
    );
    listeners.push(
      listen<{ connected: boolean; port?: string }>("hardware_status_changed", ({ payload }) => {
        useHardwareStore.setState({
          connected: payload.connected,
          lastConnectedPort: payload.connected && payload.port ? payload.port : "",
        });
      }),
    );
  }
  return () => {
    window.removeEventListener("storage", rehydrate);
    unsubscribe();
    stopMotion?.();
    stopTray?.();
    stopFocus?.();
    stopCompanion?.();
    stopDaylight?.();
    stopSwitch();
    stopReply();
    clearInterval(timer);
    for (const listener of listeners) void listener.then((f) => f());
  };
}
