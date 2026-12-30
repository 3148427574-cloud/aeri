import type { Pet, Action } from "../animation/animations";
import type { PetState } from "../animation/controller";
import type { Direction, Point } from "./perch";

export type Attention = { direction: Direction; action?: Action };
export type Quiet = { state: PetState; focus: boolean; chat: boolean; reduced: boolean; note: boolean };

export function quiet(q: Quiet) {
  return q.state !== "IDLE" || q.focus || q.chat || q.reduced || q.note;
}

export function attention(pet: Pet, familiar: boolean, delta: Point, facing: Direction,
  now: number, last: number, roll: number, blocked: boolean): Attention | undefined {
  const distance = Math.hypot(delta.x, delta.y);
  if (blocked || distance > 140 || now - last < 8000) return;
  const direction = Math.abs(delta.x) < 6 ? facing : delta.x > 0 ? 1 : -1;
  const friendly = pet === "puppy" || (pet === "cat" && familiar);
  if (distance > 68) {
    const chance = friendly ? 0.38 : pet === "panda" ? 0.12 : 0.26;
    return { direction, action: roll < chance ? friendly ? "wag_tail" : "curious_look" : undefined };
  }
  if (friendly) return { direction, action: roll < 0.74 ? "wag_tail" : "happy" };
  if (pet === "chick") return { direction, action: roll < 0.55 ? "bounce" : "curious_look" };
  return { direction, action: pet === "panda" && roll < 0.25 ? "happy" : "curious_look" };
}
