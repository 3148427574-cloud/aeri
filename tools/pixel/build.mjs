import { PNG } from "pngjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { pets, actions, cell, sequence } from "../../src/systems/animation/animations.ts";
import { draw } from "./draw.mjs";

mkdirSync("src/assets/motion", { recursive: true });
for (const pet of pets) {
  if (pet === "puppy") continue;
  const columns = Math.max(...actions.map((action) => sequence(pet, action).frames.length));
  const sheet = new PNG({ width: cell * columns, height: cell * actions.length });
  actions.forEach((action, row) => {
    const count = sequence(pet, action).frames.length;
    for (let i = 0; i < count; i++) {
      const pixels = draw(pet, action, i, count);
      if (action === "idle" && i === 0) {
        const thumb = new PNG({ width: 36, height: 36 });
        for (let y = 0; y < 36; y++)
          for (let x = 0; x < 36; x++)
            thumb.data.writeUInt32BE(pixels[(y + 9) * cell + x + 6], 4 * (y * 36 + x));
        writeFileSync("src/assets/studio/" + pet + ".png", PNG.sync.write(thumb));
      }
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
