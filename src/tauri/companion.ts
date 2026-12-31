import { useWaterStore } from "../stores/useWaterStore";
import { goals, type Health } from "../systems/water/journal";
import { effects, playSfx } from "../stores/useAudioStore";
import { useGrowthStore } from "../stores/useGrowthStore";
import { companion } from "../systems/companion/growth";
import { useSettingsStore } from "../stores/useSettingsStore";
import { emitTo, listen } from "@tauri-apps/api/event";
import { useProfileStore } from "../stores/useProfileStore";
import { usePetStore } from "../stores/usePetStore";
import { isGesture, type Gesture } from "../systems/companion/interaction";
import { usePresenceStore, changeFocus, ownFocus } from "../stores/usePresenceStore";
import { durations, focusEntry } from "../systems/companion/presence";
import { desktop, role } from "./windows";

// The desktop owns the clock. Mirror only the fields needed by the studio.
type Cue = "note" | "focus_done" | "pat" | "play";
function status(cue?: Cue) {
  const { emotion, currentState, currentClipName, interactionId } = usePetStore.getState();
  return {
    cue,
    focus: usePresenceStore.getState().focus,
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

// Only sound an accepted gesture. Wake has already left SLEEPING at this point.
function interact(gesture: Gesture, sound: (cue: Cue) => void) {
  const before = usePetStore.getState();
  before.interact(gesture);
  const after = usePetStore.getState();
  if (after.interactionId === before.interactionId || gesture === "sleep") return;
  if (gesture === "play" && after.currentClipName === "stretch") return;
  sound(gesture === "play" ? "play" : "pat");
}

export async function requestInteraction(gesture: Gesture) {
  if (role === "main") return interact(gesture, playSfx);
  const touch = { gesture, avatar: useProfileStore.getState().petAvatar };
  if (desktop) return emitTo("main", "pet-touch", touch);
  if (standalone()) interact(gesture, playSfx);
  else browser?.postMessage(touch);
}

export async function requestHealth(health: Health | number) {
  const command = { avatar: useProfileStore.getState().petAvatar, health };
  if (role === "main") return useWaterStore.getState().record(health);
  if (desktop) return emitTo("main", "pet-touch", command);
  if (standalone()) useWaterStore.getState().record(health);
  else browser?.postMessage(command);
}

export async function requestFocus(minutes: number) {
  const command = { avatar: useProfileStore.getState().petAvatar, minutes };
  if (role === "main") return changeFocus(minutes);
  if (desktop) return emitTo("main", "pet-touch", command);
  if (standalone()) changeFocus(minutes);
  else browser?.postMessage(command);
}

export function syncCompanion() {
  if (role !== "settings" && role !== "main") return;
  const channel =
    !desktop && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("aeri-companion") : undefined;
  browser = channel;
  let off: Promise<() => void> | undefined;
  let stop: (() => void) | undefined;
  let timer: number | undefined;
  let stopFocus: (() => void) | undefined;
  const owner = () => role === "main" || (!desktop && standalone());
  const release = ownFocus(owner);

  function publish(cue?: Cue) {
    if (desktop) void emitTo("settings", "pet-mood", status(cue)).catch(console.error);
    else channel?.postMessage(status(cue));
  }

  // A gesture in Settings cannot unlock the desktop webview. Route each
  // notification to just one context and never replay it on a later sync.
  let chime: number | undefined;
  function localCue(cue: Cue) {
    if (cue !== "note") return playSfx(cue);
    // The same pat can earn a note and a keepsake. Let the touch finish
    // first, without deferring a muted event until a later gesture.
    if (!effects.canPlay()) return;
    const avatar = useProfileStore.getState().petAvatar;
    window.clearTimeout(chime);
    chime = window.setTimeout(() => {
      if (useProfileStore.getState().petAvatar === avatar) playSfx("note");
    }, 220);
  }
  function notify(cue: Cue) {
    if (role === "main" && !effects.ready()) publish(cue);
    else localCue(cue);
  }
  const growthSound = useGrowthStore.subscribe((s, prev) => {
    if (!owner() || !useSettingsStore.getState().growthNotes) return;
    const pet = companion(useProfileStore.getState().petAvatar);
    if (!pet || s[pet] === prev[pet]) return;
    const { notes, wish } = s[pet].data;
    const old = prev[pet].data;
    const at = wish?.completedAt !== old.wish?.completedAt ? wish?.completedAt
      : notes?.[0]?.at !== old.notes?.[0]?.at ? notes?.[0]?.at : undefined;
    if (at && Math.abs(Date.now() - at) < 2000) notify("note");
  });
  const focusSound = usePresenceStore.subscribe((s, prev) => {
    if (!owner() || !prev.focus || s.focus) return;
    const session = focusEntry(prev.focus, Date.now());
    if (session?.kind === "focus" && session.complete) notify("focus_done");
  });

  if (role === "main") {
    function receive(value: unknown) {
      if (value === "sync") return publish();
      if (!value || typeof value !== "object" || !("avatar" in value)) return;
      if (value.avatar !== useProfileStore.getState().petAvatar) return;
      if ("health" in value) {
        const action = value.health;
        if (action === "drink" || action === "stretch" || (typeof action === "number" && goals.includes(action)))
          useWaterStore.getState().record(action, publish);
        return;
      }
      if ("minutes" in value && (value.minutes === 0 || durations.some((m) => m === value.minutes)))
        return changeFocus(Number(value.minutes));
      if (!("gesture" in value)) return;
      if (isGesture(value.gesture)) interact(value.gesture, publish);
    }
    if (desktop) off = listen("pet-touch", ({ payload }) => receive(payload));
    else if (channel) channel.onmessage = ({ data }) => receive(data);
    stopFocus = usePresenceStore.subscribe((s, prev) => {
      if (s.focus !== prev.focus) publish();
    });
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
    function receive({ avatar, cue, focus, emotion, currentState, currentClipName, interactionId }: Status) {
      if (avatar !== useProfileStore.getState().petAvatar) return;
      lastDesktopUpdate = performance.now();
      usePresenceStore.setState({ focus });
      usePetStore.setState({ emotion, currentState, currentClipName, interactionId, animationElapsed: 0 });
      if (cue) localCue(cue);
    }
    if (desktop) {
      off = listen<Status>("pet-mood", ({ payload }) => receive(payload));
      const refresh = () => emitTo("main", "pet-touch", "sync").catch(console.error);
      void off.then(refresh).catch(console.error);
      // A tray focus event for the new pet can arrive before its storage event.
      // Ask again after this window has switched and cleared the previous focus.
      stop = useProfileStore.subscribe((profile, prev) => {
        if (profile.petAvatar !== prev.petAvatar) void refresh();
      });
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
    window.clearTimeout(chime);
    growthSound();
    focusSound();
    stop?.();
    stopFocus?.();
    release?.();
    if (off) void off.then((fn) => fn());
    clearInterval(timer);
    channel?.close();
    browser = undefined;
    lastDesktopUpdate = -Infinity;
  };
}
