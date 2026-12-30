// Native pixel furniture. One sprite is shared by the shop, inventory and both rooms.
import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";

const palette = {
  ink: "5b392e",
  bark: "915034",
  wood: "c87740",
  oak: "edac60",
  gold: "ffd46a",
  butter: "ffeda2",
  milk: "fff7dc",
  shade: "dec1a0",
  rust: "a8413d",
  berry: "de5650",
  coral: "ff8971",
  pink: "ffc0a1",
  moss: "315748",
  leaf: "538850",
  lime: "93be5a",
  pear: "d0e783",
  teal: "31606b",
  aqua: "50a2a0",
  mint: "92dacf",
  ice: "ddf6e8",
  blue: "48609a",
  violet: "8870ab",
};
let img;
function start(width = 32, height = 28) {
  img = new PNG({ width, height });
}
function save(name) {
  writeFileSync(
    new URL("../../src/assets/studio/decor-" + name + ".png", import.meta.url),
    PNG.sync.write(img),
  );
}
function r(x, y, w, h, color) {
  const c = parseInt(palette[color], 16);
  if (!palette[color]) throw Error(color);
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      if (i < 0 || j < 0 || i >= img.width || j >= img.height) continue;
      const k = (j * img.width + i) * 4;
      img.data[k] = c >> 16;
      img.data[k + 1] = (c >> 8) & 255;
      img.data[k + 2] = c & 255;
      img.data[k + 3] = 255;
    }
}
function box(x, y, w, h, c, edge = "ink") {
  r(x, y, w, h, edge);
  r(x + 1, y + 1, w - 2, h - 2, c);
}
function oval(x, y, w, h, c) {
  for (let j = -h; j <= h; j++) {
    const a = Math.round(w * Math.sqrt(1 - (j / (h + 0.25)) ** 2));
    r(x - a, y + j, 2 * a + 1, 1, c);
  }
}
function dot(x, y, c) {
  r(x, y, 1, 1, c);
}
function star(x, y, c) {
  r(x - 1, y, 3, 1, c);
  r(x, y - 1, 1, 3, c);
}
function plank(x, y, w, h = 5) {
  box(x, y, w, h, "wood");
  r(x + 1, y + 1, w - 2, 1, "butter");
  r(x + 2, y + 2, w - 5, 1, "oak");
}
function feet(x, y, gap) {
  for (const i of [x, x + gap]) {
    box(i, y, 4, 28 - y, "bark");
    r(i + 1, y + 2, 1, 26 - y, "oak");
  }
}
function sprig(x, y, dir) {
  r(x, y, 1, 4, "moss");
  r(x + dir, y, 1, 2, "leaf");
  oval(x + 3 * dir, y - 1, 2, 2, "moss");
  oval(x + 3 * dir, y - 2, 2, 1, "leaf");
  r(x + 2 * dir, y - 2, 2, 1, "lime");
}
// Framed sunset, hanging from a brass hook.
start(22, 22);
for (let i = 0; i < 6; i++) {
  dot(10 - i, 1 + i, "bark");
  dot(11 + i, 1 + i, "bark");
}
r(10, 0, 2, 2, "gold");
box(0, 6, 22, 16, "oak");
box(2, 8, 18, 12, "milk", "bark");
r(4, 10, 14, 8, "pink");
oval(13, 13, 2, 2, "butter");
for (let i = 0; i < 14; i++)
  r(
    4 + i,
    17 - Math.round(Math.abs(Math.sin(i / 3)) * 3),
    1,
    1 + Math.round(Math.abs(Math.sin(i / 3)) * 3),
    i < 7 ? "teal" : "aqua",
  );
