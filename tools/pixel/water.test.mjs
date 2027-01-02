import assert from "node:assert/strict";
import test from "node:test";
import { pets } from "../../src/systems/animation/animations.ts";
import { emptyDiary, recordEntry } from "../../src/systems/companion/presence.ts";
import { exportBackup, parseBackup, restoreBackup } from "../../src/systems/release/backup.ts";
import { evaluateDistance, evaluateVibrationWithCup } from "../../src/systems/water/engine.ts";
import {
  applyWaterPreset, detectWaterPreset, formatWaterProfileText, formatWaterSummary, snapshotWaterPreset,
} from "../../src/systems/water/presets.ts";
import {
  allowHealth, checkIn, formatHydrationWeekReport, hydrationProgress, hydrationSummary, hydrationTip, reminders,
  rollJournal, undoDrink, validJournal, waterDefaults, waterKey, waterPreferences, week,
} from "../../src/systems/water/journal.ts";

const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
const drink = (j, n, time) => Array.from({ length: n }).reduce(s => checkIn(s, "drink", time), j);

const custom = Object.freeze({
  enabled: false, intervalSeconds: 900, stretchEnabled: true, stretchIntervalSeconds: 5400,
  baselineDistance: 21, distanceThreshold: 7,
});
const care = { ...custom, enabled: true, intervalSeconds: 1800, stretchIntervalSeconds: 2700 };
const work = { ...custom, enabled: true, intervalSeconds: 3600, stretchIntervalSeconds: 3600 };
const quiet = { ...custom, stretchEnabled: false };

test("water presets require an exact rhythm except for paused intervals and goal", () => {
  for (const [id, water, goal] of [["care", care, 8], ["work", work, 6]]) {
    assert.equal(detectWaterPreset(water, goal), id);
    for (const patch of [{ enabled: false }, { stretchEnabled: false }, { intervalSeconds: 900 },
      { stretchIntervalSeconds: 5400 }]) {
      assert.equal(detectWaterPreset({ ...water, ...patch }, goal), null);
    }
    assert.equal(detectWaterPreset(water, 10), null);
  }
  assert.equal(detectWaterPreset(quiet, 4), "quiet");
  assert.equal(detectWaterPreset({ ...quiet, intervalSeconds: 7200, stretchIntervalSeconds: 1800 }, 10), "quiet");
});

test("water summaries and two-line profiles describe each preset and only include rhythm preferences", () => {
  assert.equal(formatWaterSummary(care, 8),
    "轻松护眼 · 喝水每 30 分钟 · 舒展每 45 分钟 · 目标 8 杯 · 手动打卡");
  assert.equal(formatWaterProfileText(care, 8),
    "Aeri 健康节律（轻松护眼）\n饮水提醒 每 30 分钟 · 久坐舒展 每 45 分钟 · 每日目标 8 杯 · 记录方式 手动打卡");
  assert.equal(formatWaterSummary(work, 6, true),
    "专注办公 · 喝水每 60 分钟 · 舒展每 60 分钟 · 目标 6 杯 · STC-B 感应开");
  assert.equal(formatWaterProfileText({ ...work, port: "/dev/private", name: "secret" }, 6, true),
    "Aeri 健康节律（专注办公）\n饮水提醒 每 60 分钟 · 久坐舒展 每 60 分钟 · 每日目标 6 杯 · 记录方式 STC-B 感应开");
  assert.equal(formatWaterSummary(quiet, 10, true),
    "静默免扰 · 喝水提醒关 · 舒展提醒关 · 目标 10 杯 · 手动打卡");
  assert.equal(formatWaterProfileText(quiet, 10, true),
    "Aeri 健康节律（静默免扰）\n饮水提醒 关 · 久坐舒展 关 · 每日目标 10 杯 · 记录方式 手动打卡");
});

