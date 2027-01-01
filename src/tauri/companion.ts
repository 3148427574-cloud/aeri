import { ownAmbient } from "./ambient";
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
import { durations, focusEntry, isFocusTag, type FocusTag } from "../systems/companion/presence";
import { desktop, role } from "./windows";
import { canTossToy } from "../systems/companion/toy";
import type { Pet } from "../systems/animation/animations";

type Target = { x: number; y: number };
export type Toss = { pet: Pet; id: number; sound: boolean; target?: Target };
// One live play surface per window. A later mount or periodic sync must never replay a toss.
let showToss: ((toss: Toss) => void) | undefined;
export function listenForToss(show: (toss: Toss) => void) {
  showToss = show;
  return () => { showToss = undefined; };
}

// The desktop owns the clock. Mirror only the fields needed by the studio.
type Cue = "note" | "focus_done" | "pat" | "play";
function status(cue?: Cue, toss?: Toss) {
  const { emotion, currentState, currentClipName, interactionId } = usePetStore.getState();
  return {
    cue,
    toss,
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

function publish(cue?: Cue, toss?: Toss) {
  if (desktop) void emitTo("settings", "pet-mood", status(cue, toss)).catch(console.error);
  else browser?.postMessage(status(cue, toss));
}

// Only sound an accepted gesture. Wake has already left SLEEPING at this point.
function interact(gesture: Gesture, target?: Target, remote = false) {
  const before = usePetStore.getState();
  const pet = companion(useProfileStore.getState().petAvatar);
  before.interact(gesture);
  const after = usePetStore.getState();
  if (after.interactionId === before.interactionId || gesture === "sleep") return;
  if (gesture === "play" && after.currentClipName === "stretch") return;
  // Test the same pre-debit energy as reaction(), including exactly 25%.
  if (gesture === "play" && pet && canTossToy({
    pet, state: before.currentState, energy: before.emotion.energy, focus: !!usePresenceStore.getState().focus,
  })) {
    const toss = { pet, id: after.interactionId, target, sound: !remote };
    if (role === "main") publish(undefined, { ...toss, sound: remote });
    if (showToss && !document.hidden) showToss(toss);
    else if (!remote && !document.hidden) playSfx("play");
    return;
  }
  const sound = remote ? publish : playSfx;
  sound(gesture === "play" ? "play" : "pat");
}

export async function requestInteraction(gesture: Gesture, target?: Target) {
  if (role === "main") return interact(gesture);
  const touch = { gesture, target, avatar: useProfileStore.getState().petAvatar };
  if (desktop) return emitTo("main", "pet-touch", touch);
  if (standalone()) interact(gesture, target);
  else browser?.postMessage(touch);
}

// A checkmark is a preview, never a pat or a growth event. Automatic clips
// yield to sleep, drags and other actions in the animation controller.
function cheerTask() {
  if (!usePresenceStore.getState().focus && companion(useProfileStore.getState().petAvatar))
    usePetStore.getState().playAnimation("happy", true);
}

export function requestTaskCheer() {
  const command = { avatar: useProfileStore.getState().petAvatar, taskCheer: true };
  if (role === "main" || (!desktop && standalone())) return cheerTask();
  if (desktop) void emitTo("main", "pet-touch", command).catch(console.error);
  else browser?.postMessage(command);
}

export async function requestHealth(health: Health | number | "undo", source?: "preset") {
  const water = useWaterStore.getState();
  const day = water.journal.day;
  if (role === "main" || (!desktop && standalone()))
    return health === "undo" ? water.undoDrink(day) : water.record(health, undefined, source);
  const command = { avatar: useProfileStore.getState().petAvatar, health, day, source };
  if (desktop) return emitTo("main", "pet-touch", command);
  browser?.postMessage(command);
}

let ambient: ReturnType<typeof ownAmbient>;
export function requestAmbientPreview(preview: boolean) {
  const command = { avatar: useProfileStore.getState().petAvatar, preview };
  if (desktop) void emitTo("main", "pet-touch", command).catch(() => {});
  else if (standalone()) ambient?.audition(preview);
  else browser?.postMessage(command);
}

export function tickAmbient() {
  ambient?.tick();
}

export async function requestFocus(minutes: number, tag?: FocusTag) {
  const command = { avatar: useProfileStore.getState().petAvatar, minutes, tag };
  if (role === "main") return changeFocus(minutes, tag);
  if (desktop) return emitTo("main", "pet-touch", command);
  if (standalone()) changeFocus(minutes, tag);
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
  ambient = ownAmbient(owner);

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
      if ("taskCheer" in value && value.taskCheer === true) return cheerTask();
      if ("preview" in value && typeof value.preview === "boolean") return ambient?.audition(value.preview);
      if ("health" in value) {
        const action = value.health;
        if (action === "undo" && "day" in value && typeof value.day === "string")
          return useWaterStore.getState().undoDrink(value.day);
        if (action === "drink" || action === "stretch" || (typeof action === "number" && goals.includes(action)))
          useWaterStore.getState().record(action, publish, "source" in value && value.source === "preset" ? "preset" : undefined);
        return;
      }
      if ("minutes" in value && (value.minutes === 0 || durations.some((m) => m === value.minutes)))
        return changeFocus(Number(value.minutes), "tag" in value && isFocusTag(value.tag) ? value.tag : undefined);
      if (!("gesture" in value)) return;
      const point = "target" in value ? value.target : undefined;
      const target = point && typeof point === "object" && "x" in point && "y" in point &&
        typeof point.x === "number" && typeof point.y === "number" &&
        Number.isFinite(point.x) && Number.isFinite(point.y) ? { x: point.x, y: point.y } : undefined;
      if (isGesture(value.gesture)) interact(value.gesture, target, true);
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
    function receive({ avatar, cue, toss, focus, emotion, currentState, currentClipName, interactionId }: Status) {
      if (avatar !== useProfileStore.getState().petAvatar) return;
      lastDesktopUpdate = performance.now();
      ambient?.refresh();
      if (focus?.tag !== undefined && !isFocusTag(focus.tag)) focus = { ...focus, tag: undefined };
      usePresenceStore.setState({ focus });
      usePetStore.setState({ emotion, currentState, currentClipName, interactionId, animationElapsed: 0 });
      if (cue) localCue(cue);
      if (toss && !document.hidden) {
        if (showToss) showToss(toss);
        else if (toss.sound) localCue("play");
      }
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
    ambient?.dispose();
    ambient = undefined;
    if (off) void off.then((fn) => fn());
    clearInterval(timer);
    channel?.close();
    browser = undefined;
    lastDesktopUpdate = -Infinity;
  };
}
