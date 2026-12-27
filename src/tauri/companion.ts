import { emitTo, listen } from "@tauri-apps/api/event";
import { useProfileStore } from "../stores/useProfileStore";
import { usePetStore } from "../stores/usePetStore";
import { isGesture, type Gesture } from "../systems/companion/interaction";
import { desktop, role } from "./windows";

// The desktop owns the clock. Mirror only the fields needed by the studio.
function status() {
  const { emotion, currentState, currentClipName, interactionId } = usePetStore.getState();
  return {
    avatar: useProfileStore.getState().petAvatar,
    emotion,
    currentState,
    currentClipName,
    interactionId,
  };
}
type Status = ReturnType<typeof status>;
let browser: BroadcastChannel | undefined;
let lastDesktopUpdate = -Infinity;
const standalone = () => performance.now() - lastDesktopUpdate > 2500;

export async function requestInteraction(gesture: Gesture) {
  if (role === "main") return usePetStore.getState().interact(gesture);
  const touch = { gesture, avatar: useProfileStore.getState().petAvatar };
  if (desktop) return emitTo("main", "pet-touch", touch);
  if (standalone()) usePetStore.getState().interact(gesture);
  else browser?.postMessage(touch);
}

export function syncCompanion() {
  if (role !== "settings" && role !== "main") return;
  const channel =
    !desktop && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("aeri-companion") : undefined;
  browser = channel;
  let off: Promise<() => void> | undefined;
  let stop: (() => void) | undefined;
  let timer: number | undefined;

  if (role === "main") {
    function publish() {
      if (desktop) void emitTo("settings", "pet-mood", status()).catch(console.error);
      else channel?.postMessage(status());
    }
    function receive(value: unknown) {
      if (value === "sync") return publish();
      if (!value || typeof value !== "object" || !("gesture" in value) || !("avatar" in value)) return;
      if (isGesture(value.gesture) && value.avatar === useProfileStore.getState().petAvatar)
        usePetStore.getState().interact(value.gesture);
    }
    if (desktop) off = listen("pet-touch", ({ payload }) => receive(payload));
    else if (channel) channel.onmessage = ({ data }) => receive(data);
    stop = usePetStore.subscribe((s, prev) => {
      if (
        s.currentClipName !== prev.currentClipName ||
        s.currentState !== prev.currentState ||
        s.interactionId !== prev.interactionId
      )
        publish();
    });
    // Native windows already receive mood in the regular pet-status snapshot.
    if (channel) timer = window.setInterval(publish, 1000);
    publish();
  } else {
    function receive({ avatar, emotion, currentState, currentClipName, interactionId }: Status) {
      if (avatar !== useProfileStore.getState().petAvatar) return;
      lastDesktopUpdate = performance.now();
      usePetStore.setState({ emotion, currentState, currentClipName, interactionId, animationElapsed: 0 });
    }
    if (desktop) {
      off = listen<Status>("pet-mood", ({ payload }) => receive(payload));
      void off.then(() => emitTo("main", "pet-touch", "sync")).catch(console.error);
    } else {
      if (channel) {
        channel.onmessage = ({ data }) => {
          if (data && typeof data === "object" && data.emotion) receive(data);
        };
        channel.postMessage("sync");
      }
      // A browser preview may have only the settings tab open.
      timer = window.setInterval(() => {
        if (standalone()) usePetStore.getState().tickStore(100);
      }, 100);
    }
  }
  return () => {
    stop?.();
    if (off) void off.then((fn) => fn());
    clearInterval(timer);
    channel?.close();
    browser = undefined;
    lastDesktopUpdate = -Infinity;
  };
}
