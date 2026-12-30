// Original 320 × 132 room tiles. Regenerate with node tools/pixel/room.mjs.
import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";

const spring = {
  line: ["75483e", "201d36"],
  wood: ["b27455", "684761"],
  honey: ["e6a268", "965e65"],
  rim: ["ffd597", "ca8667"],
  wall: ["fbf5e8", "282d44"],
  stripe: ["faead9", "2e334f"],
  shadow: ["dfb399", "222138"],
  board: ["e8cfaf", "33354c"],
  grain: ["d9ae8c", "2c2a42"],
  shine: ["fff1c9", "474560"],
  white: ["fffce3", "d4cff3"],
  dark: ["945847", "402f4b"],
  red: ["da6957", "a44858"],
  rose: ["ffab7d", "d47366"],
  peach: ["ffdda8", "ffb378"],
  leaf: ["549470", "34606a"],
  lime: ["96c873", "608d89"],
  pine: ["336c57", "243d55"],
  blue: ["538e9c", "3b5683"],
  sea: ["83c8bf", "547ea0"],
  mint: ["bfe8cb", "90acc7"],
  sky: ["88d6fd", "373469"],
  mist: ["d6f5ff", "82659c"],
  hill: ["6ca69e", "363662"],
  meadow: ["acd67d", "504677"],
  blossom: ["ed7b9b", "874873"],
  pink: ["ffacc2", "bf678d"],
  petal: ["ffe1da", "ffadab"],
};
// Use the same pixel grid across seasons. Glass, foliage, textiles and the
// scattered petals change colour, while the furniture and lamp stay registered.
const seasons = {
  spring: {},
  summer: {
    sky: ["73bad6", "213d63"],
    mist: ["e6f5ed", "496886"],
    hill: ["408d89", "23465a"],
    meadow: ["85bf70", "365761"],
    blossom: ["3a9864", "215362"],
    pink: ["75c963", "46887f"],
    petal: ["d0ee80", "99c079"],
    sea: ["72c5dc", "487992"],
    mint: ["c5f4e7", "89c7bc"],
  },
  autumn: {
    sky: ["ffc582", "624174"],
    mist: ["fff0b2", "ad6377"],
    hill: ["c46f50", "623b60"],
    meadow: ["f3ac55", "945366"],
    blossom: ["c13e32", "92394b"],
    pink: ["ff8138", "e3674f"],
    petal: ["ffd86a", "f9ad60"],
    sea: ["e88853", "a75151"],
    mint: ["ffdf99", "eaac79"],
    blue: ["ac4e40", "61354e"],
    pine: ["7e4a37", "3d2947"],
  },
  winter: {
    sky: ["90bce9", "2c3971"],
    mist: ["f7fcff", "7f9dd5"],
    hill: ["95b3d1", "445b92"],
    meadow: ["effaff", "a7bde0"],
    blossom: ["92b5d5", "5276a5"],
    pink: ["c7e7ff", "99b8dd"],
    petal: ["ffffff", "f0faff"],
    sea: ["93b0e0", "535493"],
    mint: ["e0f5ff", "b9c8ef"],
    blue: ["667da9", "413b71"],
    pine: ["435577", "232644"],
  },
};
function render(night, lit, season) {
  const palette = { ...spring, ...seasons[season] };
  const image = new PNG({ width: 320, height: 132 });
  let seed = 74;
  function random(max) {
    seed = (seed * 16807) % 2147483647;
    return seed % max;
  }
  function rect(x, y, w, h, c, alpha = 1) {
    const rgb = parseInt(palette[c]?.[+night] ?? c, 16);
    for (let j = Math.max(0, y); j < Math.min(132, y + h); j++)
      for (let i = Math.max(0, x); i < Math.min(320, x + w); i++) {
        const p = (j * 320 + i) * 4;
        for (let k = 0; k < 3; k++)
          image.data[p + k] = Math.round(
            image.data[p + k] * (1 - alpha) + ((rgb >> (16 - k * 8)) & 255) * alpha,
          );
        image.data[p + 3] = 255;
      }
  }
  function box(x, y, w, h, c, edge = "line") {
    rect(x, y, w, h, edge);
    rect(x + 1, y + 1, w - 2, h - 2, c);
  }
  function oval(x, y, w, h, c, a = 1) {
    for (let j = -h; j <= h; j++) {
      const r = Math.round(w * Math.sqrt(1 - (j / (h + 0.25)) ** 2));
      rect(x - r, y + j, 2 * r + 1, 1, c, a);
    }
  }
  function bloom(x, y, c) {
    rect(x - 1, y - 2, 3, 5, c);
    rect(x - 2, y - 1, 5, 3, c);
    rect(x, y, 1, 1, "peach");
  }
  function plant(x, y, n) {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const yy = y - 4 - i * 3;
      rect(x, yy, 1, y - yy, "pine");
      const xx = x + (i < n - 1 ? side * (4 + random(3)) : 0);
      rect(Math.min(x, xx), yy, Math.abs(xx - x) + 1, 1, "pine");
      oval(xx, yy - 2, 4, 3, "pine");
      oval(xx, yy - 3, 4, 2, "leaf");
      rect(xx - 2, yy - 5, 4, 1, "lime");
    }
    box(x - 6, y, 13, 9, "red");
    rect(x - 5, y + 1, 8, 6, "rose");
    rect(x - 4, y + 3, 2, 4, "peach");
    box(x - 7, y - 1, 15, 4, "peach");
  }
  // Panelled wall and planked floor
  rect(0, 0, 320, 76, "wall");
  for (let x = 2; x < 320; x += 12) {
    rect(x, 0, 3, 69, "stripe");
    for (let y = 6; y < 68; y += 17) rect(x + 1, y, 1, 2, "shadow", 0.36);
  }
  box(-2, 64, 324, 13, "wood");
  rect(0, 65, 320, 2, "rim");
  rect(0, 69, 320, 5, "honey");
  rect(0, 77, 320, 55, "board");
  for (let y = 77; y < 132; y += 11) {
    rect(0, y, 320, 1, "grain");
    rect(0, y + 1, 320, 1, "shine", 0.58);
    for (let x = random(52); x < 320; x += 66) {
      rect(x, y, 1, 11, "grain");
      rect(x + 1, y + 2, 1, 9, "shine", 0.6);
    }
    for (let i = 0; i < 48; i++)
      rect(random(320), y + 2 + random(8), 2 + random(14), 1, i % 2 ? "shine" : "grain", 0.45);
  }
  rect(0, 77, 320, 4, "line", 0.22);
  // Window with orchard, hills and a crescent moon.
  rect(72, 9, 87, 56, "shadow");
  box(70, 6, 86, 56, "honey");
  box(73, 9, 80, 50, "sky", "wood");
  for (let y = 12; y < 58; y++) rect(74, y, 78, 1, "mist", (y - 12) / 47);
  if (night) {
    for (let i = 0; i < 34; i++) rect(74 + random(78), 10 + random(30), 1, 1, "fff5bf");
    oval(132, 22, 7, 7, "fff0bb");
    oval(135, 20, 6, 6, "433b70");
    rect(118, 16, 1, 5, "fff4ca");
    rect(116, 18, 5, 1, "fff4ca");
  } else {
    for (const [x, y] of [
      [130, 25],
      [96, 33],
      [113, 19],
    ]) {
      oval(x, y, 7, 2, "white");
      oval(x + 5, y - 1, 4, 3, "white");
      rect(x - 10, y + 1, 24, 1, "white");
    }
  }
  for (let i = 0; i < 38; i++) {
    let x = 76 + random(74);
    oval(x, 49 + random(5), 7, 5 + random(8), "hill");
  }
  for (let i = 0; i < 40; i++) oval(77 + random(73), 55 + random(3), 6, 3 + random(6), "meadow");
  for (let x = 74; x < 152; x += 3) rect(x, 51 + random(7), 2, 1, "lime");
  for (let i = 0; i < 25; i++) rect(74 + i, 34 - i, 3, 4, "dark");
  for (let i = 0; i < 48; i++) {
    let x = 76 + random(29),
      y = 12 + random(14) - Math.floor((x - 76) * 0.27);
    oval(x, y, 4, 3, ["blossom", "pink", "petal"][i % 3]);
  }
  for (let i = 0; i < 14; i++) rect(78 + random(37), 19 + random(25), 2, 1, "pink");
  if (season === "winter") {
    for (const x of [96, 121, 142]) {
      const base = 55 - (x % 4);
      for (let i = 0; i < 3; i++) {
        const y = base - 17 + i * 5;
        for (let j = 0; j < 6; j++) {
          rect(x - j - i, y + j, 1 + (j + i) * 2, 1, night ? "424875" : "648eb0");
          if (j < 4) rect(x - j - i, y + j, 1 + (j + i) * 2, 1, night ? "bbccee" : "ffffff");
        }
      }
    }
    rect(74, 56, 78, 2, night ? "c4d3fc" : "ffffff");
  }
  for (const x of [71, 111, 151]) {
    box(x, 7, 5, 54, "honey", "wood");
    rect(x + 1, 8, 1, 51, "rim");
  }
  box(71, 5, 85, 5, "honey");
  rect(72, 6, 83, 1, "rim");
  box(73, 33, 80, 3, "rim", "wood");
  box(66, 58, 94, 5, "honey");
  rect(67, 59, 92, 2, "rim");
  // Gathered curtains
  for (const side of [-1, 1]) {
    for (let j = 0; j < 52; j++) {
      const w = Math.floor(j < 32 ? 16 - j * 0.38 : 5 + (j - 32) * 0.36);
      const x = side === -1 ? 65 : 161 - w;
      rect(x, 6 + j, w, 1, "blue");
      rect(x + 1, 6 + j, w - 2, 1, "sea");
      rect(x + Math.floor(w * 0.3), 6 + j, 1, 1, "mint");
      rect(x + w - 3, 6 + j, 1, 1, "blue", 0.6);
    }
    box(side < 0 ? 64 : 154, 37, 8, 4, "rim");
  }
  box(61, 3, 104, 3, "wood");
  // Rug with woven border
  oval(162, 108, 65, 19, "line", 0.24);
  for (const [w, h, c] of [
    [65, 19, "pine"],
    [64, 18, "sea"],
    [60, 16, "mint"],
    [57, 15, "blue"],
    [55, 14, "sea"],
  ])
    oval(162, 106, w, h, c);
  for (let x = 130; x <= 194; x += 8) rect(x, 122, 4, 1, "white", 0.8);
  for (let x = 119; x < 211; x += 12) {
    rect(x, 106, 5, 1, "mint");
    rect(x + 2, 105, 1, 3, "mint");
  }
  if (!night)
    for (let y = 77; y < 132; y++) {
      const offset = Math.floor((y - 77) * 0.72);
      for (const x of [72, 111]) rect(x + offset, y, 34, 1, "fff7b7", y === 101 || y === 102 ? 0.1 : 0.33);
    }
  // Window seat and cushion
  oval(72, 93, 31, 5, "line", 0.22);
  box(45, 74, 55, 17, "wood");
  box(48, 79, 49, 11, "red");
  for (let i = 0; i < 4; i++) box(50 + i * 12, 81, 9, 7, "honey", "wood");
  box(43, 72, 59, 9, "red");
  rect(44, 73, 57, 4, "rose");
  rect(47, 73, 51, 1, "peach");
  box(52, 65, 20, 10, "white");
  rect(54, 66, 16, 3, "peach");
  rect(55, 73, 14, 1, "peach");
  for (let i = 0; i < 3; i++) rect(59 + i * 4, 76, 2, 6, "peach");
  oval(29, 93, 13, 3, "line", 0.23);
  plant(29, 83, 11);
  // Display ledge with trailing vine and books
  rect(186, 45, 60, 5, "shadow");
  for (const x of [192, 234]) box(x, 44, 4, 9, "wood");
  box(183, 41, 64, 5, "wood");
  rect(184, 42, 62, 2, "rim");
  for (let i = 0; i < 4; i++) {
    let h = 9 + random(7);
    box(214 + i * 5, 41 - h, 6, h, ["red", "sea", "rim", "rose"][i]);
    rect(215 + i * 5, 43 - h, 4, 1, "white");
  }
  plant(240, 32, 3);
  for (let i = 0; i < 6; i++) {
    rect(247, 36 + i * 4, 1, 5, "pine");
    oval(247 + (i % 2 ? 2 : -2), 39 + i * 4, 2, 1, "leaf");
  }
  // Cabinet, drawers and brass knobs
  oval(251, 95, 37, 4, "line", 0.25);
  for (const x of [224, 274]) box(x, 88, 6, 8, "dark");
  box(220, 70, 64, 22, "wood");
  for (let i = 0; i < 2; i++) {
    const x = 222 + i * 30;
    box(x, 73, 30, 17, "honey", "dark");
    rect(x + 1, 74, 28, 1, "rim");
    box(x + 12, 77, 6, 4, "rim");
    rect(x + 3, 87, 16, 1, "wood", 0.56);
  }
  box(218, 67, 68, 6, "wood");
  rect(219, 68, 66, 2, "rim");
  if (lit) {
    // Warm reflected light reaches the drawer fronts and a patch of floor.
    // Keep the window, garland and each pet's sprite independent of this switch.
    for (const [r, a] of [
      [36, 0.07],
      [29, 0.09],
      [21, 0.14],
      [15, 0.24],
    ]) {
      oval(268, 52, r, r, night ? "ffd88a" : "ffb839", a);
    }
    for (let y = 58; y < 71; y++) {
      const half = 9 + Math.floor((y - 58) * 0.86);
      rect(268 - half, y, 2 * half + 1, 1, "ffe698", night ? 0.24 : 0.18);
    }
    oval(268, 69, 14, 1, "fff9bb", 0.65);
    oval(268, 99, 24, 5, "ffb34e", night ? 0.13 : 0.08);
    oval(268, 98, 16, 3, "ffdc80", night ? 0.12 : 0.1);
  }
  box(261, 64, 15, 3, "rim");
  box(267, 53, 3, 12, "honey");
  for (let i = 0; i < 13; i++) {
    const r = 6 + Math.floor(i * 0.42);
    rect(268 - r, 43 + i, 2 * r + 1, 1, "dark");
    rect(269 - r, 43 + i, 2 * r - 1, 1, lit ? "ffdc80" : night ? "76536b" : "rim");
    rect(269 - r, 43 + i, 3, 1, lit ? "fff5b9" : night ? "947291" : "peach");
  }
  box(257, 55, 23, 3, lit ? "ffec97" : "honey");
  // A softly lit garland and a few petals
  for (let i = 0; i < 61; i++) {
    const x = 166 + i * 2,
      y = Math.round(Math.sin((i * Math.PI) / 30) * 6 + 7);
    rect(x, y, 2, 1, "wood");
    if (i % 6 === 3) {
      rect(x, y, 1, 4, "wood");
      if (night) oval(x, y + 4, 4, 4, "ffd88a", 0.15);
      oval(x, y + 4, 1, 2, night ? "ffe495" : "honey");
    }
  }
  for (const [x, y] of [
    [61, 108],
    [73, 113],
    [120, 83],
    [205, 124],
    [216, 114],
    [91, 94],
  ]) {
    rect(x, y, 3, 1, "pink");
    rect(x + 1, y - 1, 2, 1, "petal");
  }
  return PNG.sync.write(image);
}
for (const season of Object.keys(seasons))
  for (const night of [false, true]) {
    for (const lit of [false, true]) {
      const name = night ? (lit ? "night" : "night-off") : lit ? "day-on" : "day";
      writeFileSync(
        new URL(
          "../../src/assets/studio/room-" + (season === "spring" ? "" : season + "-") + name + ".png",
          import.meta.url,
        ),
        render(night, lit, season),
      );
    }
  }
