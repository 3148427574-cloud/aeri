import { face } from "./heads.mjs";

const ink = "2a2220";
const coats = {
  cat: { h: "ffdf9a", m: "f8b45f", t: "c96d3a", s: "e58b46", d: "b86636", a: "ffdaa0", r: "e89470" },
  bunny: { m: "fffcf6", t: "b5989f", s: "e5d9dc", d: "b59ba5", a: "ccbac1", p: "ffb2af", r: "f88f94" },
  panda: { m: "fffaf3", s: "dcd3ce", d: "3e4048", t: "262631", a: "636672" },
  chick: {
    a: "a77552",
    h: "fff1a6",
    m: "ffda68",
    s: "f5ad42",
    t: "d88437",
    d: "c26a37",
    b: "dc7532",
    r: "ff9b35",
    p: "ffab7d",
  },
};

const { sin, cos, round, abs, PI, max, min } = Math;
function painter(colors) {
  const pixels = new Uint32Array(48 * 48);
  function dot(x, y, c) {
    x = round(x);
    y = round(y);
    if (x < 1 || x > 46 || y < 1 || y > 44) throw Error([x, y, c].join(" "));
    const code = colors[c] || c;
    if (code.length !== 6) throw Error(code);
    pixels[y * 48 + x] = parseInt(code + "ff", 16);
  }
  function oval(x, y, a, b, c) {
    for (let dy = -b; dy <= b; dy++) {
      const w = Math.floor((a + 0.4) * Math.sqrt(1 - (dy / (b + 0.3)) ** 2));
      for (let dx = -w; dx <= w; dx++) dot(x + dx, y + dy, c);
    }
  }
  function ball(x, y, a, b, c, shade) {
    oval(x, y, a, b, shade);
    oval(x, y - 1, a, b - 1, c);
  }
  function stroke(points, r, c) {
    for (let j = 1; j < points.length; j++) {
      const [x, y] = points[j - 1],
        [X, Y] = points[j];
      const steps = max(1, Math.ceil(max(abs(X - x), abs(Y - y))));
      for (let k = 0; k <= steps; k++) oval(x + ((X - x) * k) / steps, y + ((Y - y) * k) / steps, r, r, c);
    }
  }
  // One exterior outline for the complete silhouette. Inside, use only coat shadows.
  function outline() {
    const boundary = [];
    pixels.forEach((v, k) => {
      if (!v) return;
      for (const off of [-48, -1, 1, 48]) if (!pixels[k + off]) boundary.push(k + off);
    });
    const color = parseInt(ink + "ff", 16);
    for (const k of boundary) pixels[k] = color;
  }
  return { pixels, dot, oval, ball, stroke, outline };
}

