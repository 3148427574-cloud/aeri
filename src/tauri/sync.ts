import { guest } from "./flock";
import { syncDecor } from "../stores/useDecorStore";
import { emitTo, listen } from "@tauri-apps/api/event";
import { useAudioStore } from "../stores/useAudioStore";
import { useChatStore } from "../stores/useChatStore";
import { useHardwareStore } from "../stores/useHardwareStore";
import { useMemoryStore } from "../stores/useMemoryStore";
import { useProfileStore } from "../stores/useProfileStore";
import { syncPresence } from "../stores/usePresenceStore";
import { syncGrowth } from "../stores/useGrowthStore";
import { listenPetSwitch, usePetStore } from "../stores/usePetStore";
import { useWaterStore } from "../stores/useWaterStore";
import { useConnectionStore, useSettingsStore } from "../stores/useSettingsStore";
import { syncCompanion } from "./companion";
import { listenMotion, sendMotion } from "./motion";
import { desktop, role, setOnTop } from "./windows";

// The pet window owns the sensor listeners, timers and physical reactions.
function snapshot() {
  const { connected, selectedPort, sensorData } = useHardwareStore.getState();
  const { secondsSinceLastDrink, todayDrinkCount, filteredDistance, cupPresent, wasDrinking } =
    useWaterStore.getState();
  return {
    hardware: { connected, selectedPort, sensorData },
    water: {
      secondsSinceLastDrink: Math.floor(secondsSinceLastDrink),
      todayDrinkCount,
      filteredDistance,
      cupPresent,
      wasDrinking,
    },
    avatar: useProfileStore.getState().petAvatar,
    emotion: usePetStore.getState().emotion,
  };
}

export function recordDrink() {
  if (desktop && role !== "main") return emitTo("main", "record-drink");
  useWaterStore.getState().manualDrink();
}

export function syncWindows() {
  const stores = [
    useSettingsStore,
    useConnectionStore,
    useProfileStore,
    useChatStore,
    useMemoryStore,
    useAudioStore,
  ];
  const rehydrate = (e: StorageEvent) => {
    syncGrowth(e.key);
    if (guest && e.key !== "aeri_preferences" && e.key !== "aeri_user_profile") return;
    syncPresence(e.key);
    syncDecor(e.key);
    const store = stores.find((x) => x.persist.getOptions().name === e.key);
    if (store && e.newValue) void store.persist.rehydrate();
  };
  window.addEventListener("storage", rehydrate);

  if (guest) return () => window.removeEventListener("storage", rehydrate);
  const settings = useSettingsStore.getState();
  useWaterStore.getState().setConfig(settings.water);
  const unsubscribe = useSettingsStore.subscribe(({ water }, prev) => {
    if (water.enabled !== prev.water.enabled || water.intervalSeconds !== prev.water.intervalSeconds) {
      useWaterStore.getState().dismissReminder();
    }
    if (water !== prev.water) useWaterStore.getState().setConfig(water);
  });
  const stopSwitch = listenPetSwitch();
  const stopReply = useProfileStore.subscribe((profile, prev) => {
    if (profile.petAvatar !== prev.petAvatar && useChatStore.getState().currentReply)
      useChatStore.getState().clearReply();
  });
  const stopCompanion = syncCompanion();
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
  if (desktop && role === "main") {
    void setOnTop(settings.onTop).catch(console.error);
    listeners.push(listen("record-drink", () => useWaterStore.getState().manualDrink()));
    listeners.push(
      listen("aeri-pet-sync", () => usePetStore.getState().emitEmotionEvent({ type: "user_interaction" })),
    );
    timer = window.setInterval(() => {
      const state = snapshot();
      void emitTo("settings", "pet-status", state);
      if (state.hardware.connected) void emitTo("chat", "pet-status", state);
    }, 1000);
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
  } else if (role === "settings") {
    timer = window.setInterval(() => useWaterStore.getState().tickWater(1000), 1000);
  }
  return () => {
    window.removeEventListener("storage", rehydrate);
    unsubscribe();
    stopMotion?.();
    stopCompanion?.();
    stopSwitch();
    stopReply();
    clearInterval(timer);
    for (const listener of listeners) void listener.then((f) => f());
  };
}
