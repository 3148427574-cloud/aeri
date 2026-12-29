import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { pets, sequence } from "../../src/systems/animation/animations.ts";
import { newGrowth } from "../../src/systems/companion/growth.ts";
import { dailyWish } from "../../src/systems/companion/wishes.ts";
import {
  center,
  routine,
  travelTime,
  visit,
  moveItem,
  readLayout,
  originalLayout,
} from "../../src/systems/companion/room.ts";

test("all 15 room trips stay on the rug and have a finite reaction", () => {
  for (const pet of pets) {
    assert.equal(travelTime(pet, 50, 50), 0);
    for (const index of [0, 1, 2]) {
      const stop = visit(pet, index);
      assert.ok(stop.left >= 39 && stop.left <= 61);
      assert.equal(stop.face, stop.action === "curious_look" ? 1 : Math.sign(stop.left - center.left));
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

test("old preferences and invalid displays fall back to safe, separate slots", () => {
  for (const bad of [undefined, null, {}, [0, 1], [1, 1, 2], [0, 1, 3], [-2, 1, 0], ["0", 1, 2]])
    assert.equal(readLayout(bad), originalLayout);
  assert.deepEqual(moveItem(originalLayout, [2, 1, 1], 0, 2), [2, 1, 0]);
  assert.equal(moveItem(originalLayout, [1, 0, 0], 1, 2), originalLayout);
  assert.deepEqual(moveItem([0, 1, -1], [2, 1, 1], 2, 0), [2, 1, 0]);
});

test("moving and storing keepsakes always preserve a unique display, even with future unlocks", () => {
  const positions = [-1, 0, 1, 2];
  for (const a of positions)
    for (const b of positions)
      for (const c of positions) {
        const current = Object.freeze([a, b, c]);
        if (readLayout(current) !== current) continue;
        for (const item of [0, 1, 2])
          for (const slot of positions) {
            const next = moveItem(current, [1, 1, 2], item, slot);
            assert.equal(readLayout(next), next);
            assert.equal(next[item], slot);
            for (const i of [0, 1, 2]) if (i !== item) assert.equal(next[i] === -1, current[i] === -1);
          }
      }
});

test("automatic visits approach the displayed keepsake and keep its own reaction", () => {
  for (const pet of pets) {
    const g = newGrowth(pet);
    g.wish = { ...dailyWish(pet, g, 20000), counts: [1, 1, 0] };
    const pick = (layout) => routine(pet, g, false, 1, 0.2, 0, layout).stop;
    const stop = pick([-1, 2, 0]);
    assert.equal(stop.left, visit(pet, 2).left);
    assert.equal(stop.action, visit(pet, 1).action);
    assert.notEqual(pick([-1, -1, 0]).left, visit(pet, 0).left);
  }
});
