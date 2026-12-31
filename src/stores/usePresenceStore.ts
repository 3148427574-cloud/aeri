import { create } from "zustand";
import { pets, type Pet } from "../systems/animation/animations";
import { companion } from "../systems/companion/growth";
import {
  durations,
  validateDiary,
  emptyDiary,
  focusEntry,
  isFocusTag,
  minute,
  recordEntry,
  type Diary,
  type Focus,
  type FocusTag,
} from "../systems/companion/presence";
import { useProfileStore } from "./useProfileStore";
import { usePetStore } from "./usePetStore";

// Separate from growth: a presence heartbeat must never rewrite a pet's journal.
const key = (pet: Pet) => "aeri_presence_v1_" + pet;
function read(pet: Pet): Diary {
  const raw = localStorage.getItem(key(pet));
  if (raw === null) return emptyDiary();
  const d: Diary = JSON.parse(raw);
  validateDiary(d);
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
export function changeFocus(minutes: number, tag?: FocusTag) {
  const pet = companion(useProfileStore.getState().petAvatar);
  const focus = usePresenceStore.getState().focus;
  if (minutes === 0) {
    if (!focus) return;
    const event = focusEntry(focus, Date.now());
    // The completion note reads the live tag when the entry is saved.
    if (event) saveDiary(focus.pet, (d) => recordEntry(d, event));
    usePresenceStore.setState({ focus: undefined });
  } else if (pet && !focus && durations.some((m) => m === minutes)) {
    usePresenceStore.setState({ focus: { pet, start: Date.now(), minutes, tag: isFocusTag(tag) ? tag : undefined } });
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
  function schedule(focus?: Focus) {
    window.clearInterval(timer);
    if (focus && owner())
      timer = window.setInterval(() => {
        const elapsed = Date.now() - focus.start;
        if (elapsed >= focus.minutes * minute || elapsed < 0) changeFocus(0);
      }, 1000);
  }
  schedule(usePresenceStore.getState().focus);
  const stop = usePresenceStore.subscribe(({ focus }, previous) => {
    if (focus !== previous.focus) schedule(focus);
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