r(3, 7, 15, 1, "butter");
save("frame");
start(22, 22);
for (let i = 0; i < 8; i++) {
  dot(10 - i, 1 + i, "bark");
  dot(11 + i, 1 + i, "bark");
}
box(4, 8, 14, 7, "berry");
r(6, 14, 10, 2, "rust");
r(7, 16, 8, 1, "ink");
box(2, 7, 18, 4, "coral");
r(3, 8, 13, 1, "pink");
for (const x of [5, 11, 16]) for (let j = 0; j < (x === 11 ? 4 : 3); j++) sprig(x, 6 + j * 4, j % 2 ? 1 : -1);
star(10, 6, "milk");
star(14, 10, "gold");
save("vine");
start(26, 17);
for (const [x, y, w, c] of [
  [1, 11, 24, "teal"],
  [0, 6, 21, "rust"],
  [4, 1, 21, "leaf"],
]) {
  box(x, y, w, 6, c);
  r(x + 4, y + 2, w - 5, 2, "milk");
  r(x + 6, y + 3, w - 9, 1, "shade");
  r(x + 2, y + 1, 1, 3, "gold");
}
r(16, 4, 2, 4, "berry");
dot(17, 8, "rust");
save("books");
start(28, 24);
feet(3, 16, 18);
plank(0, 13, 28, 6);
r(4, 19, 20, 2, "bark");
r(9, 14, 10, 2, "coral");
oval(11, 13, 7, 2, "rust");
oval(11, 12, 7, 1, "milk");
box(14, 6, 5, 5, "pink");
box(5, 5, 11, 8, "aqua");
r(7, 7, 2, 4, "mint");
r(6, 5, 9, 1, "milk");
r(7, 5, 7, 1, "bark");
for (const x of [8, 12]) {
  r(x, 2, 1, 2, "milk");
  r(x + 1, 0, 1, 2, "milk");
}
box(20, 10, 5, 4, "oak");
dot(22, 11, "bark");
save("tea");
start(28, 28);
plank(2, 20, 24, 8);
box(5, 23, 18, 4, "bark");
r(11, 24, 6, 1, "gold");
oval(16, 19, 8, 2, "ink");
r(13, 18, 6, 2, "berry");
dot(16, 18, "gold");
box(5, 9, 4, 11, "wood");
box(6, 9, 9, 4, "oak");
for (let i = 0; i < 12; i++) {
  const h = Math.floor(i * 0.62);
  r(10 + i, 10 - h, 1, 3 + h * 2, "ink");
  r(10 + i, 11 - h, 1, 1 + h * 2, i % 3 ? "gold" : "oak");
}
oval(21, 10, 5, 10, "ink");
oval(21, 10, 4, 9, "butter");
oval(21, 10, 3, 8, "wood");
oval(20, 11, 2, 5, "bark");
r(22, 4, 1, 6, "gold");
save("music");
// Cream weave with a scalloped ochre and brick border.
start(134, 42);
for (const [w, h, c] of [
  [66, 20, "bark"],
  [65, 19, "oak"],
  [62, 18, "butter"],
  [60, 17, "rust"],
  [57, 16, "shade"],
  [55, 14, "milk"],
])
  oval(67, 21, w, h, c);