test("custom water rhythms only use the ready sensor while drink reminders are on", () => {
  assert.equal(formatWaterSummary(custom, 4, true),
    "自定义 · 喝水提醒关 · 舒展每 90 分钟 · 目标 4 杯 · 手动打卡");
  assert.equal(formatWaterProfileText(custom, 4, true),
    "Aeri 健康节律（自定义）\n饮水提醒 关 · 久坐舒展 每 90 分钟 · 每日目标 4 杯 · 记录方式 手动打卡");
  const drinkOnly = { ...quiet, enabled: true };
  for (const ready of [false, true]) {
    const sensor = ready ? "STC-B 感应开" : "手动打卡";
    assert.equal(formatWaterSummary(drinkOnly, 8, ready),
      `自定义 · 喝水每 15 分钟 · 舒展提醒关 · 目标 8 杯 · ${sensor}`);
    assert.equal(formatWaterProfileText(drinkOnly, 8, ready),
      `Aeri 健康节律（自定义）\n饮水提醒 每 15 分钟 · 久坐舒展 关 · 每日目标 8 杯 · 记录方式 ${sensor}`);
  }
});

test("water formatters round minutes, truncate goals and fall back to one for invalid values", () => {
  for (const value of [0, -90, NaN, Infinity, -Infinity, 0.5]) {
    const water = { ...care, intervalSeconds: value, stretchIntervalSeconds: value };
    assert.equal(formatWaterSummary(water, value),
      "自定义 · 喝水每 1 分钟 · 舒展每 1 分钟 · 目标 1 杯 · 手动打卡");
    assert.equal(formatWaterProfileText(water, value),
      "Aeri 健康节律（自定义）\n饮水提醒 每 1 分钟 · 久坐舒展 每 1 分钟 · 每日目标 1 杯 · 记录方式 手动打卡");
  }
  const rounded = { ...care, intervalSeconds: 89, stretchIntervalSeconds: 90 };
  assert.equal(formatWaterSummary(rounded, 6.9),
    "自定义 · 喝水每 1 分钟 · 舒展每 2 分钟 · 目标 6 杯 · 手动打卡");
  assert.equal(formatWaterProfileText(rounded, 6.9),
    "Aeri 健康节律（自定义）\n饮水提醒 每 1 分钟 · 久坐舒展 每 2 分钟 · 每日目标 6 杯 · 记录方式 手动打卡");
});

test("applying water presets preserves calibration, quiet keeps both intervals and goal, repeats do nothing", () => {
  for (const [id, water, dailyGoal] of [["care", care, 8], ["work", work, 6], ["quiet", quiet, 10]]) {
    assert.deepEqual(applyWaterPreset(custom, 10, id), { water, dailyGoal, changed: true });
    assert.deepEqual(applyWaterPreset(water, dailyGoal, id), { water, dailyGoal, changed: false });
  }
  assert.deepEqual(applyWaterPreset(work, 8, "work"), { water: work, dailyGoal: 6, changed: true });
});

test("water undo snapshots include only the five rhythm preferences", () => {
  assert.deepEqual(snapshotWaterPreset(custom, 10), {
    enabled: false, intervalSeconds: 900, stretchEnabled: true, stretchIntervalSeconds: 5400, dailyGoal: 10,
  });
});

test("hydrationProgress shows remaining cups and rounds partial percentages", () => {
  assert.deepEqual(hydrationProgress(0, 8), {
    percent: 0, remaining: 8, reached: false, label: "还差 8 杯达标 · +6 暖星",
  });
  assert.deepEqual(hydrationProgress(3, 8), {
    percent: 38, remaining: 5, reached: false, label: "还差 5 杯达标 · +6 暖星",
  });
});

test("hydrationProgress caps the reward and percentage at the goal", () => {
  const met = { percent: 100, remaining: 0, reached: true, label: "今日已达标 · +6 暖星" };
  assert.deepEqual(hydrationProgress(8, 8), met);
  assert.deepEqual(hydrationProgress(11, 8), met);
});

test("hydrationProgress floors fractions and handles invalid counts and goals", () => {
  assert.deepEqual(hydrationProgress(2.9, 6.9), {
    percent: 33, remaining: 4, reached: false, label: "还差 4 杯达标 · +6 暖星",
  });
  for (const count of [-2, NaN, Infinity]) {
    assert.deepEqual(hydrationProgress(count, 6), hydrationProgress(0, 6));
  }
  for (const goal of [0, -2, NaN, Infinity]) {
    assert.deepEqual(hydrationProgress(0, goal), {
      percent: 0, remaining: 1, reached: false, label: "还差 1 杯达标 · +6 暖星",
    });
    assert.equal(hydrationProgress(1, goal).reached, true);
  }
});

