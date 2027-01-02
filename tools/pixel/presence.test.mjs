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
  focusFinishText,
  focusTags,
  isFocusTag,
  todayFocusSummary,
  focusWeekPetTotals,
  focusWeekSummary,
  focusWeekSummaryForScope,
  formatFocusWeekReport,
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

test("only preset focus tags personalize the finish note and never enter the diary", () => {
  assert.deepEqual(focusTags, ["study", "write", "code", "read"]);
  for (const v of [undefined, null, "", "学习", "Study", "constructor", "__proto__", ["study"], 1])
    assert.equal(isFocusTag(v), false);
  assert.equal(focusFinishText(25), "陪你专注了25分钟，松松肩吧。");
  for (const [i, tag] of focusTags.entries()) {
    assert.ok(isFocusTag(tag));
    assert.equal(focusFinishText(15, tag), "陪你" + ["学习", "写作", "编码", "阅读"][i] + "了15分钟，松松肩吧。");
    const entry = focusEntry({ pet: "cat", start: noon, minutes: 15, tag }, noon + 15 * minute);
    assert.deepEqual(entry, { kind: "focus", at: noon + 15 * minute, minutes: 15, complete: true });
  }
});

test("today sums every pet's retained focus entries by local finish day, including partial sessions", () => {
  const diaries = Object.fromEntries(pets.map((pet) => [pet, emptyDiary()]));
  const midnight = +new Date(2027, 0, 1);
  assert.deepEqual(todayFocusSummary(diaries, midnight), { minutes: 0, sessions: 0 });
  const entry = (at) => ({ kind: "focus", at, minutes: 15, complete: true });
  for (const pet of pets) diaries[pet] = recordEntry(diaries[pet], entry(midnight));
  diaries.cat.entries.push(
    entry(midnight), entry(midnight - 1), entry(midnight + 1), entry(midnight + 24 * hour),
    { ...entry(midnight), minutes: 3, complete: false }, { kind: "stretch", at: midnight },
    ...[NaN, Infinity, -1, null, "bad", midnight - 0.5, 9e15].map(entry),
  );
  assert.deepEqual(todayFocusSummary(diaries, midnight - 1), { minutes: 15, sessions: 1 });
  assert.deepEqual(todayFocusSummary(diaries, midnight), { minutes: 93, sessions: 7 });
  assert.deepEqual(todayFocusSummary(diaries, midnight + 1), { minutes: 108, sessions: 8 });
});

const blankDiaries = () => Object.fromEntries(pets.map((pet) => [pet, emptyDiary()]));
const focus = (at, minutes = 15) => ({ kind: "focus", at, minutes, complete: true });

test("focus week merges retained sessions across five pets and excludes old, future and corrupt entries", () => {
  const diaries = blankDiaries();
  const first = +new Date(2026, 11, 24);
  diaries.puppy.entries = [focus(first - 1, 45), focus(first), focus(noon + 1, 45)];
  diaries.cat.entries = [focus(noon, 25), { ...focus(first, 5), complete: false }];
  diaries.bunny.entries = [focus(noon, 15)];
  diaries.panda.entries = [focus(+new Date(2026, 11, 26), 25)];
  diaries.chick.entries = [focus(noon, 3), { kind: "stretch", at: noon },
    ...[NaN, Infinity, 0, -1, null, "bad", noon - 0.5].map(at => focus(at)),
    focus(noon, -1), focus(noon, NaN)];
  const week = focusWeekSummary(diaries, noon);
  assert.deepEqual(week.days, [20, 0, 25, 0, 0, 0, 43].map((minutes, i) => ({
    day: localDay(+new Date(2026, 11, 24 + i)), label: "四五六日一二今"[i],
    minutes, sessions: [2, 0, 1, 0, 0, 0, 3][i], today: i === 6,
  })));
  assert.deepEqual([week.totalMinutes, week.totalSessions, week.activeDays, week.peakMinutes], [88, 6, 3, 43]);
  assert.deepEqual(week.topPet, { pet: "cat", minutes: 30, sessions: 2 });
});

test("empty weeks have no leader and equal minutes always prefer the earlier pet over more sessions", () => {
  const diaries = blankDiaries();
  const empty = focusWeekSummary(diaries, noon);
  assert.deepEqual([empty.totalMinutes, empty.totalSessions, empty.activeDays, empty.peakMinutes, empty.streak],
    [0, 0, 0, 0, 0]);
  assert.equal(empty.topPet, undefined);
  for (const pet of [...pets].reverse()) {
    diaries[pet].entries = [focus(noon, 45)];
    assert.deepEqual(focusWeekSummary(diaries, noon).topPet, { pet, minutes: 45, sessions: 1 });
    diaries[pet].entries = [focus(noon, 25), focus(noon, 20)];
  }
});

test("focus week pet totals rank positive minutes in pet order and ignore inactive diaries", () => {
  const diaries = blankDiaries();
  assert.deepEqual(focusWeekPetTotals(diaries, noon), []);
  diaries.puppy.entries = [focus(noon, 25)];
  diaries.cat.entries = [focus(noon, 15), { ...focus(noon - hour, 10), complete: false }];
  diaries.bunny.entries = [focus(noon - 24 * hour, 45)];
  diaries.panda.entries = [focus(noon, 0), { kind: "stretch", at: noon }];
  diaries.chick.entries = [focus(noon - 7 * 24 * hour), focus(noon + 1), focus(noon, NaN)];
  assert.deepEqual(focusWeekPetTotals(diaries, noon), [
    { pet: "bunny", minutes: 45, sessions: 1 },
    { pet: "puppy", minutes: 25, sessions: 1 },
    { pet: "cat", minutes: 25, sessions: 2 },
  ]);
});

