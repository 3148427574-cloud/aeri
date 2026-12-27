import assert from "node:assert/strict";
import { test } from "node:test";
import { pets } from "../../src/systems/animation/animations.ts";
import { createDefaultEmotion } from "../../src/systems/emotion/engine.ts";
import {
  companion,
  grow,
  habitWeight,
  isGrowth,
  newGrowth,
  personality,
  restoredMood,
  stage,
  cooldown,
} from "../../src/systems/companion/growth.ts";
import { start, transition } from "../../src/systems/animation/controller.ts";
import { reaction } from "../../src/systems/companion/interaction.ts";
const now = new Date(2026, 1, 4, 12).getTime();
function train(g, kind, times) {
  const startAt = g.recent[0]?.at ?? now;
  for (let i = 1; i <= times; i++) g = grow(g, kind, startAt + i * cooldown);
  return g;
}
test("five distinct profiles survive serialization and never alias a custom image", () => {
  const profiles = pets.map(newGrowth);
  assert.equal(new Set(profiles.map((g) => g.scores.join())).size, 5);
  assert.equal(companion("custom"), undefined);
  for (const [i, pet] of pets.entries()) {
    assert.equal(companion(pet), pet);
    const g = train(profiles[i], "pat", 30);
    assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
    assert.ok(isGrowth(g));
    assert.equal(g.recent.length, 24);
    assert.equal(g.counts.pat, 30);
    assert.equal(g.first, now + cooldown);
  }
  assert.ok(profiles.every((g) => !g.points));
});
test("cooldown applies per activity while raw counts and distinct active days remain accurate", () => {
  let g = grow(newGrowth("panda"), "pat", now);
  const before = g.scores;
  g = grow(g, "pat", now + cooldown - 1);
  assert.deepEqual(g.scores, before);
  assert.equal(g.points, 1);
  g = grow(g, "chat", now + cooldown - 1);
  g = grow(g, "pat", now + cooldown);
  assert.equal(g.points, 3);
  assert.equal(g.counts.pat, 3);
  assert.equal(g.days, 1);
  assert.equal(grow(g, "play", now + 5 * 86400000).days, 2);
  assert.deepEqual([0, 5, 6, 23, 24, 9999].map(stage), [0, 0, 1, 1, 2, 2]);
});
test("each species can learn and unlearn preferences, affecting both idle and touch", () => {
  for (const pet of pets) {
    const affectionate = train(newGrowth(pet), "pat", 30);
    const active = train(affectionate, "play", 45);
    const relaxed = train(active, "sleep", 45);
    for (const [i, g] of [affectionate, active, relaxed].entries()) {
      assert.equal(personality(pet, g).lead, i);
      assert.ok(Math.abs(g.scores.reduce((a, b) => a + b) - 100) < 1e-8);
      assert.equal(
        reaction("pat", pet, start(), createDefaultEmotion(), 0, g).clip,
        ["wag_tail", "excited", "happy"][i],
      );
    }
    assert.ok(habitWeight(pet, active, "walk") > habitWeight(pet, relaxed, "walk"));
    assert.ok(habitWeight(pet, relaxed, "stretch") > habitWeight(pet, active, "stretch"));
    assert.ok(habitWeight(pet, affectionate, "wag_tail") > habitWeight(pet, active, "wag_tail"));
  }
});
test("temporary mood settles offline, durable growth survives, interrupted naps lose ownership", () => {
  const mood = { ...createDefaultEmotion(), energy: 0.1, joy: 0.9 };
  const g = grow(newGrowth("bunny"), "play", now, mood);
  assert.equal(restoredMood(g, now + 86400000).energy, 0.5);
  assert.equal(restoredMood(g, now - 1000).joy, 0.9);
  assert.equal(g.points, 1);
  assert.equal(transition({ ...start("sleep", "SLEEPING"), tuckedIn: true }, "DRAGGED").tuckedIn, false);
  for (const bad of [
    null,
    {},
    { ...g, version: 2 },
    { ...g, points: -1 },
    { ...g, recent: [{ kind: "bad", at: 0 }] },
    { ...g, mood: { value: {}, at: now } },
    { ...g, scores: [1, 2, NaN] },
  ])
    assert.ok(!isGrowth(bad));
});

test("paper notes are sparse, milestones survive rotation and old journals upgrade", () => {
  const fresh = newGrowth("cat");
  assert.ok(!fresh.notes);
  const first = grow(fresh, "pat", now);
  const after = train(first, "play", 26);
  assert.deepEqual(
    after.notes.map((n) => n.reason),
    ["默契", "熟稔", "小习惯", "初见"],
  );
  assert.equal(grow(first, "pat", now + 500).notes.length, 1);
  let g = after;
  for (let i = 1; i <= 60; i++) g = grow(g, "sleep", now + i * 86400000);
  assert.equal(g.notes[0].reason, "重逢");
  assert.ok(isGrowth(g) && g.notes.length <= 15);
  for (const r of ["默契", "熟稔", "初见"]) assert.equal(g.notes.filter((n) => n.reason === r).length, 1);
  assert.equal(isGrowth({ ...g, notes: [{ ...g.notes[0], reason: "bad" }] }), false);
});