test("seven-day totals include empty days and keep yesterday's streak until midnight", () => {
  let j = rollJournal(undefined, at(25));
  assert.deepEqual(hydrationSummary(j), { weekTotal: 0, weekAverage: 0, reachedDays: 0, streak: 0 });
  for (const d of [25, 26, 30, 31]) j = drink(j, 8, at(d));
  j = rollJournal(j, at(32));
  assert.deepEqual(hydrationSummary(j), { weekTotal: 24, weekAverage: 3.4, reachedDays: 3, streak: 2 });
  j = drink(j, 3, at(32));
  assert.deepEqual(hydrationSummary(j), { weekTotal: 27, weekAverage: 3.9, reachedDays: 3, streak: 2 });
  assert.equal(hydrationSummary(rollJournal(j, at(33))).streak, 0);
  j = drink(j, 5, at(32));
  assert.equal(hydrationSummary(j).streak, 3);
  for (let d = 33; d <= 37; d++) j = drink(j, 8, at(d));
  assert.deepEqual(hydrationSummary(j), { weekTotal: 56, weekAverage: 8, reachedDays: 7, streak: 7 });
  assert.equal(hydrationSummary(rollJournal(j, at(38))).streak, 6);
});

test("formatHydrationWeekReport builds a three-line offline summary for empty and active weeks", () => {
  const empty = rollJournal(undefined, at(31));
  assert.deepEqual(formatHydrationWeekReport(empty).split("\n"), [
    "Aeri 近 7 天饮水打卡（2026-12-31）",
    "近 7 天暂无饮水记录，每日目标 8 杯。",
    "今日 0/8 杯 · 伸懒腰 0 次",
  ]);

  let j = drink(rollJournal(undefined, at(30)), 8, at(30));
  j = checkIn(drink(j, 8, at(31)), "stretch", at(31));
  assert.deepEqual(formatHydrationWeekReport(j).split("\n"), [
    "Aeri 近 7 天饮水打卡（2026-12-31）",
    "本周 16 杯 · 日均 2.3 杯 · 达标 2 天 · 连击 2 天",
    "今日 8/8 杯（已达标） · 伸懒腰 1 次",
  ]);

  const partial = drink(rollJournal(undefined, at(31)), 3, at(31));
  assert.deepEqual(formatHydrationWeekReport(partial).split("\n"), [
    "Aeri 近 7 天饮水打卡（2026-12-31）",
    "本周 3 杯 · 日均 0.4 杯 · 达标 0 天",
    "今日 3/8 杯 · 伸懒腰 0 次",
  ]);
});

test("undo never borrows from yesterday or drops below zero", () => {
  const empty = rollJournal(undefined, at(31));
  assert.equal(undoDrink(empty, at(31)), empty);
  const one = drink(empty, 1, at(31));
  const zero = undoDrink(one, at(31));
  assert.equal(zero.history[zero.day] ?? 0, 0);
  assert.equal(undoDrink(zero, at(31)), zero);
  assert.deepEqual(undoDrink(one, at(32)), rollJournal(one, at(32)));
});

test("undo uses the original reached goal and never refunds or repays stars", () => {
  const t = at(31);
  const paid = checkIn(drink(rollJournal(undefined, t), 9, t), "stretch", t);
  const eight = undoDrink(checkIn(paid, 10, t), t);
  assert.equal(eight.reached[paid.day], 8);
  assert.ok(validJournal(eight));
  let j = checkIn(eight, 8, t);
  for (let i = 0; i < 3; i++) {
    j = undoDrink(j, t);
    assert.equal(j.history[j.day], 7);
    assert.equal(j.reached[j.day], undefined);
    assert.equal(j.lastDrinkCredit, paid.day);
    assert.equal(j.bonus, 8);
    assert.ok(validJournal(j));
    j = drink(JSON.parse(JSON.stringify(j)), 1, t);
    assert.equal(j.reached[j.day], 8);
    assert.equal(j.bonus, 8);
    assert.ok(validJournal(j));
  }
  assert.equal(paid.history[paid.day], 9);
  assert.equal(paid.reached[paid.day], 8);
});

