import { faces } from "./heads.mjs";

const coats = {
  puppy: { o: "4a4c4e", O: "797e82", t: "35353a", a: "9fa4a7", u: "dedfe1", x: "271f21" },
  cat: { o: "ffab45", O: "ffca64", t: "d97931", s: "f79437", p: "ff9296" },
  bunny: { o: "fffefa", t: "cfc4d5", a: "c7bed2", u: "e8e1eb", p: "ffaeb7", r: "ee878f" },
  panda: { x: "261e2b", o: "3a3644", O: "585468", s: "2c2934", t: "201d2a", p: "ffacaa", a: "b9b7c8" },
  chick: { o: "ffe45a", O: "fff199", a: "f6b832", s: "ff9d31", t: "f9b431", b: "ef7622" },
};
const { sin, cos, round, abs, PI, max, min } = Math;
const TAU = 2 * PI;
// All poses use a 48px cell. Ground is row 44. The extra sky leaves room for ears and jumps.
export function draw(pet, action, i, n) {
  const dog = pet === "puppy",
    cat = pet === "cat",
    rabbit = pet === "bunny",
    bear = pet === "panda",
    bird = pet === "chick";
  const pal = {
    x: "382833",
    k: "221d25",
    K: "281e25",
    w: "fffefa",
    u: "f4ebeb",
    a: "d4c5cd",
    p: "f89694",
    r: "ec686e",
    ...coats[pet],
  };
  const pixels = new Uint32Array(48 * 48);
  function dot(x, y, c) {
    x = round(x);
    y = round(y);
    if (!c || c === ".") return;
    if (x < 0 || x > 47 || y < 0 || y > 47) throw Error([pet, action, i, x, y].join(" "));
    const color = pal[c] || c;
    if (color.length !== 6) throw Error(color);
    pixels[y * 48 + x] = parseInt(color + "ff", 16);
  }
  function oval(x, y, a, b, c) {
    a = round(a);
    b = round(b);
    for (let dy = -b; dy <= b; dy++) {
      const width = Math.floor((a + 0.38) * Math.sqrt(1 - (dy / (b + 0.28)) ** 2));
      for (let dx = -width; dx <= width; dx++) dot(x + dx, y + dy, c);
    }
  }
  function ball(x, y, a, b, c, shadow) {
    oval(x, y, a, b, "x");
    oval(x, y, a - 1, b - 1, shadow || c);
    if (shadow) oval(x, y - 1, a - 1, b - 2, c);
  }
  function stroke(points, r, c) {
    for (let j = 1; j < points.length; j++) {
      const [x, y] = points[j - 1],
        [X, Y] = points[j],
        steps = max(1, Math.ceil(max(abs(X - x), abs(Y - y))));
      for (let q = 0; q <= steps; q++) oval(x + ((X - x) * q) / steps, y + ((Y - y) * q) / steps, r, r, c);
    }
  }
  function limb(points, r, fur) {
    stroke(points, r, "x");
    stroke(points, r - 1, fur);
  }
  const walk = action === "walk",
    sleep = action === "sleep",
    think = action === "thinking",
    wag = action === "wag_tail";
  const joy = action === "happy",
    excited = action === "excited",
    bounce = action === "bounce";
  const stretch = action === "stretch",
    sad = action === "ear_droop",
    look = action === "curious_look";
  const shake = action === "shiver",
    talk = action === "talking",
    idle = action === "idle";
  const phase = (TAU * i) / n,
    beat = sin(phase),
    arc = sin((PI * i) / (n - 1)) ** 2;
  const j = excited ? i % 8 : i;
  const jump = bounce || excited;
  const flight = jump ? (excited ? [0, 0, 3, 6, 5, 2, 0, 0] : [0, 0, 0, 4, 8, 10, 9, 6, 2, 0, 0, 0])[j] : 0;
  const lift =
    round(flight * (bear ? 0.55 : rabbit ? 1.18 : bird ? 0.84 : 1)) +
    (walk && rabbit ? [0, 0, 2, 4, 4, 3, 1, 0][i] : 0);
  const dip = jump ? (excited ? [0, 2, 0, 0, 0, 0, 2, 0] : [0, 2, 3, 0, 0, 0, 0, 0, 0, 3, 1, 0])[j] : 0;
  const stride = walk ? cos(phase) : 0;
  const foot = 44 - lift;
  const sway = shake ? (i % 2) * 2 - 1 : walk && bear ? round(beat * 2) : wag ? round(sin(phase * 2)) : 0;
  const breath = idle || sleep || think || talk ? round(beat) : 0;
  const low = sleep ? 1 : stretch || sad ? arc : 0;
  const bob = round(
    dip +
      (walk
        ? rabbit
          ? i === 1
            ? 2
            : 0
          : Math.cos(phase * 2) * (bird ? 1.2 : 0.7)
        : joy
          ? sin(phase * 2) * 1.6
          : 0),
  );
  const cx = 22 + sway + (bird || bear ? 2 : 0);
  const torso = Math.min(
    foot - (bear ? 8 : bird ? 7 : 6),
    foot - (dog ? 9 : cat ? 8 : bird ? 9 : 10) + bob + round(low * 3) + breath,
  );
  const curl = wag || excited || joy ? sin(phase * 2) : beat;
  // Tail behind the silhouette. The cat curls its tail over the paws when asleep.
  if (cat || dog) {
    const root = cx - 6,
      Y = torso;
    const path = cat
      ? [
          [root, Y + 2],
          [root - 4, Y + 1],
          [root - 6, Y - 2],
          [root - 6 + curl * 2, Y - 7],
          [root - 4 + curl * 3, Y - 9 - 2 * cos(phase)],
        ]
      : [
          [root, Y],
          [root - 4, Y - 2],
          [root - 6 + curl * 2, Y - 4 + curl * 3],
        ];
    if (!sleep) {
      limb(path, 2, "o");
      oval(...path.at(-1), 1, 1, dog ? "u" : "O");
      if (cat) oval(...path[2], 1, 0, "t");
    }
  } else if (rabbit) ball(cx - 8, torso - 1 + round(curl), 3, 3, "w", "a");
  else if (bear && wag) ball(cx - 9, torso + round(2 * curl), 3, 3, "w", "a");

  // Four-point gait, alternating diagonal paws. Rabbits plant both rear feet together.
  function paw(front, near) {
    const sign = (front ? 1 : -1) * (near ? 1 : -1);
    const hip = cx + (front ? 5 : -5) + (near ? -2 : 2);
    const reach = walk && !rabbit ? sign * stride * 3 : 0;
    const up = walk && !rabbit ? max(0, sign * beat) * 3 : 0;
    const toe = hip + round(reach + (front ? low * 6 : -low * 3) + (lift ? (front ? 1 : -1) * 2 : 0));
    const y = foot - round(up) - (lift > 0 ? (front ? 2 : 1) : 0);
    const fur = near ? "o" : rabbit ? "a" : "t";
    const path = [
      [hip, torso],
      [hip + round(reach * 0.4) + (front ? -1 : 1), y - 5],
      [toe, y - 2],
    ];
    limb(path, 2, fur);
    oval(toe + 1, y - 1, 2, 1, "x");
    oval(toe + 1, y - 1, 1, 0, near ? "w" : "a");
    dot(toe, y - 2, near ? "w" : "a");
  }
  const four = !bird && !bear;
  if (four && !sleep && !rabbit) {
    paw(false, false);
    paw(true, false);
  }
  if ((bird || bear) && !sleep)
    for (const side of [-1, 1]) {
      const dx = walk ? round(stride * side * (bear ? 2 : 3)) : 0;
      const off = walk ? round(max(0, beat * side) * (bird ? 4 : 3)) : lift ? 1 : 0;
      const x = cx + side * 5 + dx,
        Y = foot - off;
      if (bird) {
        stroke(
          [
            [cx + side * 4, torso],
            [x, Y - 1],
          ],
          1,
          "x",
        );
        stroke(
          [
            [cx + side * 4, torso],
            [x, Y - 1],
          ],
          0,
          "b",
        );
        oval(x + 1, Y - 1, 3, 1, "x");
        oval(x + 1, Y - 1, 2, 0, "s");
      } else ball(x, Y - 2, 4, 2, "o", "t");
    }
  const width = sleep ? 13 : bird || bear ? 10 : dog || walk ? 9 : 8;
  const height = sleep ? 5 : bird ? 7 : bear ? 8 : 6;
  const fur = bear ? "w" : "o";
  if (cat && lift) ball(cx - 3, torso - 3, 7, 6, "o", "t");
  ball(cx, torso, width, height, fur, bear ? "a" : "t");
  oval(cx + 3, torso + 1, width - 5, height - 2, bird ? "O" : "w");
  if (cat && !sleep) {
    if (lift) oval(cx - 4, torso - 5, 4, 3, "o");
    for (const x of [-5, -2]) oval(cx + x, torso - (lift ? 6 : 3), 0, 2, "t");
  }
  if (four && !sleep && !rabbit) {
    paw(false, true);
    paw(true, true);
    oval(cx - 6, torso, 3, 3, "o");
    oval(cx + 3, torso, 3, 3, dog || rabbit ? "w" : "o");
  }
  if (rabbit && !sleep) {
    // Rounded haunches, long hind foot and a pair of tucked front paws.
    const tuck = lift ? 2 : 0;
    const heel = cx - 6 - round(low * 2) - tuck;
    ball(heel, foot - 5 - tuck, 5, 4, "w", "u");
    ball(heel + 2, foot - 2 - tuck, 5, 2, "w", "u");
    oval(heel, foot - 5 - tuck, 3, 2, "w");
    for (const side of [1, -1]) {
      const x = cx + 5 + side * 3 + round(low * 4);
      const y = foot - 2 - (lift ? 3 : 0);
      limb(
        [
          [cx + 4 + side * 2, torso],
          [x, y],
        ],
        2,
        side === 1 ? "u" : "w",
      );
      if (!lift) {
        oval(x, y, 1, 1, "w");
        dot(x + 1, y + 1, "p");
      }
    }
    oval(cx - 2, foot - 7 - tuck, 4, 3, "w");
  }
  if (sleep) {
    ball(cx - 1, 41, 9, 3, fur, bear ? "u" : "t");
    if (!bird) ball(cx + 9, 42, 4, 2, bear ? "o" : "w");
  }
  // Articulated head: quantized rotation, ear follow-through and expression cels.
  const {
    art,
    eyes,
    pivot: [px, py],
    ears,
  } = faces[pet];
  const rows = art
    .trim()
    .split("\n")
    .map((l) => [...l]);
  const closed =
    sleep || (idle && i === 5) || (sad && i >= 4 && i <= 6) || (jump && dip >= 2) || (stretch && arc > 0.5);
  const smile = joy || excited;
  for (const ex of eyes.slice(0, 2)) {
    const ey = eyes[2];
    const patch = (dx, dy, c) => {
      rows[ey + dy][ex + dx] = c;
    };
    if (closed || smile) {
      for (let x = -1; x <= 2; x++) patch(x, 0, bear ? "0c0911" : "k");
      patch(-1, smile ? 1 : -1, bear ? "0c0911" : "k");
      patch(2, smile ? 1 : -1, bear ? "0c0911" : "k");
    } else {
      for (let x = 0; x < 2; x++) for (let y = -1; y <= 1; y++) patch(x, y, "k");
      if (bear || look || think) patch(0, -1, "w");
    }
  }
  if (dog && (closed || (talk && i % 2 === 0))) {
    for (let y = 16; y < 19; y++)
      for (let x = 12; x <= 16; x++) rows[y][x] = y === 16 && x >= 13 ? "k" : y === 18 ? "u" : "w";
  }
  if (!bird && !dog && ((talk && i % 2) || smile)) {
    const y = rabbit ? 20 : bear ? 14 : 15;
    const x = cat ? 17 : rabbit ? 16 : 18;
    for (let d = -1; d <= 1; d++) rows[y][x + d] = "k";
    rows[y + 1][x] = "p";
  }
  const tilt = think
    ? -0.19 + 0.09 * beat
    : look
      ? 0.29 * sin(phase)
      : sleep
        ? 0.1
        : shake
          ? 0.05 * sway
          : walk
            ? (bear ? 0.17 : 0.07) * beat
            : sad
              ? 0.24 * arc
              : stretch
                ? 0.14 * arc
                : joy
                  ? 0.12 * beat
                  : 0;
  const headX =
    cx +
    (dog ? 6 : bird ? 0 : bear ? 1 : cat ? 3 : 2) +
    round(
      (walk && four ? 2 : 0) + (stretch ? 4 * arc : 0) + (look ? 2 * beat : 0) + (sleep ? (cat ? -1 : 2) : 0),
    );
  const headY =
    foot -
    (dog ? 16 : cat ? 16 : rabbit ? 13 : bird ? 11 : 16) +
    round(
      bob +
        breath +
        (sleep ? (bird ? 3 : rabbit ? 5 : dog ? 7 : 8) : low * (bird ? 3 : 6)) +
        (think ? beat : 0) +
        (talk ? i % 2 : 0) +
        (walk && bird ? sin(phase * 2) : 0),
    );
  const dx = cos(tilt),
    dy = sin(tilt);
  if (rabbit) {
    // Swing the ear tips behind the head. Keep the base attached as the head tilts.
    for (const side of [-1, 1]) {
      const lag = jump ? cos((j - 1) * 0.84) : sin(phase + (side === 1 ? 1.4 : 0));
      const angle =
        tilt + side * (0.22 + low * 1.08 + lag * (jump ? 0.49 : walk ? 0.32 : think ? 0.36 : 0.13));
      const x = headX + round(side * 5 * dx + 6 * dy),
        y = headY + round(side * 5 * dy - 6 * dx);
      const tip = [x + round(8 * sin(angle)), y - round(8 * cos(angle))];
      limb([[x, y], tip], 3, "w");
      stroke([[x, y], tip], 1, "p");
    }
  }
  for (let v = -22; v <= 12; v++)
    for (let u = -18; u <= 18; u++) {
      let x = px + u * dx + v * dy,
        y = py + v * dx - u * dy;
      if (rabbit && y < ears) {
        if (y < ears - 1 || x < 9 || x > 20) continue;
        dot(headX + u, headY + v, round(y) === ears - 1 && x > 13 && x < 17 ? "x" : "w");
        continue;
      }
      if (y < ears) {
        const side = x < px ? -1 : 1;
        const lag = jump ? cos((j - 1) * 0.84) : sin(phase + (side === 1 ? 1.4 : 0));
        const fold = dog ? low * 0.5 + lag * 0.17 : lag * 0.16;
        const depth = ears - y;
        y -= depth * max(0, 0.65 * fold);
        x -= side * fold * (ears - y);
      }
      const c = rows[round(y)]?.[round(x)];
      if (c && c !== ".") dot(headX + u, headY + v, c);
    }
  if (bird) {
    const gape = talk ? i % 2 : joy || excited ? 1 : 0;
    oval(headX + 3, headY + 1, 3, 1, "x");
    oval(headX + 3, headY + 1 + gape, 3, 1, "x");
    oval(headX + 3, headY, 2, 0, "s");
    oval(headX + 3, headY + 1 + gape, 2, 0, "b");
  }
  if ((bear || bird) && !sleep) {
    for (const side of [1, -1]) {
      const flap =
        jump || joy || wag || excited
          ? (1 + sin(phase * 3)) * 0.5
          : think && side === -1
            ? 0.5 + 0.5 * beat
            : 0;
      const reach = think && bear && side === -1;
      const start = [cx + side * 8, torso - (bird ? 0 : 1)];
      const end = [
        cx + side * (reach ? 11 : 9 + round(flap * 5)),
        Math.min(foot - 3, torso + round(reach ? -8 + beat * 2 : 4 - flap * 9 + side * stride * 3)),
      ];
      limb([start, end], bird ? 2 : 3, "o");
      oval(...end, bird ? 1 : 2, 1, "O");
    }
  }
  if (sleep && cat) {
    limb(
      [
        [cx - 10, 38],
        [cx - 9, 41],
        [cx - 5, 42],
        [cx + 2, 42],
        [cx + 6, 41 + breath],
      ],
      2,
      "o",
    );
    for (const q of [-5, 0]) oval(cx + q, 42, 0, 1, "t");
  }
  // Pixel punctuation is part of each cel, including a white keyline on the night scene.
  function glyph(x, y, pattern, color) {
    const points = [];
    pattern.split("/").forEach((row, j) =>
      [...row].forEach((v, k) => {
        if (v === "#") points.push([x + k, y + j]);
      }),
    );
    for (const p of points) oval(...p, 1, 1, "w");
    for (const p of points) dot(...p, color);
  }
  if (think) {
    const y = rabbit ? 9 : 12;
    oval(13, y + 7, 1, 1, "w");
    oval(10, y, 5, 4, "w");
    for (let k = 0; k <= i % 3; k++) dot(8 + k * 2, y, "604b96");
  } else if (sleep) {
    const y = 19 - (i % 6);
    glyph(12 - (i % 6), y, "#####/...#./..#../.#.../#####", "7967ca");
    if (i % 6 > 2) glyph(17, y + 6, "###/.#./###", "9983dd");
  } else if (joy || excited)
    glyph(7, 11 + round(beat * 2), ".##.##./#######/#######/.#####./..###../...#...", "f25276");
  else if (look && arc > 0.22) glyph(8, 10 - round(arc * 2), ".##./#..#/..#./.#../..../.#..", "7755cb");
  return pixels;
}
