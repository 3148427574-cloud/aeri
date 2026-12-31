import { sequence, type Action, type Pet } from "../animation/animations.ts";
import { puppyPose } from "../animation/puppy.ts";

export const accessories = {
  sakura_clip: { name: "樱花小发夹", price: 12 },
  red_scarf: { name: "暖红小围巾", price: 16 },
  clover: { name: "幸运四叶草", price: 14 },
  shades: { name: "像素小墨镜", price: 22 },
  crown: { name: "迷你小皇冠", price: 28 },
};
export type Accessory = keyof typeof accessories;
export const accessoryIds = Object.keys(accessories) as Accessory[];

// Top left including the outline, relative to the head centre in draw.mjs.
// The collie uses the origin of the unscaled 494px master instead.
type Anchor = [x: number, y: number];
export const anchors: Record<Pet, Record<Accessory, Anchor>> = {
  puppy: { sakura_clip: [131, 34], red_scarf: [157, 281], clover: [152, -9], shades: [255, 149], crown: [195, 10] },
  cat: { sakura_clip: [-11, -10], red_scarf: [-10, 5], clover: [-10, -15], shades: [-6, -2], crown: [-5, -13] },
  bunny: { sakura_clip: [-10, -10], red_scarf: [-10, 5], clover: [-11, -14], shades: [-6, -2], crown: [-5, -13] },
  panda: { sakura_clip: [-12, -10], red_scarf: [-10, 6], clover: [-11, -15], shades: [-6, -2], crown: [-5, -14] },
  chick: { sakura_clip: [-10, -9], red_scarf: [-9, 5], clover: [-10, -15], shades: [-5, -2], crown: [-4, -14] },
};

// Follow the face, not the paws. Match the atlas generator's rounding order,
// including the landing dip, the rabbit's extra hop and the chick's short neck.
function head(pet: Exclude<Pet, "puppy">, action: Action, i: number) {
  const { sin, cos, round, PI } = Math;
  const n = sequence(pet, action).frames.length;
  const phase = 2 * PI * i / n, beat = sin(phase), arc = sin(PI * i / (n - 1)) ** 2;
  const rabbit = pet === "bunny", bear = pet === "panda", bird = pet === "chick";
  const walk = action === "walk", stretch = action === "stretch", think = action === "thinking";
  const excited = action === "excited", jump = action === "bounce" || excited;
  const j = excited ? i % 8 : i;
  const lift = excited ? [0,0,3,6,5,2,0,0][j] : jump ? [0,0,0,4,8,10,9,6,2,0,0,0][j] : 0;
  const foot = 43 - round(lift * (bear ? 0.6 : rabbit ? 1.15 : bird ? 0.85 : 1))
    - (walk && rabbit ? [0,0,2,4,4,3,1,0][i] : 0);
  const dip = excited ? [0,2,0,0,0,0,2,0][j] : jump ? [0,2,3,0,0,0,0,0,0,3,1,0][j] : 0;
  const sway = action === "shiver" ? (i % 2) * 2 - 1 : walk && bear ? round(beat * 2)
    : action === "wag_tail" ? round(sin(phase * 2)) : 0;
  const low = action === "sleep" ? 1 : stretch || action === "ear_droop" ? arc : 0;
  const breathing = ["sleep","thinking","talking","shiver","idle"].includes(action) ? round(beat) : 0;
  const bob = round(dip + (walk ? (rabbit ? (i === 1 ? 2 : 0) : cos(phase * 2))
    : action === "happy" ? sin(phase * 2) * 1.2 : 0));
  const x = 25 + sway + round((stretch && !bird ? 4 * arc : 0)
    + (action === "curious_look" ? beat * 2 : think ? beat : 0) + (walk && !bird ? 1 : 0));
  const y = Math.min(foot - (bird ? 11 : 8), foot - (bird ? 12 : rabbit ? 14 : 16)
    + bob + breathing + round(low * (bird ? (stretch ? -3 : 3) : stretch ? 5 : 7)
      + (think ? beat : 0) + (action === "talking" ? i % 2 : 0) + (walk && bird ? sin(phase * 2) : 0)));
  return { x, y, low };
}

export function accessoryPose(pet: Pet, id: Accessory, action: Action, frame: number) {
  if (id === "shades" && action === "sleep") return;
  const [dx, dy] = anchors[pet][id];
  if (pet === "puppy") {
    const { x, y } = puppyPose(action, frame);
    return { x: x + dx, y: y + dy, unit: id === "shades" ? 11 : 12, tuck: false };
  }
  const { x, y, low } = head(pet, action, frame);
  const scarf = id === "red_scarf";
  const tuck = scarf && y + dy > 37;
  const pin = id === "sakura_clip" || id === "clover";
  return {
    x: x + dx - (scarf && action === "stretch" && pet !== "chick" ? Math.round(3 * low) : 0) - (tuck ? 2 : 0),
    y: y + dy + (pin ? Math.round(low) : 0) - (tuck ? 1 : 0),
    tuck,
    unit: 1,
  };
}