test("all pets and custom portraits have distinct hydration tips for each stage", () => {
  const stages = [[0, 0], [1, 0], [4, 1], [2, 0], [8, 0], [10, 0]];
  const portraits = [...pets, undefined];
  for (const [cups, stretches] of stages) {
    const lines = portraits.map(pet => hydrationTip(pet, cups, 8, stretches));
    assert.ok(lines.every(line => line.trim()));
    assert.equal(new Set(lines).size, portraits.length);
  }
  for (const pet of portraits) {
    const lines = stages.map(([cups, stretches]) => hydrationTip(pet, cups, 8, stretches));
    assert.equal(new Set(lines).size, stages.length);
    assert.equal(hydrationTip(pet, 9, 8, 1), lines[4]);
    assert.equal(hydrationTip(pet, 2, 4, 1), lines[2]);
  }
});

test("local midnight resets stretch and cups, including on the first click after sleep", () => {
  const late = at(31, 23, 59);
  const j = checkIn(drink(rollJournal(undefined, late), 8, late), "stretch", late);
  assert.equal(j.day, "2026-12-31");
  assert.equal(j.dailyGoal, 8);
  assert.equal(j.bonus, 8);
  const next = rollJournal(j, at(32));
  assert.equal(next.day, "2027-01-01");
  assert.equal(next.history[next.day] ?? 0, 0);
  assert.equal(next.stretchToday, 0);
  assert.equal(checkIn(j, "stretch", at(32)).bonus, 10);
  assert.equal(checkIn(j, "drink", at(32)).history[next.day], 1);
  assert.equal(next.history[j.day], 8);
});

test("the last seven calendar days include gaps and keep lifetime credit", () => {
  let j = rollJournal(undefined, at(24));
  for (const d of [24, 25, 26, 29, 30, 31, 32]) j = drink(j, 8, at(d));
  assert.deepEqual(week(j.day), ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29",
    "2026-12-30", "2026-12-31", "2027-01-01"]);
  assert.deepEqual(Object.keys(j.history), week(j.day).filter(k => !/27|28/.test(k.slice(-2))));
  assert.deepEqual(Object.keys(j.history), Object.keys(j.reached));
  const later = rollJournal(j, at(39));
  assert.deepEqual(later.history, {});
  assert.deepEqual(later.reached, {});
  assert.equal(later.bonus, 42);
});

test("goal and first stretch credit once across reloads, extra cups and goal changes", () => {
  const t = at(12);
  let j = checkIn(rollJournal(undefined, t), 4, t);
  j = drink(j, 3, t);
  assert.equal(j.bonus, 0);
  j = checkIn(j, "drink", t);
  assert.equal(j.bonus, 6);
  j = checkIn(JSON.parse(JSON.stringify(j)), 10, t);
  j = drink(j, 10, t);
  j = checkIn(checkIn(j, "stretch", t), "stretch", t);
  assert.equal(j.history[j.day], 14);
  assert.equal(j.reached[j.day], 4);
  assert.equal(j.stretchToday, 2);
  assert.equal(j.bonus, 8);
  assert.equal(drink(j, 10, at(13)).bonus, 14);
  assert.ok(validJournal(j));
  const rewound = checkIn(rollJournal(j, at(11)), "stretch", at(11));
  assert.equal(checkIn(drink(rewound, 10, t), "stretch", t).bonus, 8);
});

test("legacy settings keep calibration, remove test interval and default to opt-in stretch", () => {
  const old = { enabled: false, intervalSeconds: 20, baselineDistance: 17, distanceThreshold: 3 };
  assert.deepEqual(waterPreferences(old), { ...old, intervalSeconds: 1800, stretchEnabled: false, stretchIntervalSeconds: 2700 });
  assert.equal(waterPreferences({ ...old, intervalSeconds: 7200 }).intervalSeconds, 7200);
});

function disk() {
  const data = new Map();
  return {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: k => data.delete(k),
    save: (k, v) => data.set(k, JSON.stringify(v)),
  };
}