test("focus week scope rolls over at local midnight with its own peak, streak and sessions", () => {
  const diaries = blankDiaries();
  const midnight = +new Date(2027, 0, 1);
  const start = +new Date(2026, 11, 26);
  diaries.cat.entries = [
    focus(start - 1, 45), focus(start, 15), focus(midnight - hour, 5),
    focus(midnight - 1, 15), focus(midnight, 10), focus(midnight + 1, 45),
  ];
  diaries.puppy.entries = [focus(midnight - 25 * hour, 45), focus(midnight, 45)];
  const before = focusWeekSummaryForScope(diaries, midnight - 1, "cat");
  assert.deepEqual(before.days.map(d => d.minutes), [45, 15, 0, 0, 0, 0, 20]);
  const week = focusWeekSummaryForScope(diaries, midnight, "cat");
  assert.deepEqual(week.days.map(d => d.minutes), [15, 0, 0, 0, 0, 20, 10]);
  assert.deepEqual(week.days.map(d => d.sessions), [1, 0, 0, 0, 0, 2, 1]);
  assert.deepEqual([week.totalMinutes, week.totalSessions, week.activeDays, week.peakMinutes, week.streak],
    [45, 4, 3, 20, 2]);
  assert.deepEqual(week.topPet, { pet: "cat", minutes: 45, sessions: 4 });
  assert.equal(focusWeekSummaryForScope(diaries, midnight, "chick").topPet, null);
  assert.deepEqual(focusWeekSummaryForScope(diaries, midnight, "all"), focusWeekSummary(diaries, midnight));
});

test("focus week report names the selected pet once and keeps the default all-pet text", () => {
  const diaries = blankDiaries();
  diaries.cat.entries = [focus(noon - 24 * hour, 25), focus(noon - 48 * hour, 45)];
  diaries.puppy.entries = [focus(noon, 15)];
  const cat = focusWeekSummaryForScope(diaries, noon, "cat");
  assert.deepEqual(formatFocusWeekReport(cat, "cat").split("\n"), [
    "Aeri 近 7 天专注周报（橘子猫）",
    "共 70 分钟 · 2 次 · 活跃 2 天 · 连伴 2 天",
    "单日最高 45 分钟",
  ]);
  const all = focusWeekSummary(diaries, noon);
  assert.equal(formatFocusWeekReport(all, "all"), formatFocusWeekReport(all));
});

test("formatFocusWeekReport builds a three-line offline summary for empty and active weeks", () => {
  const empty = formatFocusWeekReport(focusWeekSummary(blankDiaries(), noon));
  assert.equal(empty.split("\n").length, 3);
  assert.match(empty, /^Aeri 近 7 天专注陪伴\n近 7 天暂无专注记录/);

  const diaries = blankDiaries();
  diaries.puppy.entries = [focus(noon - 24 * hour, 25), focus(noon, 45)];
  diaries.cat.entries = [focus(noon - 48 * hour, 15)];
  const active = formatFocusWeekReport(focusWeekSummary(diaries, noon));
  assert.deepEqual(active.split("\n"), [
    "Aeri 近 7 天专注陪伴",
    "共 85 分钟 · 3 次 · 活跃 3 天 · 连伴 3 天",
    "最常相伴：小边牧（70 分钟） · 今日 45 分钟",
  ]);

  const past = blankDiaries();
  past.panda.entries = [focus(noon - 24 * hour, 30)];
  const noToday = formatFocusWeekReport(focusWeekSummary(past, noon));
  assert.deepEqual(noToday.split("\n"), [
    "Aeri 近 7 天专注陪伴",
    "共 30 分钟 · 1 次 · 活跃 1 天",
    "最常相伴：小熊猫（30 分钟） · 单日最高 30 分钟",
  ]);
});

test("focus streak keeps yesterday's run until today starts and stops at a gap or the week boundary", () => {
  const diaries = blankDiaries();
  const streak = (...ages) => {
    diaries.cat.entries = ages.map(age => focus(+new Date(2026, 11, 30 - age)));
    return focusWeekSummary(diaries, noon).streak;
  };
  assert.equal(streak(1, 2, 3, 5), 3);
  assert.equal(streak(0, 1, 2, 3, 5), 4);
  assert.equal(streak(0, 2, 3), 1);
  assert.equal(streak(2, 3), 0);
  assert.equal(streak(0, 1, 2, 3, 4, 5, 6, 7), 7);
});

test("midnight advances the local focus window over leap day and the year boundary", () => {
  for (const midnight of [+new Date(2024, 2, 1), +new Date(2027, 0, 1)]) {
    const diaries = blankDiaries();
    const date = new Date(midnight);
    const start = +new Date(date.getFullYear(), date.getMonth(), date.getDate() - 6);
    diaries.panda.entries = [focus(start - 1), focus(start), focus(midnight - 1), focus(midnight, 25)];
    const minutes = now => focusWeekSummary(diaries, now).days.map(day => day.minutes);
    assert.deepEqual(minutes(midnight - 1), [15, 15, 0, 0, 0, 0, 15]);
    assert.deepEqual(minutes(midnight), [15, 0, 0, 0, 0, 15, 25]);
  }
});

test("focus days stay distinct over 23 and 25 hour days", () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "America/New_York";
    for (const [month, day, hours] of [[2, 10, 23], [10, 3, 25]]) {
      const start = +new Date(2024, month, day);
      const next = +new Date(2024, month, day + 1);
      assert.equal(next - start, hours * hour);
      const diaries = blankDiaries();
      diaries.bunny.entries = [focus(start - 1), focus(start), focus(next - 1), focus(next)];
      const week = focusWeekSummary(diaries, next);
      assert.deepEqual(week.days.map(d => d.minutes), [0, 0, 0, 0, 15, 30, 15]);
      assert.equal(week.streak, 3);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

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
