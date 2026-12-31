import assert from "node:assert/strict";
import test from "node:test";
import { pets } from "../../src/systems/animation/animations.ts";
import { emptyDiary, recordEntry } from "../../src/systems/companion/presence.ts";
import { exportBackup, parseBackup, restoreBackup } from "../../src/systems/release/backup.ts";
import { evaluateDistance, evaluateVibrationWithCup } from "../../src/systems/water/engine.ts";
import {
  allowHealth, checkIn, reminders, rollJournal, validJournal, waterDefaults, waterKey, waterPreferences, week,
} from "../../src/systems/water/journal.ts";

const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
const drink = (j, n, time) => Array.from({ length: n }).reduce(s => checkIn(s, "drink", time), j);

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
