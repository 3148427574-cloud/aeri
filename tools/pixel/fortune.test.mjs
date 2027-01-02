import assert from "node:assert/strict";
import { test } from "node:test";
import { pets } from "../../src/systems/animation/animations.ts";
import { drawDailyFortune, formatFortuneText, isDrawnToday, readDrawnDay } from "../../src/systems/companion/fortune.ts";
import { species } from "../../src/systems/companion/growth.ts";
import { keepsakes, localDay } from "../../src/systems/companion/wishes.ts";

const morning = +new Date(2027, 0, 1);
const midnight = +new Date(2027, 0, 2);

test("a local day's slip is stable through its last millisecond and changes at midnight", () => {
  for (const pet of pets) {
    const first = drawDailyFortune(pet, morning);
    assert.deepEqual(drawDailyFortune(pet, midnight - 1), first);
    assert.equal(first.day, localDay(morning));
    assert.equal(first.dateLabel, "2027.01.01");
    const next = drawDailyFortune(pet, midnight);
    assert.equal(next.day, first.day + 1);
    assert.equal(next.dateLabel, "2027.01.02");
    assert.notEqual(first.petBlessing, next.petBlessing);
  }
});

test("switching companions changes only the voice, with four distinct lines per pet", () => {
  const voices = new Set();
  for (let i = 1; i <= 4; i++) {
    const now = +new Date(2027, 0, i, 12);
    let shared;
    for (const pet of pets) {
      const { petBlessing, ...slip } = drawDailyFortune(pet, now);
      shared ??= slip;
      assert.deepEqual(slip, shared);
      assert.ok(petBlessing.trim());
      voices.add(petBlessing);
    }
  }
  assert.equal(voices.size, 4 * pets.length);
});

test("shared fortunes contain exactly six public lines and no private metadata", () => {
  const slip = {
    ...drawDailyFortune("puppy", morning),
    nickname: "私密昵称",
    apiKey: "sk-private",
    path: "/Users/example/notes",
  };
  const text = formatFortuneText("puppy", slip);
  assert.deepEqual(text.split("\n"), [
    "Aeri 今日小签 · 2027.01.01",
    `【${slip.tier}】${slip.subtitle}`,
    `宜：${slip.goodFor}`,
    `忌：${slip.avoid}`,
    `幸运物：${keepsakes[slip.luckyPet][slip.luckyItemIndex]}（${species[slip.luckyPet]}）`,
    `小边牧寄语：“${slip.petBlessing}”`,
  ]);
  assert.doesNotMatch(text, /私密昵称|sk-private|\/Users\/|[A-Z]:\\/i);
});

test("only the final line of a shared slip follows the active companion", () => {
  const shared = formatFortuneText("puppy", drawDailyFortune("puppy", morning)).split("\n").slice(0, 5);
  for (const pet of pets) {
    const slip = drawDailyFortune(pet, morning);
    assert.deepEqual(formatFortuneText(pet, slip).split("\n"), [
      ...shared, `${species[pet]}寄语：“${slip.petBlessing}”`,
    ]);
  }
});

test("365 local dates give only warm tiers and valid pixel items across the whole collection", () => {
  const tiers = new Set(["大吉", "中吉", "小吉", "暖吉"]);
  const items = new Set();
  for (let i = 1; i <= 365; i++) {
    for (const pet of pets) {
      const slip = drawDailyFortune(pet, +new Date(2027, 0, i, 12));
      assert.ok(tiers.has(slip.tier));
      assert.ok(slip.subtitle && slip.goodFor && slip.avoid);
      assert.ok(pets.includes(slip.luckyPet));
      assert.ok([0, 1, 2].includes(slip.luckyItemIndex));
      const name = keepsakes[slip.luckyPet][slip.luckyItemIndex];
      assert.ok(name);
      items.add(name);
    }
  }
  assert.equal(items.size, 15);
});

test("draw markers accept only canonical day numbers in the calendar range", () => {
  for (const raw of [null, "", " ", "-1", "+1", "01", "1.2", "3e2", "NaN", "Infinity", "0x10",
    "20819oops", " 20819 ", "{}", "100000001", "9007199254740993"]) {
    assert.equal(readDrawnDay(raw), null);
  }
  for (const day of [0, localDay(morning), 100000000]) assert.equal(readDrawnDay(String(day)), day);
});

test("missing, stale and future markers never count as a draw today, even on clock rollback", () => {
  const day = localDay(morning);
  assert.equal(isDrawnToday(null, morning), false);
  assert.equal(isDrawnToday(day, midnight - 1), true);
  assert.equal(isDrawnToday(day, midnight), false);
  assert.equal(isDrawnToday(day, morning - 1), false);
  assert.equal(isDrawnToday(day, morning), true);
});