test("backup restores journal, settings and diary, masks secrets and clears absent old data", () => {
  const t = at(10);
  const source = disk(), dest = disk();
  const j = checkIn(drink(rollJournal(undefined, t), 8, t), "stretch", t);
  const diary = recordEntry(recordEntry(emptyDiary(), { at: t, kind: "water", cups: 8 }), { at: t + 1, kind: "stretch" });
  source.save("aeri_chat_store", { version: 0, state: { messages: [{ role: "user", content: "hello test-secret" }] } });
  source.save("aeri_preferences", { version: 0, state: { water: { ...waterDefaults, stretchEnabled: true } } });
  source.save("aeri_presence_v1_puppy", diary);
  source.save(waterKey, j);
  const json = exportBackup(source, "test-secret");
  assert.doesNotMatch(json, /test-secret/);
  const b = parseBackup(json);
  restoreBackup(dest, b);
  assert.deepEqual(JSON.parse(dest.getItem(waterKey)), j);
  assert.deepEqual(JSON.parse(dest.getItem("aeri_presence_v1_puppy")), diary);
  assert.equal(JSON.parse(dest.getItem("aeri_preferences")).state.water.stretchEnabled, true);
  assert.equal(checkIn(JSON.parse(dest.getItem(waterKey)), "drink", t).bonus, 8);
  delete b.data[waterKey];
  delete b.data.aeri_preferences.state.water.stretchEnabled;
  delete b.data.aeri_preferences.state.water.stretchIntervalSeconds;
  restoreBackup(dest, b);
  assert.equal(dest.getItem(waterKey), null);
});

test("malformed dates, extra fields, invalid counts and reminder settings fail before restore", () => {
  const db = disk();
  const j = rollJournal(undefined, at(10));
  db.save(waterKey, j);
  const b = parseBackup(exportBackup(db));
  for (const fields of [
    { apiKey: "hidden" }, { dailyGoal: 2 }, { day: "2026-02-30" }, { bonus: -1 }, { stretchToday: 1.1 },
    { history: { "2026-12-03": 1 } }, { history: { [j.day]: -3 } }, { history: { token: 1 } },
    { reached: { [j.day]: 6 } }, { reached: [] }, { history: null },
  ]) {
    b.data[waterKey] = { ...j, ...fields };
    assert.throws(() => restoreBackup(db, b));
    assert.equal(db.getItem("aeri_restore"), null);
  }
  db.save("aeri_preferences", { version: 0, state: { water: { ...waterDefaults, stretchIntervalSeconds: 20 } } });
  assert.throws(() => exportBackup(db));
  db.removeItem("aeri_preferences");
  db.save("aeri_presence_v1_cat", recordEntry(emptyDiary(), { at: at(10), kind: "water", cups: 8, secret: "unsafe" }));
  assert.throws(() => exportBackup(db));
});

test("all five pets have distinct short reminders for both actions", () => {
  for (const kind of ["drink", "stretch"]) {
    const lines = pets.map(p => reminders[kind][p]);
    assert.equal(new Set(lines).size, 5);
    for (const text of lines) assert.ok(text && [...text].length <= 18);
  }
});

test("focus, sleep, drag, input, streaming and occupied desktop keep health paper quiet", () => {
  assert.equal(allowHealth("IDLE", false, false, false), true);
  for (const state of ["SLEEPING", "DRAGGED", "TALKING", "THINKING"])
    assert.equal(allowHealth(state, false, false, false), false);
  assert.equal(allowHealth("IDLE", true, false, false), false);
  assert.equal(allowHealth("IDLE", false, true, false), false);
  assert.equal(allowHealth("IDLE", false, false, true), false);
});

test("STC-B calibrated median ignores a spike and counts return or vibration once", () => {
  let state = { ...waterDefaults, baselineDistance: 18, historySamples: [], wasDrinking: false, cupPresent: true };
  let drinks = 0;
  function sample(cm) {
    const { nextState, drankWater } = evaluateDistance(state, cm);
    state = nextState;
    drinks += Number(drankWater);
  }
  [18, 18, 44, 19, 18].forEach(sample);
  assert.equal(drinks, 0);
  [42, 43, 45, 18, 18, 18].forEach(sample);
  assert.equal(drinks, 1);
  [44, 45].forEach(sample);
  const result = evaluateVibrationWithCup(state);
  assert.equal(result.drankWater, true);
  assert.equal(evaluateVibrationWithCup(result.nextState).drankWater, false);
});
