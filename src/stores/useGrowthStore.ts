import { create } from "zustand";
import { pets, type Pet } from "../systems/animation/animations";
import { grow, isGrowth, newGrowth, type Growth, type Kind } from "../systems/companion/growth";
import type { EmotionState } from "../systems/emotion/types";

const key = (pet: Pet) => "aeri_growth_v1_" + pet;
function load(pet: Pet): Growth {
  const raw = localStorage.getItem(key(pet));
  if (raw === null) return newGrowth(pet);
  const saved = JSON.parse(raw);
  if (!isGrowth(saved)) throw new Error("Unreadable growth record");
  return saved;
}
type Slot = { data: Growth; error: boolean };
function read(pet: Pet): Slot {
  try {
    return { data: load(pet), error: false };
  } catch {
    return { data: newGrowth(pet), error: true };
  }
}
export const useGrowthStore = create<Record<Pet, Slot>>(
  () => Object.fromEntries(pets.map((p) => [p, read(p)])) as Record<Pet, Slot>,
);
export const growthOf = (pet: Pet) => useGrowthStore.getState()[pet].data;

export function syncGrowth(changed: string | null) {
  for (const pet of pets) if (!changed || changed === key(pet)) useGrowthStore.setState({ [pet]: read(pet) });
}

// A chat response can finish in a second window while the user touches the pet.
export function remember(pet: Pet, kind: Kind, mood?: EmotionState) {
  const at = Date.now();
  const save = () => {
    const slot = useGrowthStore.getState()[pet];
    let data = slot.data;
    try {
      const disk = load(pet);
      data = grow(slot.error && slot.data.first ? slot.data : disk, kind, at, mood);
      localStorage.setItem(key(pet), JSON.stringify(data));
      useGrowthStore.setState({ [pet]: { data, error: false } });
    } catch {
      if (data === slot.data) data = grow(slot.data, kind, at, mood);
      useGrowthStore.setState({ [pet]: { data, error: true } });
    }
  };
  if (navigator.locks) void navigator.locks.request(key(pet), save).catch(save);
  else save();
}
