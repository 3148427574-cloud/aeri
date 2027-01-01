import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useAudioStore } from "../stores/useAudioStore";
import { companion } from "../systems/companion/growth";
import { requestInteraction } from "./companion";
import { changeFocus, usePresenceStore } from "../stores/usePresenceStore";
import { useProfileStore } from "../stores/useProfileStore";
import { useSettingsStore } from "../stores/useSettingsStore";
import { useWaterStore } from "../stores/useWaterStore";
import { pets } from "../systems/animation/animations";
import { durations, isFocusTag, minute } from "../systems/companion/presence";
import { roster } from "../systems/ecosystem/flock";

export function setMultiPet(multiPet: boolean, { preserveRoster = false } = {}) {
  const { petsAtHome, update } = useSettingsStore.getState();
  const main = useProfileStore.getState().petAvatar;
  const recall = multiPet && !preserveRoster && !roster(main, true, petsAtHome).length;
  update(recall ? { multiPet, petsAtHome: [] } : { multiPet });
}

function apply(action: string) {
  const settings = useSettingsStore.getState();
  switch (action) {
    case "visibility": return settings.update({ petVisible: !settings.petVisible });
    case "multi": return setMultiPet(!settings.multiPet);
    case "focus": return changeFocus(usePresenceStore.getState().focus ? 0 : 25);
    case "play":
      // Recheck a click queued before a hide, pet switch or focus start.
      if (settings.petVisible && companion(useProfileStore.getState().petAvatar) && !usePresenceStore.getState().focus)
        void requestInteraction("play");
      return;
    case "ambient": {
      const audio = useAudioStore.getState();
      return audio.setAmbientMode(audio.ambientMode === "off" ? audio.lastAmbientMode : "off");
    }
    case "drink": return useWaterStore.getState().record("drink");
    default: {
      const petAvatar = pets.find(id => action === "pet-" + id);
      if (petAvatar) useProfileStore.getState().updateProfile({ petAvatar });
    }
  }
}

// Resume only time spent running. Closing the app never earns offline minutes.
// Keep the live session outside exported diaries and invalidate it on restore.
export function persistFocus() {
  const key = "aeri_focus_v1";
  function save() {
    try {
      const { focus } = usePresenceStore.getState();
      if (!focus) return localStorage.removeItem(key);
      const { pet, minutes, start, tag } = focus;
      localStorage.setItem(key, JSON.stringify({
        pet, minutes, tag, elapsed: Date.now() - start, archive: localStorage.getItem("aeri_restore"),
      }));
    } catch (error) {
      console.error(error);
    }
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw && !usePresenceStore.getState().focus) {
      const { pet, minutes, elapsed, archive, tag } = JSON.parse(raw);
      if (archive === localStorage.getItem("aeri_restore") && pet === useProfileStore.getState().petAvatar &&
          pets.includes(pet) && durations.includes(minutes) && Number.isSafeInteger(elapsed) &&
          elapsed >= 0 && elapsed < minutes * minute) {
        usePresenceStore.setState({
          focus: { pet, minutes, start: Date.now() - elapsed, tag: isFocusTag(tag) ? tag : undefined },
        });
      } else localStorage.removeItem(key);
    }
  } catch (error) {
    console.error(error);
  }
  let timer: number | undefined;
  function schedule() {
    clearInterval(timer);
    save();
    if (usePresenceStore.getState().focus) timer = window.setInterval(save, 5000);
  }
  const stop = usePresenceStore.subscribe((s, prev) => { if (s.focus !== prev.focus) schedule(); });
  schedule();
  return () => { stop(); clearInterval(timer); };
}

// One native writer, independent of whether the animation tree is mounted.
// Re-read the latest roster after a slow webview creation or a batch restore.
let pending = Promise.resolve();
export function connectTray() {
  let disposed = false;
  let lastWindows = "";
  let lastMenu = "";
  function sync() {
    pending = pending.then(async () => {
      if (disposed) return;
      const { petAvatar: pet } = useProfileStore.getState();
      const { petVisible: visible, multiPet, petsAtHome, onTop } = useSettingsStore.getState();
      const focusActive = !!usePresenceStore.getState().focus;
      const ambientOn = useAudioStore.getState().ambientMode !== "off";
      const menu = { pet, visible, multiPet, focusActive, ambientOn };
      const key = JSON.stringify(menu);
      if (lastMenu !== key) {
        lastMenu = key;
        await invoke("sync_tray_state", menu).catch(error => {
          lastMenu = "";
          console.error(error);
        });
      }
      const windows = { mainPet: pet, visible, onTop, pets: roster(pet, visible && multiPet, petsAtHome) };
      const next = JSON.stringify(windows);
      if (lastWindows !== next) {
        await invoke("sync_companion_windows", windows);
        lastWindows = next;
      }
    }).catch(console.error);
  }
  const off = listen<string>("tray-action", ({ payload }) => {
    if (disposed) return;
    // Native check items also toggle when the current pet is reselected.
    if (payload.startsWith("pet-")) lastMenu = "";
    apply(payload);
    sync();
  });
  const stops = [
    useSettingsStore.subscribe(sync),
    useProfileStore.subscribe(sync),
    useAudioStore.subscribe((state, prev) => { if (state.ambientMode !== prev.ambientMode) sync(); }),
    usePresenceStore.subscribe((state, prev) => { if (state.focus !== prev.focus) sync(); }),
  ];
  sync();
  return () => {
    disposed = true;
    stops.forEach(stop => stop());
    void off.then(remove => remove());
  };
}
