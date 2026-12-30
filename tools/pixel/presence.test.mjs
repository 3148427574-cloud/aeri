import test from "node:test";
import assert from "node:assert/strict";
import { pets } from "../../src/systems/animation/animations.ts";
import { newGrowth } from "../../src/systems/companion/growth.ts";
import { localDay, dailyWish } from "../../src/systems/companion/wishes.ts";
import {
  minute,
  emptyDiary,
  countdown,
  focusEntry,
  recordEntry,
  period,
  familiarTime,
  reunion,
  suggest,
  invitation,
} from "../../src/systems/companion/presence.ts";
const noon = +new Date(2026, 11, 30, 12);
const hour = 60 * minute;
const mood = { energy: 0.6, joy: 0.5 };

test("local time distinguishes bedtime and learns only from separate interaction days", () => {
  assert.deepEqual(
    [5, 6, 10, 11, 17, 18, 21, 22].map((h) => period(+new Date(2026, 11, 30, h))),
    ["深夜", "早晨", "早晨", "白天", "白天", "傍晚", "傍晚", "深夜"],
  );
  const g = newGrowth("cat");
  g.recent = [1, 1, 1, 2, 34].map((days) => ({ kind: "pat", at: noon - days * 24 * hour }));
  assert.equal(familiarTime(g, noon), false);
  g.recent.push({ kind: "play", at: noon - 72 * hour });
  assert.equal(familiarTime(g, noon), true);
  assert.equal(familiarTime(g, noon + 7 * hour), false);
});
test("first upgrade, one minute past midnight and time reversal never imply a reunion", () => {
  const at = +new Date(2026, 11, 30, 0, 0, 30);
  for (const pet of pets) {
    for (const last of [undefined, at - minute, at + minute, at - 19 * hour])
      assert.equal(reunion(pet, last, at), undefined);
    const tags = [20, 71, 72, 167, 168].map((h) => reunion(pet, noon - h * hour, noon).action);
    assert.deepEqual(tags, ["curious_look", "curious_look", "happy", "happy", "excited"]);
  }
});
test("invitations use only unlocked items, observe quotas, and avoid tired or sleeping hours", () => {
  for (const pet of pets) {
    const g = newGrowth(pet);
    const d = { ...emptyDiary(), day: localDay(noon) };
    const choose = (t = noon, last = 0, m = mood) => suggest(pet, g, d, m, t, last);
    assert.notEqual(choose().tag, "gift");
    for (let i = 0; i < 3; i++) {
      g.wish = dailyWish(pet, g, d.day);
      g.wish.counts = [0, 0, 0];
      g.wish.counts[i] = 1;
      assert.deepEqual(choose(), invitation(pet, i));
      assert.ok(choose().text.length <= 18);
      assert.equal(choose(noon, noon - 18 * minute + 1), undefined);
      assert.equal(choose(noon, noon - 18 * minute).item, i);
      assert.notEqual(choose(noon + 10 * hour).tag, "gift");
      assert.equal(choose(noon, 0, { ...mood, energy: 0.3 }).tag, "tired");
      assert.equal(choose(noon, 0, { ...mood, joy: 0.75 }).tag, "joy");
    }
    d.signals = ["gift", "gift", "joy"];
    assert.notEqual(choose()?.tag, "gift");
    d.signals.push("memory", "tired");
    assert.equal(choose(), undefined);
  }
});
test("focus cancellation, completed minutes, 12 memories and no invented callbacks", () => {
  const session = { pet: "puppy", start: noon, minutes: 25 };
  assert.equal(countdown(session, noon + minute + 1000), "23:59");
  assert.equal(focusEntry(session, noon + 3 * minute - 1), undefined);
  const brief = focusEntry(session, noon + 3 * minute);
  assert.deepEqual([brief.minutes, brief.complete], [3, false]);
  const done = focusEntry(session, noon + 26 * minute);
  assert.deepEqual([done.minutes, done.complete, done.at], [25, true, noon + 25 * minute]);
  const g = newGrowth("puppy");
  g.points = 6;
  let d = emptyDiary();
  assert.notEqual(suggest("puppy", g, d, mood, noon, 0).tag, "memory");
  for (let i = 0; i < 13; i++) d = recordEntry(d, done);
  assert.deepEqual([d.minutes, d.sessions, d.entries.length], [325, 13, 12]);
  assert.match(suggest("puppy", g, d, mood, noon + hour, 0).text, /25分钟/);
});

test("bedtime is learned across midnight from real naps, without inferring sleep from taps", () => {
  const g = newGrowth("cat");
  const afterMidnight = +new Date(2026, 11, 30, 0, 10);
  g.recent = [1, 2, 3].map((n) => ({ at: afterMidnight - n * 24 * hour - 20 * minute, kind: "sleep" }));
  assert.equal(familiarTime(g, afterMidnight, true), true);
  assert.match(suggest("cat", g, emptyDiary(), mood, afterMidnight, 0).text, /哄我睡觉/);
  g.recent[0].kind = "pat";
  assert.equal(familiarTime(g, afterMidnight, true), false);
  assert.equal(familiarTime(g, afterMidnight + 2 * hour), false);
});