for (let x = 26; x < 115; x += 8) {
  r(x, 10, 3, 1, "gold");
  r(x, 32, 3, 1, "gold");
}
for (const x of [19, 32, 46, 60, 74, 88, 102, 115]) {
  star(x, 21, "oak");
  dot(x, 21, "rust");
}
for (const x of [8, 126]) {
  r(x, 19, 2, 5, "berry");
  star(x, 21, "milk");
}
save("rug");
// Five species pieces.
start(34, 23);
box(3, 6, 28, 14, "bark");
plank(2, 4, 30);
box(5, 7, 24, 10, "aqua");
r(6, 8, 22, 2, "ice");
box(6, 5, 10, 8, "milk");
r(7, 6, 8, 2, "pink");
oval(17, 15, 16, 7, "ink");
oval(17, 15, 15, 6, "wood");
oval(17, 14, 15, 5, "oak");
oval(17, 13, 14, 4, "teal");
oval(17, 13, 12, 3, "mint");
r(4, 16, 26, 2, "butter");
r(14, 18, 7, 2, "milk");
for (const x of [13, 20]) r(x, 17, 2, 4, "milk");
save("puppy");
start(32, 32);
plank(2, 27, 28);
box(20, 5, 6, 23, "oak");
for (let i = 8; i < 26; i += 3) r(21, i, 4, 1, "bark");
box(3, 16, 16, 12, "coral");
box(2, 14, 18, 4, "pink");
oval(11, 24, 5, 5, "rust");
oval(11, 24, 4, 4, "ink");
plank(2, 27, 28);
plank(12, 2, 19);
r(13, 1, 17, 2, "berry");
r(14, 1, 13, 1, "pink");
r(15, 7, 1, 4, "bark");
oval(15, 11, 2, 2, "gold");
dot(14, 10, "milk");
save("cat");
start(32, 25);
oval(14, 14, 12, 10, "ink");
oval(14, 14, 11, 9, "oak");
oval(14, 15, 8, 7, "bark");
oval(14, 16, 7, 6, "ink");
for (const x of [7, 16]) {
  box(x, 0, 5, 8, "butter");
  r(x + 2, 1, 1, 5, "coral");
}
oval(12, 21, 11, 3, "rust");
oval(12, 20, 10, 2, "pink");
box(20, 15, 12, 10, "oak");
for (const x of [22, 26, 29]) {
  sprig(x, 12, x === 22 ? -1 : 1);
  r(x - 1, 13, 3, 6, "wood");
  r(x - 1, 13, 2, 4, "coral");
}
plank(19, 18, 13, 4);
save("bunny");
start(34, 24);
feet(3, 17, 24);
for (const x of [2, 28]) {
  box(x, 4, 4, 16, "leaf");
  r(x + 1, 5, 1, 13, "pear");
  r(x, 10, 4, 1, "moss");
  sprig(x + 1, 4, x === 2 ? 1 : -1);
}
for (const y of [6, 11, 16]) {
  box(3, y, 28, 5, "lime", "moss");
  r(4, y + 1, 26, 1, "pear");
  for (let x = 8; x < 30; x += 6) r(x, y + 1, 1, 3, "leaf");
}
box(0, 18, 34, 5, "leaf");
r(2, 19, 30, 1, "pear");
box(7, 13, 21, 6, "mint");
box(6, 10, 9, 6, "milk");
r(7, 11, 7, 2, "butter");
save("panda");
start(32, 21);
oval(15, 14, 15, 6, "bark");
oval(15, 13, 15, 6, "oak");
oval(15, 12, 13, 5, "wood");
oval(15, 12, 11, 4, "butter");
for (const x of [8, 19]) {
  oval(x, 9, 4, 6, "bark");
  oval(x, 9, 3, 5, "milk");
  dot(x + 1, 7, "shade");
}
for (let i = 0; i < 5; i++) {
  r(3 + 5 * i, 14 + (i % 2), 5, 2, "gold");
  r(4 + 5 * i, 16 + (i % 2), 5, 1, "bark");
}
r(24, 4, 1, 10, "moss");
star(24, 4, "milk");
dot(24, 4, "gold");
save("chick");
start(22, 22);
r(10, 0, 2, 22, "gold");
box(6, 2, 10, 16, "bark");
oval(10, 10, 9, 6, "rust");
oval(10, 9, 8, 5, "berry");
oval(10, 9, 4, 5, "coral");
star(10, 9, "butter");
r(7, 17, 7, 1, "gold");
r(9, 18, 3, 4, "berry");
save("lantern");
start(22, 22);
r(10, 0, 1, 14, "bark");
for (let i = 0; i < 4; i++) {
  sprig(9, 7 + i * 4, -1);
  sprig(12, 7 + i * 4, 1);
}
r(9, 5, 4, 14, "lime");
r(5, 9, 12, 2, "berry");
r(9, 10, 4, 2, "gold");
star(11, 18, "butter");
save("herbs");
// Hanging jade rabbit and osmanthus. Leave the moon in the sky.
start(22, 22);
r(10, 0, 1, 7, "bark");
for (const x of [6, 12]) {
  box(x, 2, 4, 10, "milk", "bark");
  r(x + 1, 4, 2, 5, "pink");
}
oval(11, 13, 8, 6, "bark");
oval(11, 13, 7, 5, "milk");
for (const x of [8, 14]) {
  r(x, 12, 1, 2, "ink");
  r(x - 1, 15, 2, 1, "pink");
}
dot(11, 14, "rust");
r(8, 18, 7, 2, "berry");
r(10, 18, 3, 3, "gold");
for (const [x, y] of [
  [3, 9],
  [5, 6],
  [18, 14],
]) {
  star(x, y, "gold");
  dot(x, y, "wood");
}
save("moon");
start(22, 22);
for (let i = 0; i < 16; i++) {
  const x = Math.round(10.5 + 7 * Math.cos((i * Math.PI) / 8)),
    y = Math.round(10 + 7 * Math.sin((i * Math.PI) / 8));
  oval(x, y, 3, 3, "moss");
  oval(x, y - 1, 2, 2, i % 2 ? "leaf" : "lime");
  if (i % 3 === 0) star(x, y, "gold");
}
for (const x of [7, 14]) {
  oval(x, 17, 3, 2, "rust");
  oval(x, 16, 2, 2, "berry");
  r(x, 18, 2, 4, "berry");
}
r(10, 16, 2, 3, "gold");
save("wreath");
// Temporary festive accents, drawn separately from collectible wall pieces.
start(20, 10);
oval(10, 7, 9, 2, "ink");
oval(10, 6, 9, 2, "ice");
for (const x of [6, 13]) {
  box(x - 3, 2, 7, 5, "bark");
  oval(x, 3, 3, 2, "oak");
  star(x, 3, "gold");
  dot(x, 3, "rust");
}
save("cakes");
start(13, 13);
for (let i = 0; i < 7; i++) r(6 - i, i, 2 * i + 1, 13 - i * 2, "rust");
for (let i = 0; i < 6; i++) r(6 - i, i + 1, 2 * i + 1, 11 - i * 2, "berry");
["0101111", "0000000", "1111111", "0101001", "1101111", "0110000", "0101111", "0101111"].forEach((row, y) =>
  [...row].forEach((c, x) => {
    if (c === "1") dot(x + 3, y + 2, "butter");
  }),
);
save("fu");
start(124, 20);
for (let i = 3; i < 61; i += 6) {
  const x = i * 2,
    y = Math.round(Math.sin((i * Math.PI) / 30) * 6 + 11);
  oval(x, y, 1, 2, ["coral", "butter", "mint", "pink"][((i - 3) / 6) % 4]);
  dot(x, y, "milk");
}
save("lights");
