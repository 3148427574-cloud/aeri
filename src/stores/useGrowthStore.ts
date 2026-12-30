import { fulfillWish, localDay } from "../systems/companion/wishes";
import { create } from "zustand";
import { pets, type Pet } from "../systems/animation/animations";
import { grow, isGrowth, newGrowth, type Growth, type Kind } from "../systems/companion/growth";
import type { EmotionState } from "../systems/emotion/types";

const key = (pet: Pet) => "aeri_growth_v1_" + pet;
type Interaction = { guest?: boolean; kind: Kind; at: number; mood?: EmotionState };
type Slot = { data: Growth; error: boolean; pending?: Interaction[] };

function record(pet: Pet, previous: Growth, { kind, at, mood, guest }: Interaction): Growth {
  return {
    ...grow(previous, kind, at, mood),
    wish: guest ? previous.wish : fulfillWish(pet, previous, kind, at),
  };
}

// A temporary read failure can leave us with an empty or stale in-memory
// journal. Replay only unsaved interactions on the latest valid disk record.
function load(pet: Pet, pending: Interaction[] = []): Growth {
  const raw = localStorage.getItem(key(pet));
  const saved: Growth = raw === null ? newGrowth(pet) : JSON.parse(raw);
  if (!isGrowth(saved)) throw new Error("Unreadable growth record");
  return pending.reduce((data, event) => {
    const latest = data.recent[0]?.at ?? 0;
    if (event.at >= latest) return record(pet, data, event);

    // A newer interaction arrived from another window. Do not rewind the
    // cooldown or mood, or let a delayed event earn a later day's gift.
    const merged = grow(data, event.kind, latest);
    merged.first = Math.min(merged.first, event.at);
    merged.recent = [...data.recent, { kind: event.kind, at: event.at }]
      .sort((a, b) => b.at - a.at)
      .slice(0, merged.recent.length);
    if (!event.guest && localDay(event.at) === localDay(latest)) merged.wish = fulfillWish(pet, data, event.kind, event.at);
    return merged;
  }, saved);
}

function read(pet: Pet, previous?: Slot): Slot {
  const pending = previous?.pending;
  try {
    return { data: load(pet, pending), error: !!pending, pending };
  } catch {
    return { data: previous?.data ?? newGrowth(pet), error: true, pending };
  }
}
export const useGrowthStore = create<Record<Pet, Slot>>(
  () => Object.fromEntries(pets.map((p) => [p, read(p)])) as Record<Pet, Slot>,
);
export const growthOf = (pet: Pet) => useGrowthStore.getState()[pet].data;

export function syncGrowth(changed: string | null) {
  for (const pet of pets) {
    if (changed && changed !== key(pet)) continue;
    const previous = changed ? useGrowthStore.getState()[pet] : undefined;
    useGrowthStore.setState({ [pet]: read(pet, previous) });
  }
}

// A chat response can finish in a second window while the user touches the pet.
export function remember(pet: Pet, kind: Kind, mood?: EmotionState) {
  saveInteraction(pet, { kind, at: Date.now(), mood });
}

// A guest pat counts toward growth without creating or claiming today's wish.
export function patGuest(pet: Pet) {
  saveInteraction(pet, { kind: "pat", at: Date.now(), guest: true });
}

function saveInteraction(pet: Pet, event: Interaction) {
  const save = () => {
    const slot = useGrowthStore.getState()[pet];
    let data: Growth | undefined;
    try {
      data = record(pet, load(pet, slot.pending), event);
      localStorage.setItem(key(pet), JSON.stringify(data));
    } catch {
      const pending = [...(slot.pending ?? []), event];
      data ??= record(pet, slot.data, event);
      useGrowthStore.setState({ [pet]: { data, error: true, pending } });
      return;
    }
    useGrowthStore.setState({ [pet]: { data, error: false } });
  };
  if (navigator.locks) void navigator.locks.request(key(pet), save).catch(save);
  else save();
}