export function draw(pet, action, i, n) {
  const cat = pet === "cat",
    bunny = pet === "bunny",
    bear = pet === "panda",
    bird = pet === "chick";
  const p = painter({ w: "fffaf3", p: "ffa49d", u: "ebe1dd", ...coats[pet] });
  const { pixels, dot, oval, ball, stroke, outline } = p;
  const sleep = action === "sleep",
    walk = action === "walk",
    think = action === "thinking";
  const happy = action === "happy",
    wag = action === "wag_tail",
    excited = action === "excited";
  const talk = action === "talking",
    look = action === "curious_look",
    sad = action === "ear_droop";
  const jump = action === "bounce" || excited,
    stretch = action === "stretch",
    shiver = action === "shiver";
  const phase = (2 * PI * i) / n,
    beat = sin(phase),
    arc = sin((PI * i) / (n - 1)) ** 2;
  const j = excited ? i % 8 : i;
  const flight = jump ? (excited ? [0, 0, 3, 6, 5, 2, 0, 0] : [0, 0, 0, 4, 8, 10, 9, 6, 2, 0, 0, 0])[j] : 0;
  const lift =
    round(flight * (bear ? 0.6 : bunny ? 1.15 : bird ? 0.85 : 1)) +
    (walk && bunny ? [0, 0, 2, 4, 4, 3, 1, 0][i] : 0);
  const dip = jump ? (excited ? [0, 2, 0, 0, 0, 0, 2, 0] : [0, 2, 3, 0, 0, 0, 0, 0, 0, 3, 1, 0])[j] : 0;
  const sway = shiver ? (i % 2) * 2 - 1 : walk && bear ? round(beat * 2) : wag ? round(sin(phase * 2)) : 0;
  const foot = 43 - lift;
  const low = sleep ? 1 : stretch || sad ? arc : 0;
  const breathing = sleep || think || talk || shiver || action === "idle" ? round(beat) : 0;
  const bob = round(
    dip + (walk ? (bunny ? (i === 1 ? 2 : 0) : cos(phase * 2)) : happy ? sin(phase * 2) * 1.2 : 0),
  );
  const cx = (bird ? 23 : bear ? 23 : 21) + sway;
  const cy = min(foot - 6, foot - 9 + bob + round(stretch ? -2 * arc : low * 3) + breathing);
  const dx = walk ? cos(phase) : 0;
  const curl = wag || happy || excited ? sin(phase * 2) : beat;
  const ex =
    cx +
    (bird ? 2 : bear ? 2 : 4) +
    round(
      (stretch ? (bird ? 0 : 4) * arc : 0) + (look ? beat * 2 : think ? beat : 0) + (walk && !bird ? 1 : 0),
    );
  const ey = min(
    foot - (bird ? 11 : 8),
    foot -
      (bird ? 12 : bunny ? 14 : 16) +
      bob +
      breathing +
      round(
        low * (bird && stretch ? -3 : bird ? 3 : stretch ? 5 : 7) +
          (think ? beat : 0) +
          (talk ? i % 2 : 0) +
          (walk && bird ? sin(phase * 2) : 0),
      ),
  );
  const ear = round((jump ? cos((j - 1) * 0.84) : sin(phase + 0.3)) * (bunny ? 2 : 1));
  if (cat && !sleep) {
    const end = [cx - 12 + round(2 * curl), cy - 7 + round(cos(phase) * 2 - (stretch ? 5 * arc : 0))];
    stroke([[cx - 6, cy + 1], [cx - 11, cy + 1], [cx - 13, cy - 2], end], 2, "s");
    stroke([[cx - 7, cy], [cx - 11, cy], [cx - 13, cy - 3], end], 1, "m");
    oval(cx - 13, cy - 3, 2, 0, "t");
    oval(...end, 2, 2, "h");
  } else if (bunny) ball(cx - 9, cy + round(curl), 3, 3, "w", "s");
  else if (bear && wag) ball(cx - 10, cy + round(2 * curl), 2, 2, "w", "s");
  else if (bird)
    stroke(
      [
        [cx - 6, cy],
        [cx - 11, cy - 1 + round(curl)],
        [cx - 8, cy + 3],
      ],
      1,
      "s",
    );

  function paw(front, near) {
    const sign = (front ? 1 : -1) * (near ? 1 : -1);
    const hip = cx + (front ? 5 : -5) + (near ? -1 : 3);
    const toe = hip + round(sign * dx * 3 + (front ? low * 5 : -low * 2) + (lift ? (front ? 2 : -1) : 0));
    const y = foot - (walk && !bunny ? round(max(0, beat * sign) * 3) : lift ? 2 : 0);
    const fur = near ? "m" : "s";
    stroke(
      [
        [hip, cy],
        [toe, y - 2],
      ],
      2,
      near ? "s" : "t",
    );
    stroke(
      [
        [hip, cy],
        [toe, y - 2],
      ],
      1,
      fur,
    );
    ball(toe + 1, y - 1, 2, 1, near ? "w" : "u", near ? "u" : "s");
  }
  if (!sleep) {
    if (cat) {
      paw(false, false);
      paw(true, false);
    }
    if (bird || bear)
      for (const side of [-1, 1]) {
        const x = cx + side * 5 + round(dx * side * 2),
          y = foot - (walk ? round(max(0, beat * side) * 3) : lift ? 1 : 0);
        if (bird) {
          stroke(
            [
              [cx + side * 4, cy],
              [x, y - 1],
            ],
            1,
            "b",
          );
          oval(x + 1, y - 1, 3, 1, "r");
          oval(x + 1, y, 2, 0, "b");
        } else ball(x, y - 2, 4, 2, "d", "t");
      }
  }
  if (bird && stretch) ball(cx, foot - 7, 8, 5, "m", "s");
  if (!bird) {
    const w = sleep ? 13 : bear ? 10 : 9,
      h = sleep ? 5 : bear ? 8 : 6;
    ball(cx, min(cy, foot - h), w, h, "m", "s");
    if (stretch && !bird)
      stroke(
        [
          [cx, cy],
          [cx + 5, cy + round(arc * 4)],
        ],
        4,
        "m",
      );
    oval(cx + 3, min(cy + 2, foot - 5), 5, 4, "w");
    if (sleep) ball(cx, foot - 2, 10, 2, bear ? "d" : "m", bear ? "t" : "s");
    else if (cat) {
      paw(false, true);
      paw(true, true);
      ball(cx - 5, cy + 1, 4, 4, "m", "s");
      for (const k of [-7, -5])
        stroke(
          [
            [cx + k, cy - 2],
            [cx + k + 1, cy],
          ],
          0,
          "t",
        );
      oval(cx + 4, cy, 2, 3, "w");
      if (stretch && arc > 0.25) ball(cx + 10 + round(arc * 5), foot - 1, 4, 1, "w", "u");
    } else if (bunny) {
      const tuck = lift ? 2 : 0;
      if (stretch)
        stroke(
          [
            [cx - 3, cy],
            [cx + 5, cy + 5],
          ],
          4,
          "m",
        );
      ball(cx - 5, foot - 5 - tuck, 5, 4, "m", "s");
      ball(cx - 4, foot - 1 - tuck, 5, 1, "m", "s");
      for (const side of [-1, 1]) {
        const x = cx + 5 + side * 3 + round(low * 6);
        stroke(
          [
            [cx + 4 + side * 2, cy],
            [x, foot - 2 - tuck],
          ],
          2,
          "s",
        );
        stroke(
          [
            [cx + 4 + side * 2, cy],
            [x, foot - 2 - tuck],
          ],
          1,
          "m",
        );
      }
      oval(cx, foot - 7 - tuck, 4, 3, "m");
    }
  }
  const closed = sleep || (action === "idle" && i === 5) || (sad && arc > 0.6) || dip >= 2;
  face(p, pet, {
    x: ex,
    y: ey,
    ear,
    blink: closed,
    smile: happy || excited,
    open: (talk && i % 2) || happy || excited,
    low: round(low * (bunny ? 3 : 1)),
    sleep,
    look: look || think,
    tilt: think ? round(beat) : 0,
  });
  if ((bear || bird) && !sleep) {
    for (const side of [1, -1]) {
      const flap =
        stretch && bird
          ? arc
          : jump || happy || wag
            ? (1 + sin(phase * 3)) * 0.5
            : think && side === -1
              ? 0.55 + 0.3 * beat
              : 0;
      const near = side === -1;
      if (!near && (bird || jump || happy || wag || stretch || sad) && !(bird && stretch && arc > 0.35))
        continue;
      const sx = cx + side * (bird ? 6 : 8),
        sy = bird ? ey + 5 + round(stretch ? 3 * arc : 0) : cy + 1;
      const end = [
        cx + side * (8 + round(flap * (bird ? 3 : 2))),
        min(foot - 3, sy + round(2 - flap * 5 + side * dx * 2)),
      ];
      if (stretch && bird) {
        end[0] += side * round(2 * arc);
        end[1] += round(2 * arc);
      }
      if (stretch && bear) {
        const pawX = cx - 6 + round(12 * arc);
        stroke(
          [
            [sx, sy + 2],
            [pawX, min(foot - 2, sy + 3 + round(7 * arc))],
          ],
          2,
          "d",
        );
        continue;
      }
      stroke([[sx, sy], end], 2, bird ? "s" : "t");
      stroke(
        [
          [sx, sy - 1],
          [end[0], end[1] - 1],
        ],
        2,
        bird ? "h" : "d",
      );
      if (bird) oval(sx, sy - 1, 2, 1, "m");
      if (bear) oval(end[0], end[1] - 2, 1, 0, "a");
    }
  }
  if (sleep && bear) ball(cx + 7, foot - 1, 4, 1, "d", "t");
  if (sleep && cat) {
    stroke(
      [
        [cx - 10, 39],
        [cx - 7, 41],
        [cx - 2, 41],
        [cx + 4, 41],
      ],
      2,
      "s",
    );
    stroke(
      [
        [cx - 10, 38],
        [cx - 7, 40],
        [cx - 2, 40],
        [cx + 4, 40],
      ],
      1,
      "m",
    );
    oval(cx + 4, 40, 2, 1, "h");
    for (const k of [-6, -3]) oval(cx + k, 41, 0, 1, "t");
  }
  outline();
  function glyph(x, y, pattern, color) {
    const points = [];
    pattern.split("/").forEach((row, j) =>
      [...row].forEach((v, k) => {
        if (v === "#") points.push([x + k, y + j]);
      }),
    );
    for (const [a, b] of points) dot(a, b + 1, sleep ? "52436f" : "w");
    for (const pt of points) dot(...pt, color);
  }
  if (think) glyph(7, 14, ["#", "#.#", "#.#.#"][Math.floor(i / 2) % 3], "645378");
  if (sleep) glyph(11 - (i % 6), 17 - (i % 6), "####/..#./.#../####", "fff2ba");
  if (happy || excited) glyph(6, 12 + round(beat * 2), ".#.#./#####/#####/.###./..#..", "e65364");
  if (look && arc > 0.22) glyph(8, 11 - round(arc * 2), ".##./#..#/..#./.#../..../.#..", "7755a1");
  return pixels;
}
