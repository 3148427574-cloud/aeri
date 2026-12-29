import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { pets, sequence } from "../../src/systems/animation/animations.ts";
import { newGrowth } from "../../src/systems/companion/growth.ts";
import { dailyWish } from "../../src/systems/companion/wishes.ts";
import { center, routine, travelTime, visit } from "../../src/systems/companion/room.ts";

test("all 15 room trips stay on the rug and have a finite reaction", () => {
  for (const pet of pets) {
    assert.equal(travelTime(pet, 50, 50), 0);
    for (const index of [0, 1, 2]) {
      const stop = visit(pet, index);
      assert.ok(stop.left >= 39 && stop.left <= 61);
      assert.equal(stop.face, Math.sign(stop.left - center.left));
      const ms = travelTime(pet, center.left, stop.left);
      assert.ok(ms > 0 && ms <= 1300);
      assert.equal(ms, travelTime(pet, stop.left, center.left));
      assert.ok(Number.isFinite(sequence(pet, stop.action).limit));
    }
  }
});

test("room routines follow daylight, energy and trained preferences without writing growth", () => {
  for (const pet of pets) {
    const growth = newGrowth(pet);
    const snapshot = structuredClone(growth);
    const pick = (night, energy) => routine(pet, growth, night, energy, 0.4, 0.75);
    assert.ok(!pick(false, 0.6).nap);
    assert.ok(pick(true, 0.6).nap);
    assert.equal(pick(true, 0.6).stop.face, 1);
    assert.equal(pick(false, 0.2).stop.action, "stretch");
    assert.deepEqual(growth, snapshot);
    const wish = { ...dailyWish(pet, growth, 20000), counts: [0, 0, 1] };
    const active = { ...growth, wish, scores: [5, 90, 5] };
    const gentle = { ...growth, wish, scores: [90, 5, 5] };
    assert.deepEqual(routine(pet, active, false, 0.6, 0.35, 0).stop, visit(pet, 2));
    assert.equal(routine(pet, gentle, false, 0.6, 0.35, 0.5).stop.action, "curious_look");
    assert.equal(routine(pet, gentle, false, 0.6, 0.7, 0).stop.action, "wag_tail");
    assert.equal(routine(pet, active, false, 0.6, 0.7, 0).stop.action, "bounce");
  }
});

test("the lamp lights the shade, cabinet and floor without shifting the rest of the scene", () => {
  const read = (name) => PNG.sync.read(readFileSync("src/assets/studio/room-" + name + ".png"));
  for (const [off, on] of [
    [read("day"), read("day-on")],
    [read("night-off"), read("night")],
  ]) {
    for (const image of [off, on]) assert.deepEqual([image.width, image.height], [320, 132]);
    for (const [x, y] of [
      [268, 50],
      [268, 69],
      [268, 99],
    ]) {
      const green = (y * 320 + x) * 4 + 1;
      assert.ok(on.data[green] > off.data[green]);
    }
    for (let y = 0; y < 132; y++) {
      const start = y * 320 * 4;
      assert.ok(on.data.subarray(start, start + 220 * 4).equals(off.data.subarray(start, start + 220 * 4)));
    }
  }
});
