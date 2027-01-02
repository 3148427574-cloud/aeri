import assert from "node:assert/strict";
import { test } from "node:test";
import { pets } from "../../src/systems/animation/animations.ts";
import { advance, start, transition } from "../../src/systems/animation/controller.ts";
import { pickBehavior } from "../../src/systems/behavior/idle.ts";
import { isDrag, gestures, isGesture, reaction } from "../../src/systems/companion/interaction.ts";
import {
  applyEmotionEvent,
  createDefaultEmotion,
  energyPercent,
  formatMoodSnapshot,
  getDominantEmotion,
  moodWhisper,
  needsRest,
} from "../../src/systems/emotion/engine.ts";

const mood = createDefaultEmotion();

test("a small slip stays a tap, a five-pixel move starts dragging in any direction", () => {
  const origin = { screenX: -60, screenY: 90 };
  assert.equal(isDrag(origin, { screenX: -57, screenY: 93 }), false);
  assert.equal(isDrag(origin, { screenX: -63, screenY: 94 }), true);
  assert.equal(isDrag(origin, { screenX: -60, screenY: 85 }), true);
});

test("only known gestures can enter the desktop and none interrupt chat or dragging", () => {
  for (const invalid of [null, {}, "sync", "walk", "__proto__"]) assert.equal(isGesture(invalid), false);
  for (const gesture of gestures) {
    assert.ok(isGesture(gesture));
    for (const state of ["THINKING", "TALKING", "DRAGGED"]) {
      assert.equal(reaction(gesture, "cat", start("idle", state), mood, 0), null);
    }
  }
});

test("every pet responds to touch, yields to chat and wakes from a nap", () => {
  for (const pet of pets) {
    const touch = (gesture, state = start(), energy = mood.energy) =>
      reaction(gesture, pet, state, { ...mood, energy }, 0);
    const pat = touch("pat");
    assert.ok(["wag_tail", "happy", "excited"].includes(pat.clip));
    assert.equal(pat.event.type, "user_interaction");
    assert.equal(touch("play").clip, "bounce");
    assert.deepEqual(touch("play", start(), 0.1), { clip: "stretch" });
    assert.equal(touch("wake"), null);
    const nap = start(touch("sleep").clip, "SLEEPING");
    assert.equal(touch("sleep", nap), null);
    assert.equal(touch("play", nap), null);
    for (const gesture of ["pat", "wake"]) assert.deepEqual(touch(gesture, nap), { clip: "stretch" });
    for (const state of [nap, start(pat.clip)]) {
      assert.equal(transition(state, "THINKING").currentState, "THINKING");
      assert.equal(transition(state, "DRAGGED").currentState, "DRAGGED");
    }
    assert.equal(advance(nap, pet, 9999).animationElapsed, 9999);
    assert.deepEqual(advance(nap, pet, 10000), start());
  }
});

test("play trades energy for joy, rest recovers energy, sensitivity respects bounds", () => {
  const event = reaction("play", "puppy", start(), mood, 0.8).event;
  const played = applyEmotionEvent(mood, event);
  assert.ok(played.energy < mood.energy && played.joy > mood.joy && played.affection > mood.affection);
  assert.ok(applyEmotionEvent(mood, event, 2).energy < played.energy);
  assert.equal(applyEmotionEvent(played, { type: "sleep" }, 2).energy, 1);
  assert.equal(applyEmotionEvent({ ...mood, energy: 0.03 }, event).energy, 0);
});

test("idle choices respect mood, fatigue and the previous action", () => {
  for (const energy of [0.1, 0.9]) {
    let last;
    const seen = new Set();
    for (let i = 0; i < 100; i++) {
      const action = pickBehavior({ ...mood, energy }, i / 100);
      assert.notEqual(action, last);
      assert.ok(!["shiver", "ear_droop"].includes(action));
      if (energy < 0.25) assert.ok(!["bounce", "excited", "walk"].includes(action));
      else assert.notEqual(action, "sleep");
      seen.add(action);
      last = action;
    }
    assert.ok(seen.has(energy < 0.25 ? "sleep" : "walk"));
  }
});

test("the meter, behavior and play eligibility agree just below 25% energy", () => {
  for (const energy of [0, 0.19, 0.245, 0.24999, 0.25, 0.251, 0.5, 1]) {
    const current = { ...mood, energy };
    const tired = energy < 0.25;
    assert.equal(needsRest(energy), tired);
    assert.equal(energyPercent(energy) < 25, tired);
    assert.equal(getDominantEmotion(current) === "sleepy", tired);
    assert.equal(reaction("play", "puppy", start(), current, 0).clip, tired ? "stretch" : "bounce");
  }
});

test("moodWhisper maps sleeping, focus, fatigue, joy, energy, boredom and calm states distinctly", () => {
  const lines = new Set([
    moodWhisper(mood, { sleeping: true }),
    moodWhisper(mood, { focus: true }),
    moodWhisper({ ...mood, energy: 0.1 }),
    moodWhisper({ ...mood, joy: 0.85, affection: 0.8 }),
    moodWhisper({ ...mood, joy: 0.8, affection: 0.5 }),
    moodWhisper({ ...mood, energy: 0.85 }),
    moodWhisper({ ...mood, boredom: 0.85 }),
    moodWhisper({ ...mood, affection: 0.85 }),
    moodWhisper(mood),
  ]);
  assert.equal(lines.size, 9);
  // Sleeping takes precedence over focus and low energy.
  assert.equal(moodWhisper({ ...mood, energy: 0.1 }, { sleeping: true, focus: true }), moodWhisper(mood, { sleeping: true }));
});

test("formatMoodSnapshot builds a two-line offline mood card with clamped meters", () => {
  const card = formatMoodSnapshot(
    "小边牧",
    { ...mood, joy: 0.82, energy: 0.249, affection: 0.75 },
    "累啦，先哄睡",
    "眼皮有点打架啦，先哄它睡一会儿补充活力吧。",
  );
  assert.equal(
    card,
    "小边牧 · 累啦，先哄睡（快乐 82% · 活力 24% · 好感 75%）\n「眼皮有点打架啦，先哄它睡一会儿补充活力吧。」",
  );
  const sanitized = formatMoodSnapshot(" \n ", { ...mood, joy: 1.5, energy: -0.2, affection: 0.5 }, "陪伴\n中", "心情不错");
  assert.equal(sanitized, "Aeri · 陪伴 中（快乐 100% · 活力 0% · 好感 50%）\n「心情不错」");
});
