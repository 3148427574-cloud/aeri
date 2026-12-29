import { needsRest } from "../emotion/engine.ts";
import { personality, type Growth } from "./growth.ts";
import type { Action, Pet } from "../animation/animations";
import type { Motion } from "../animation/controller";
import type { EmotionEvent, EmotionState } from "../emotion/types";

export const gestures = ["pat", "play", "sleep", "wake"] as const;
export type Gesture = (typeof gestures)[number];

export function isGesture(value: unknown): value is Gesture {
  return gestures.some((key) => key === value);
}

export function canInteract(state: Motion["currentState"]) {
  return state === "IDLE" || state === "SLEEPING";
}

const favorites: Record<Pet, Action> = {
  puppy: "wag_tail",
  cat: "wag_tail",
  bunny: "excited",
  panda: "happy",
  chick: "happy",
};

type Reaction = { clip: Action; event?: EmotionEvent };
export function reaction(
  gesture: Gesture,
  pet: Pet,
  { currentState }: Motion,
  mood: EmotionState,
  roll: number,
  growth?: Growth,
): Reaction | null {
  if (!canInteract(currentState)) return null;
  const asleep = currentState === "SLEEPING";
  if (gesture === "wake" || (asleep && gesture === "pat")) {
    return asleep ? { clip: "stretch" } : null;
  }
  if (asleep) return null;
  if (gesture === "sleep") return { clip: "sleep" };
  if (gesture === "play") {
    if (needsRest(mood.energy)) return { clip: "stretch" };
    const clip = roll < 0.55 ? "bounce" : "excited";
    return { clip, event: { type: "play" } };
  }
  if (growth && growth.points >= 6 && roll < 0.55) {
    const learned: Action[] = ["wag_tail", "excited", "happy"];
    return { clip: learned[personality(pet, growth).lead], event: { type: "user_interaction" } };
  }
  const clip = roll < 0.5 ? favorites[pet] : roll < 0.8 ? "happy" : mood.joy > 0.65 ? "excited" : "wag_tail";
  return { clip, event: { type: "user_interaction" } };
}

export const dragThreshold = 5;
export const doubleTapMs = 220;
type Point = { screenX: number; screenY: number };
export function isDrag(start: Point, point: Point) {
  return Math.hypot(point.screenX - start.screenX, point.screenY - start.screenY) >= dragThreshold;
}
