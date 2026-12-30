import { period } from "../companion/presence.ts";
import { needsRest } from "../emotion/engine.ts";
import { habitWeight, type Growth } from "../companion/growth.ts";
import type { Action, Pet } from "../animation/animations";
import type { EmotionState } from "../emotion/types";

interface ActionWeights {
  animation: Action;
  weights: Partial<Record<keyof EmotionState, number>>;
}

const ACTION_WEIGHTS: ActionWeights[] = [
  { animation: "bounce", weights: { joy: 0.5, energy: 0.4 } },
  { animation: "walk", weights: { energy: 0.3, curiosity: 0.3, boredom: -0.3 } },
  { animation: "happy", weights: { joy: 0.6, energy: 0.2 } },
  { animation: "thinking", weights: { curiosity: 0.5 } },
  { animation: "ear_droop", weights: { sadness: 0.5, energy: -0.2 } },
  { animation: "wag_tail", weights: { joy: 0.4, affection: 0.2 } },
  { animation: "excited", weights: { joy: 0.5, energy: 0.4, curiosity: 0.2 } },
  { animation: "curious_look", weights: { curiosity: 0.5 } },
  { animation: "shiver", weights: { sadness: 0.4, energy: -0.1 } },
  { animation: "sleep", weights: { energy: -0.25, boredom: 0.3 } },
  { animation: "stretch", weights: { energy: -0.3, boredom: 0.2 } },
];

type Habits = { pet: Pet; growth: Growth; now?: number };
let lastAction = "";
let interval = nextInterval();
function nextInterval() {
  return 5000 + Math.random() * 5000;
}

/** Sample the whole mood distribution so quieter reactions get a turn too. */
export function pickBehavior(emotion: EmotionState, roll = Math.random(), habits?: Habits): string {
  const weights = ACTION_WEIGHTS.map(({ animation, weights }) => {
    if (animation === lastAction) return 0;
    if ((animation === "shiver" || animation === "ear_droop") && emotion.sadness < 0.15) return 0;
    if (needsRest(emotion.energy)) {
      if (animation === "sleep") return 3;
      if (animation === "stretch") return 1;
      if (["bounce", "excited", "walk"].includes(animation)) return 0;
    }
    if (animation === "sleep" && emotion.energy > 0.65) return 0;
    const score = Object.entries(weights).reduce(
      (n, [key, weight]) => n + emotion[key as keyof EmotionState] * weight,
      0.18,
    );
    let weight = Math.max(0.04, score) * (habits ? habitWeight(habits.pet, habits.growth, animation) : 1);
    if (habits?.now) {
      const when = period(habits.now);
      if (when === "深夜") {
        if (["walk", "excited", "bounce"].includes(animation)) weight *= 0.12;
        if (animation === "sleep" || animation === "stretch") weight *= 4;
      }
      if (when === "早晨" && animation === "stretch") weight *= ["cat", "panda"].includes(habits.pet) ? 5 : 3;
      if (when === "傍晚" && (animation === "stretch" || animation === "wag_tail")) weight *= 2;
    }
    return weight;
  });
  let ticket = roll * weights.reduce((sum, w) => sum + w, 0);
  const index = weights.findIndex((weight) => (ticket -= weight) < 0);
  lastAction = ACTION_WEIGHTS[Math.max(0, index)].animation;
  return lastAction;
}

export function tickBehavior(idleMs: number, emotion: EmotionState, habits?: Habits): string | null {
  if (idleMs < interval) return null;
  interval = nextInterval();
  return pickBehavior(emotion, Math.random(), habits);
}
