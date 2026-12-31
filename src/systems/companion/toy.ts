import { pets, type Action, type Pet } from "../animation/animations.ts";
import { needsRest } from "../emotion/engine.ts";
import { keepsakes } from "./wishes.ts";

type Style = "glide" | "roll" | "hop" | "tumble" | "flutter";
type Toy = { item: number; style: Style; catchAction: Action; celebrateAction: Action; ms: number };
const toys = {
  puppy: { item: 0, style: "glide", catchAction: "bounce", celebrateAction: "wag_tail", ms: 920 },
  cat: { item: 0, style: "roll", catchAction: "excited", celebrateAction: "happy", ms: 980 },
  bunny: { item: 0, style: "hop", catchAction: "bounce", celebrateAction: "happy", ms: 880 },
  panda: { item: 0, style: "tumble", catchAction: "walk", celebrateAction: "happy", ms: 1020 },
  chick: { item: 1, style: "flutter", catchAction: "curious_look", celebrateAction: "excited", ms: 1060 },
} as const satisfies Record<Pet, Toy>;

export function signatureToy(pet: Pet) {
  const toy = toys[pet];
  return { ...toy, name: keepsakes[pet][toy.item] };
}

export function canTossToy(input: { pet?: Pet; state: string; energy: number; focus: boolean }) {
  return !!input.pet && pets.includes(input.pet) && input.state === "IDLE" &&
    Number.isFinite(input.energy) && !needsRest(input.energy) && !input.focus;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

// The target is the toy centre above the floor, clear of the wall controls.
export function clampStageLanding(x: number, y: number, width: number, height: number) {
  const inset = Math.min(width / 2, Math.max(20, width * 0.18));
  return {
    x: Math.round(clamp(x, inset, width - inset)),
    y: Math.round(clamp(y, height * 0.64, Math.min(height * 0.82, height - 18))),
  };
}

const arch = (t: number) => 4 * t * (1 - t);

export function sampleToyArc(style: Style, t: number, startX: number, startY: number, endX: number, endY: number) {
  t = clamp(t, 0, 1);
  let x = startX + (endX - startX) * t;
  let lift = (endY - startY) * (1 - t);
  let rotateDeg: number;
  switch (style) {
    case "glide":
      lift += 14 * arch(t);
      rotateDeg = -12 + 20 * t;
      break;
    case "roll":
      // Meet the floor twice, with shorter and lower rebounds each time.
      if (t < 0.45) lift = (endY - startY) * (1 - (t / 0.45) ** 2) + 8 * arch(t / 0.45);
      else if (t < 0.78) lift = 18 * arch((t - 0.45) / 0.33);
      else lift = 7 * arch((t - 0.78) / 0.22);
      rotateDeg = 360 * t;
      break;
    case "hop":
      lift += 48 * arch(t);
      rotateDeg = -18 + 34 * t;
      break;
    case "tumble":
      lift += 24 * arch(t);
      rotateDeg = 360 * (1 - (1 - t) ** 2);
      break;
    case "flutter":
      x += 14 * Math.sin(4 * Math.PI * t);
      lift += 5 * Math.sin(2 * Math.PI * t);
      rotateDeg = 18 * Math.sin(4 * Math.PI * t);
      break;
  }
  return {
    x: Math.round(x),
    y: Math.round(endY - lift),
    rotateDeg,
    scale: 1,
    shadowScale: clamp(1 - Math.max(0, lift) / 110, 0.45, 1),
    landed: t === 1,
  };
}
