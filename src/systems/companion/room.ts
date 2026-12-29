import { sequence, type Action, type Pet } from "../animation/animations.ts";

const reactions: Record<Pet, readonly Action[]> = {
  puppy: ["bounce", "wag_tail", "curious_look"],
  cat: ["bounce", "happy", "stretch"],
  bunny: ["happy", "curious_look", "bounce"],
  panda: ["curious_look", "happy", "stretch"],
  chick: ["happy", "bounce", "curious_look"],
};

// The objects are on the wall, by the cushion and on the cabinet.
// Approach them from the rug, leaving room for the largest avatar.
const stops = [56, 39, 61] as const;
export type Stop = { left: number; face: 1 | -1; action: Action };
export const center: Stop = { left: 50, face: 1, action: "idle" };

export function visit(pet: Pet, index: number): Stop {
  return { left: stops[index], face: index === 1 ? -1 : 1, action: reactions[pet][index] };
}

// Complete at least half a stride before settling. No desktop clock or
// growth store is involved in walking around the preview.
export function travelTime(pet: Pet, from: number, to: number) {
  const distance = Math.abs(to - from);
  if (!distance) return 0;
  const stride = sequence(pet, "walk").duration / 2;
  return Math.max(1, Math.round((distance * 68) / stride)) * stride;
}
