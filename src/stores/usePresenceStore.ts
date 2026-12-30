import { create } from "zustand";
import { pets, type Pet } from "../systems/animation/animations";
import { companion } from "../systems/companion/growth";
import {
  durations,
  emptyDiary,
  focusEntry,
  minute,
  recordEntry,
  type Diary,
  type Focus,
} from "../systems/companion/presence";
import { useProfileStore } from "./useProfileStore";
import { usePetStore } from "./usePetStore";

// Separate from growth: a presence heartbeat must never rewrite a pet's journal.
const key = (pet: Pet) => "aeri_presence_v1_" + pet;
function read(pet: Pet): Diary {
  const raw = localStorage.getItem(key(pet));
  if (raw === null) return emptyDiary();
  const d: Diary = JSON.parse(raw);
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (
    !Array.isArray(d?.signals) ||
    !d.signals.every((s) => typeof s === "string") ||
    d.signals.length > 5 ||
    !Array.isArray(d.entries) ||
    d.entries.length > 12 ||
    ![d.seen, d.day, d.bonus, d.spokenAt, d.reunionDay].every((n) => n === undefined || (count(n) && n <= 8.64e15)) ||
    !count(d.sessions) ||
    !count(d.minutes) ||
    !d.entries.every(
      (e) =>
        e &&
        Number.isSafeInteger(e.at) &&
        e.at > 0 &&
        e.at <= 8.64e15 &&
        (e.kind === "invite"
          ? [0, 1, 2].includes(e.item)
          : e.kind === "return"
            ? count(e.days)
            : e.kind === "focus" && count(e.minutes) && typeof e.complete === "boolean"),
    )
  )
    throw new Error("Unreadable presence history");
  return d;
}
function load(pet: Pet) {
  try {
    return { data: read(pet), error: false };
  } catch {
    return { data: emptyDiary(), error: true };
  }
}
type State = {
  diaries: Record<Pet, ReturnType<typeof load>>;
  focus?: Focus;
  noteOpen?: boolean;
};
export const usePresenceStore = create<State>(() => ({
  diaries: Object.fromEntries(pets.map((p) => [p, load(p)])) as State["diaries"],
}));
export function syncPresence(changed: string | null) {
  for (const pet of pets) {
    if (changed && key(pet) !== changed) continue;
    usePresenceStore.setState((s) => ({ diaries: { ...s.diaries, [pet]: load(pet) } }));
  }
}
export function saveDiary(pet: Pet, change: (data: Diary) => Diary) {
  try {
    const data = change(read(pet));
    localStorage.setItem(key(pet), JSON.stringify(data));
    usePresenceStore.setState((s) => ({ diaries: { ...s.diaries, [pet]: { data, error: false } } }));
    return true;
  } catch {
    usePresenceStore.setState((s) => ({
      diaries: { ...s.diaries, [pet]: { ...s.diaries[pet], error: true } },
    }));
    return false;
  }
}

// Only the live desktop (or standalone browser preview) owns a timer.
// A closed app must never award sessions for time it didn't spend with you.
export function changeFocus(minutes: number) {
  const pet = companion(useProfileStore.getState().petAvatar);
  const focus = usePresenceStore.getState().focus;
  if (minutes === 0) {
    if (!focus) return;
    const event = focusEntry(focus, Date.now());
    usePresenceStore.setState({ focus: undefined });
    if (event) saveDiary(focus.pet, (d) => recordEntry(d, event));
  } else if (pet && !focus && durations.some((m) => m === minutes)) {
    usePresenceStore.setState({ focus: { pet, start: Date.now(), minutes } });
    const p = usePetStore.getState();
    if (
      p.currentState === "IDLE" &&
      !p.commanded &&
      (p.currentClipName === "walk" || usePresenceStore.getState().noteOpen)
    )
      p.playAnimation("idle");
  }
}

export function ownFocus(owner: () => boolean) {
  let timer: number | undefined;
  const stop = usePresenceStore.subscribe(({ focus }, previous) => {
    if (focus === previous.focus) return;
    window.clearInterval(timer);
    if (focus && owner())
      timer = window.setInterval(() => {
        const elapsed = Date.now() - focus.start;
        if (elapsed >= focus.minutes * minute || elapsed < 0) changeFocus(0);
      }, 1000);
  });
  const switchPet = useProfileStore.subscribe(({ petAvatar }, prev) => {
    if (petAvatar !== prev.petAvatar) {
      if (owner()) changeFocus(0);
      else usePresenceStore.setState({ focus: undefined });
    }
  });
  return () => {
    stop();
    switchPet();
    window.clearInterval(timer);
  };
}
