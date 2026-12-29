import { test } from "node:test";
import assert from "node:assert/strict";
import { pets } from "../../src/systems/animation/animations.ts";
import { isGrowth, newGrowth, grow } from "../../src/systems/companion/growth.ts";
import { dailyWish, fulfillWish, keepsakes, localDay, wishText } from "../../src/systems/companion/wishes.ts";

const now = new Date(2026, 2, 8, 12).getTime();
const today = localDay(now);
test("the local day changes at midnight, including short and long days", () => {
  for (const midnight of [new Date(2026, 2, 9), new Date(2026, 10, 2), new Date(2027, 0, 1)]) {
    const before = new Date(midnight);
    before.setDate(before.getDate() - 1);
    assert.equal(localDay(+midnight) - localDay(+before), 1);
    assert.equal(localDay(+midnight) - localDay(+midnight - 1), 1);
  }
});

test("every pet requests all four activities and prefers the learned trait", () => {
  for (const pet of pets) {
    for (const [index, kind] of ["pat", "play", "sleep"].entries()) {
      const g = newGrowth(pet);
      g.scores = [0, 0, 0];
      g.scores[index] = 100;
      const wishes = Array.from({ length: 6 }, (_, n) => dailyWish(pet, g, today + n));
      assert.equal(new Set(wishes.map((w) => w.activity)).size, 4);
      assert.equal(wishes.filter((w) => w.activity === kind).length, 3);
      for (const w of wishes) assert.ok(wishText(pet, w).length);
    }
  }
});
test("old saves need no migration, other actions lock today's wish before traits shift", () => {
  const g = grow(newGrowth("puppy"), "play", now - 86400000);
  assert.ok(isGrowth(g));
  const w = dailyWish("puppy", g, today);
  const changed = {
    ...grow(g, "wake", now),
    scores: [0, 0, 100],
    wish: fulfillWish("puppy", g, "wake", now),
  };
  assert.deepEqual(dailyWish("puppy", changed, today), w);
  assert.deepEqual(w.counts, [0, 0, 0]);
  const snapshot = structuredClone(changed);
  const later = dailyWish("puppy", changed, today + 9);
  assert.equal(later.day, today + 9);
  assert.deepEqual(changed, snapshot);
});
test("each pet collects three different items first, with no duplicate on restart or clock rollback", () => {
  assert.equal(new Set(Object.values(keepsakes).flat()).size, 15);
  for (const pet of pets) {
    let g = newGrowth(pet);
    for (let n = 0; n < 6; n++) {
      const at = new Date(2026, 2, 8 + n, 12).getTime();
      const w = dailyWish(pet, g, localDay(at));
      const earned = fulfillWish(pet, g, w.activity, at);
      assert.equal(earned.completedAt, at);
      assert.equal(earned.reward, n % 3);
      assert.equal(earned.counts[n % 3], Math.floor(n / 3) + 1);
      assert.equal(w.counts[n % 3], Math.floor(n / 3));
      g = JSON.parse(JSON.stringify({ ...grow(g, w.activity, at), wish: earned }));
      assert.ok(isGrowth(g));
      for (const again of [at + 1, at - 86400000])
        assert.deepEqual(fulfillWish(pet, g, w.activity, again), earned);
    }
    assert.deepEqual(g.wish.counts, [2, 2, 2]);
  }
});
test("chat accepts a real reply or an offline pat, sleep requires a completed nap", () => {
  const g = newGrowth("cat");
  for (const activity of ["chat", "sleep"]) {
    g.wish = { ...dailyWish("cat", g, today), activity };
    for (const k of ["pat", "chat", "wake", "play", "sleep"]) {
      const wanted = k === activity || (activity === "chat" && k === "pat");
      assert.equal(fulfillWish("cat", g, k, now).completedAt, wanted ? now : undefined);
    }
  }
});
test("invalid wish records are rejected", () => {
  const g = newGrowth("chick");
  const w = dailyWish("chick", g, today);
  for (const patch of [
    { reward: 3 },
    { counts: [0, 1] },
    { counts: [-1, 0, 0] },
    { day: NaN },
    { activity: "wake" },
    { completedAt: now },
  ]) {
    assert.equal(isGrowth({ ...g, wish: { ...w, ...patch } }), false);
  }
});

test("all 15 room trips stay on the rug and have a finite reaction", async () => {
  const { center, travelTime, visit } = await import("../../src/systems/companion/room.ts");
  const { sequence } = await import("../../src/systems/animation/animations.ts");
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
