import { PNG } from "pngjs";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pets, actions, cell, sequence } from "../../src/systems/animation/animations.ts";
import { draw } from "./draw.mjs";

// Resample the original dog cels on the same pixel grid, anchored to their paw line.
function dogFrame(action, i) {
  const { width, height, data } = PNG.sync.read(
    readFileSync("src/assets/sprites/" + action + "/" + action + "_" + i + ".png"),
  );
  const walk = action === "walk";
  const base = walk ? 468 : [509, 549, 549, 509, 504, 504, 485, 508][i];
  const lift = walk ? 0 : [0, 0, 4, 9, 11, 8, 3, 0][i];
  const pixels = new Uint32Array(cell * cell);
  for (let y = 0; y <= 44; y++)
    for (let x = 0; x < cell; x++) {
      const u = Math.floor(width / 2 + (x - 23.5) * 15.7);
      const v = Math.floor(base - (44 - y - lift + 0.4) * 15.7);
      if (u < 0 || u >= width || v < 0 || v >= height) continue;
      const color = data.readUInt32BE((v * width + u) * 4);
      if ((color & 255) >= 128) pixels[y * cell + x] = color | 255;
    }
  return pixels;
}

mkdirSync("src/assets/motion", { recursive: true });
for (const pet of pets) {
  const columns = Math.max(...actions.map((action) => sequence(pet, action).frames.length));
  const sheet = new PNG({ width: cell * columns, height: cell * actions.length });
  actions.forEach((action, row) => {
    const count = sequence(pet, action).frames.length;
    for (let i = 0; i < count; i++) {
      const pixels =
        pet === "puppy" && ["walk", "bounce"].includes(action)
          ? dogFrame(action, i)
          : draw(pet, action, i, count);
      pixels.forEach((rgba, k) => {
        const offset = (row * cell + Math.floor(k / cell)) * sheet.width + i * cell + (k % cell);
        sheet.data.writeUInt32BE(rgba, offset * 4);
      });
    }
  });
  writeFileSync(
    "src/assets/motion/" + pet + ".png",
    PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }),
  );
}
