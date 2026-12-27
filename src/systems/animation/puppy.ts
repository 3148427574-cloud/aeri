import { sequence, type Action } from "./animations.ts";

// All measurements are in puppy.png's native pixels. Its fur blocks are ~14px.
// Keep the face and ears together, with no resampling, rotation or skew.
export const puppySize = 768;
const ground = 720;
const jumpHeight = [0, 0, 64, 144, 176, 128, 48, 0];

export function puppyPose(action: Action, frame: number) {
  const count = sequence("puppy", action).frames.length;
  const phase = (2 * Math.PI * frame) / count;
  const wave = Math.sin(phase);
  const ease = Math.sin((Math.PI * frame) / (count - 1)) ** 2;
  const bounce = action === "bounce" || action === "excited";
  const index = frame % 8;
  const sleeping = action === "sleep";
  const wag = action === "wag_tail" || action === "happy";
  const stretch = action === "stretch";
  const sad = action === "ear_droop";
  const lift = bounce ? jumpHeight[index] * (action === "excited" ? 0.55 : 1) : 0;
  let body = -6 * wave;
  if (sleeping) body = 106 + 6 * wave;
  if (stretch) body = 53 * ease;
  if (sad) body = 30 * ease;
  if (action === "thinking") body = -14 * wave;
  if (action === "walk") body = 6 * Math.sin(4 * phase);
  if (action === "happy") body = -20 * Math.abs(wave);
  if (bounce) body = [0, 26, 8, 0, 0, 0, 8, 20][index];
  const offset = action === "shiver" ? (frame % 2 ? -6 : 6) : action === "curious_look" ? 12 * wave : 0;
  const baseline = ground - Math.round(lift);
  const x = Math.round((puppySize - 494) / 2 + offset),
    y = baseline - 480 + Math.round(body);
  return {
    x,
    y,
    baseline,
    wag: Math.round(wag ? 34 * Math.sin(phase * 2) : sleeping ? 0 : wave * 8),
    reach: Math.round(stretch ? 56 * ease : lift ? 28 * wave : 0),
    closed: sleeping || (action === "idle" && frame === 5) || ((stretch || sad) && ease > 0.6),
    quiet: sleeping || sad || (action === "talking" && frame % 2 === 0),
    sleeping,
  };
}

export function paintPuppy(
  ctx: CanvasRenderingContext2D,
  original: CanvasImageSource,
  walk: CanvasImageSource | undefined,
  action: Action,
  frame: number,
) {
  const { x, y, baseline, wag, reach, closed, quiet, sleeping } = puppyPose(action, frame);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(x, y);
  const feet = baseline - y;
  const block = (color: string, u: number, v: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(u, v, w, h);
  };
  // The master pose is also the avatar. Keep even its antialiased pixel edges.
  if (action === "idle" && frame === 0) {
    ctx.drawImage(original, 0, 0);
    ctx.restore();
    return;
  }

  // Only the lower body yields to weight. Splice the original walking paws
  // below the bib, never the alternate faces in the old motion strips.
  if (walk) {
    ctx.drawImage(walk, 0, 322, 493, 146, -12, 329, 493, feet - 329);
  } else if (sleeping) {
    block("#251f20", 42, 315, 345, feet - 315);
    block("#474a4b", 42, 315, 190, feet - 330);
    block("#e3e3e3", 194, 315, 182, feet - 330);
    ctx.drawImage(original, 41, 410, 83, 70, 41, feet - 70, 83, 70);
    ctx.drawImage(original, 240, 418, 122, 62, 293, 330, 122, feet - 330);
  } else {
    const separation = Math.round(reach * 0.4);
    ctx.drawImage(original, 0, 330, 210, 150, -separation, 330, 210 + separation, feet - 330);
    ctx.drawImage(original, 210, 330, 284, 150, 210, 330, 284 + reach, feet - 330);
    if (action === "idle") ctx.drawImage(original, 0, 480, 494, 25, 0, feet, 494, 25);
  }
  // Split the tail along the gap between the tail tip and the ear.
  if (wag) {
    ctx.drawImage(original, 0, 269, 110, 61, 0, 269, 110, 61);
    block("#241e1f", 54, 233, 56, 36);
    block("#363739", 66, 247, 44, 22);
    ctx.save();
    ctx.translate(80, 266);
    ctx.rotate(wag / 85);
    ctx.drawImage(original, 0, 180, 97, 89, -80, -86, 97, 89);
    ctx.restore();
    ctx.drawImage(original, 110, 0, 384, 330, 110, 0, 384, 330);
  } else ctx.drawImage(original, 0, 0, 494, 330, 0, 0, 494, 330);

  if (closed) {
    block("#484a4b", 302, 178, 28, 28);
    block("#858687", 398, 164, 14, 28);
    block("#150f10", 294, 190, 40, 13);
    block("#150f10", 288, 183, 12, 12);
    block("#150f10", 397, 179, 22, 12);
  }
  if (action === "thinking") {
    const lift = Math.round(5 * Math.sin((frame * Math.PI) / 6));
    block("#252223", 296, 152 + lift, 34, 9);
    block("#252223", 395, 142 - lift, 17, 9);
  }
  if (action === "talking" && !quiet) {
    block("#302225", 344, 238, 60, 42);
    block("#eaa59d", 354, 254, 40, 18);
  }
  if (quiet) {
    block("#f5f5f5", 343, 233, 69, 41);
    block("#302829", 344, 240, 58, 10);
    block("#302829", 400, 233, 12, 10);
  }
  // Small hand-pixelled cues are outside the silhouette.
  function mark(u: number, v: number, pattern: string, color: string) {
    const dots = pattern
      .split("/")
      .flatMap((row, b) => Array.from(row, (c, a) => ({ a, b, c })))
      .filter((d) => d.c === "#");
    for (const { a, b } of dots) block(sleeping ? "#52436f" : "#fffdf6", u + 12 * a - 4, v + 12 * b - 4, 20, 20);
    for (const { a, b } of dots) block(color, u + 12 * a, v + 12 * b, 12, 12);
  }
  if (sleeping) mark(54 - 5 * (frame % 6), 72 - 9 * (frame % 6), "####/..#./.#../####", "#fff2ba");
  if (action === "thinking") mark(70, 54, ["#", "#.#", "#.#.#"][Math.floor(frame / 2) % 3], "#675488");
  if (action === "curious_look") mark(55, 40, ".##./#..#/..#./.#../..../.#..", "#775c88");
  if (action === "happy" || action === "excited")
    mark(36, 64 + wag / 2, ".#.#./#####/#####/.###./..#..", "#ee6873");
  ctx.restore();
}
