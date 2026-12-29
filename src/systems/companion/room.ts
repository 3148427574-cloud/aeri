import type { Growth } from "./growth";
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

export type Trip = { stop: Stop; nap?: boolean };

// These are stage directions only. Even a full nap in the preview leaves the
// desktop's energy, sleep timer, journal and daily wish untouched.
export function routine(
  pet: Pet,
  growth: Pick<Growth, "scores" | "wish">,
  night: boolean,
  energy: number,
  roll: number,
  choice: number,
): Trip {
  const [affection, play, rest] = growth.scores;
  const display = growth.wish?.counts.flatMap((count, slot) => (count ? [slot] : [])) ?? [];
  const snooze = night ? 0.58 + rest * 0.003 : rest * 0.003;
  // Turn back into the room at the window. The Z and ? are drawn into the
  // sleep and curiosity frames and must not be mirrored with the walk.
  if (energy < 0.25 || roll < snooze) return { stop: { left: 39, face: 1, action: "stretch" }, nap: true };
  const awake = (roll - snooze) / (1 - snooze);
  if (display.length && awake < 0.18 + play * 0.004) {
    return { stop: visit(pet, display[Math.floor(choice * display.length)]) };
  }
  if (awake > 0.82 - affection * 0.002)
    return { stop: { left: 58, face: 1, action: choice < 0.55 ? "wag_tail" : "happy" } };
  return { stop: { left: 42, face: 1, action: choice < play * 0.006 ? "bounce" : "curious_look" } };
}
