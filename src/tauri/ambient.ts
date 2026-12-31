import { useAudioStore } from "../stores/useAudioStore";
import { useDecorStore } from "../stores/useDecorStore";
import { usePetStore } from "../stores/usePetStore";
import { usePresenceStore } from "../stores/usePresenceStore";
import { useSettingsStore } from "../stores/useSettingsStore";
import { createAmbient } from "../systems/audio/ambient";
import { resolveSeason } from "../systems/companion/decor";
import { desktop, role } from "./windows";

export const previewMs = 4000;

// Native Settings only sends commands. Browser Settings yields to a live
// main tab, and a Web Lock serializes handovers even if heartbeats are late.
export function ownAmbient(owner: () => boolean) {
  if (desktop && role !== "main") return;
  let held = false;
  let preview = false;
  let timer: number | undefined;
  const player = createAmbient(() => {
    const { currentState, currentClipName } = usePetStore.getState();
    const { ambientMode, ambientVolume, ambientFocusOnly } = useAudioStore.getState();
    return {
      ambientMode, ambientVolume, ambientFocusOnly, preview,
      sleeping: !held || currentState === "SLEEPING" || currentClipName === "sleep",
      focus: !!usePresenceStore.getState().focus,
      night: useSettingsStore.getState().night,
      season: resolveSeason(useDecorStore.getState().data.season, new Date()),
    };
  });
  function audition(enabled: boolean) {
    window.clearTimeout(timer);
    preview = enabled;
    if (enabled) timer = window.setTimeout(() => audition(false), previewMs);
    player.sync();
  }
  let request: AbortController | undefined;
  let release: (() => void) | undefined;
  function refresh() {
    if (!owner()) {
      if (request) {
        request.abort();
        request = undefined;
        held = false;
        audition(false);
        // Keep the lock through the final fade before handing it to main.
        if (release) window.setTimeout(release, 375);
        release = undefined;
      }
      return;
    }
    if (request) return;
    request = new AbortController();
    if (desktop || !navigator.locks) {
      held = true;
      player.sync();
      return;
    }
    const { signal } = request;
    void navigator.locks.request("aeri-ambient", { signal }, () => {
      if (signal.aborted) return;
      held = true;
      player.sync();
      return new Promise<void>((resolve) => { release = resolve; });
    }).catch(() => {}); // cancelled while waiting for the previous owner
  }
  refresh();
  function unlock(event: Event) {
    // Main needs its own gesture before a later remote command. Standalone
    // Settings can wait until the user actually enables a soundscape.
    if (role === "main" || (held && owner() && useAudioStore.getState().ambientMode !== "off"))
      player.unlock(event);
  }
  const events = ["pointerdown", "keydown", "click", "change"];
  for (const event of events) window.addEventListener(event, unlock, role === "main");
  const stop = [
    useAudioStore.subscribe(({ ambientMode, ambientVolume }) => {
      if (preview && (ambientMode === "off" || !ambientVolume)) audition(false);
      else player.sync();
    }),
    useDecorStore.subscribe(player.sync),
    useSettingsStore.subscribe((s, prev) => { if (s.night !== prev.night) player.sync(); }),
    usePresenceStore.subscribe((s, prev) => { if (s.focus !== prev.focus) player.sync(); }),
    usePetStore.subscribe((s, prev) => {
      if (s.currentState !== prev.currentState || s.currentClipName !== prev.currentClipName) player.sync();
    }),
  ];
  return {
    audition, refresh,
    // The existing companion clock also catches calendar season changes.
    tick() {
      refresh();
      if (held && useAudioStore.getState().ambientMode === "auto") player.sync();
    },
    dispose() {
      window.clearTimeout(timer);
      request?.abort();
      for (const event of events) window.removeEventListener(event, unlock, role === "main");
      for (const unsubscribe of stop) unsubscribe();
      player.dispose();
      release?.();
    },
  };
}
