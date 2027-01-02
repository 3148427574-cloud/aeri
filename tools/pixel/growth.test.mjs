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
  species,
  stage,
  cooldown,
} from "../../src/systems/companion/growth.ts";
import {
  exportGrowthJournal,
  filterMoments,
  formatGrowthSummaryText,
  formatMomentLine,
  isCompanionEntry,
  journalFilename,
} from "../../src/systems/companion/journalExport.ts";
import { noteText } from "../../src/systems/companion/notes.ts";
import { dailyWish, keepsakes, localDay } from "../../src/systems/companion/wishes.ts";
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

test("each growth journal uses local dates, the pet's own notes, keepsakes and combined timeline", () => {
  const exportedAt = new Date(2026, 1, 4, 13, 5);
  for (const pet of pets) {
    assert.equal(journalFilename(pet, exportedAt), `aeri-journal-${pet}-2026-02-04.md`);
    let growth = newGrowth(pet);
    for (const [i, kind] of ["pat", "play", "sleep", "wake", "chat", "play"].entries())
      growth = grow(growth, kind, now + i * 120000);
    growth.wish = { ...dailyWish(pet, growth, localDay(now)), counts: [3, 0, 1] };
    const diary = {
      sessions: 9, minutes: 205, signals: ["private-signal"],
      entries: [
        { kind: "invite", item: 2, at: now + 60000 },
        { kind: "focus", minutes: 25, complete: true, at: now + 11 * 60000 },
      ],
    };
    const before = structuredClone({ growth, diary });
    const md = exportGrowthJournal({ pet, petName: "糯米", userName: "小林", growth, diary, exportedAt });
    assert.deepEqual({ growth, diary }, before);
    assert.ok(md.startsWith(`# 糯米（${species[pet]}）· 成长手账\n`));
    assert.match(md, /导出时间：2026-02-04 13:05\s+陪伴对象：小林\s+陪伴阶段：熟稔（6 点 · 相伴 1 天）/);
    const { title, trait } = personality(pet, growth);
    const [a, b, c] = growth.scores.map(Math.round);
    assert.ok(md.includes(`性格画像：${title} · ${trait}（黏人 ${a} / 活泼 ${b} / 慵懒 ${c}）`));
    assert.match(md, /摸摸：1 次.*逗玩：2 次.*哄睡：1 次.*叫醒：1 次.*聊天：1 次.*累计专注：9 次 · 205 分钟/s);
    assert.match(md, /## 像素纪念物（2\/3）/);
    for (const [i, item] of keepsakes[pet].entries())
      assert.ok(md.includes(item + "：" + ["已收藏 ×3", "尚未遇见", "已收藏 ×1"][i]));
    assert.ok(md.includes("## 成长小纸条（3）"));
    for (const [i, note] of growth.notes.entries())
      assert.ok(md.includes(`[2026-02-04 12:${["10", "04", "00"][i]}] ${note.reason} · ${noteText(pet, note)}`));
    assert.doesNotMatch(md, /private-signal/);
    assert.deepEqual(md.split("## 最近的相处记录\n\n")[1].trim().split("\n"), [
      "- [2026-02-04 12:11] 一起专注了 25 分钟。",
      "- [2026-02-04 12:10] 我们一起玩了一会儿。",
      "- [2026-02-04 12:08] 我们聊了会儿天。",
      "- [2026-02-04 12:06] 你叫醒了我，我伸了个懒腰。",
      "- [2026-02-04 12:04] 你守着我睡了个好觉。",
      "- [2026-02-04 12:02] 我们一起玩了一会儿。",
      `- [2026-02-04 12:01] 你回应了我的「${keepsakes[pet][2]}」邀请。`,
      "- [2026-02-04 12:00] 你摸了摸我的头。",
    ]);
  }
});

test("the journal uses shared presence phrases for quiet focus, reunions, water and stretches", () => {
  assert.equal(formatMomentLine({ kind: "focus", minutes: 7, complete: false }, "cat"), "一起安静待了 7 分钟。");
  assert.equal(formatMomentLine({ kind: "return", days: 4 }, "cat"), "隔了 4 天，我们又见面啦。");
  assert.equal(formatMomentLine({ kind: "water", cups: 8 }, "cat"), "今天喝满 8 杯水啦。");
  assert.equal(formatMomentLine({ kind: "stretch" }, "cat"), "今天一起伸了个懒腰，松松肩。");
});

test("empty journals use the seed personality, no letters and a gentle first entry prompt", () => {
  const growth = newGrowth("cat");
  for (const petName of [undefined, " 橘子猫 ", " \n#"]) {
    const md = exportGrowthJournal({ pet: "cat", growth, petName });
    assert.match(md, /^# 橘子猫 · 成长手账\n/);
    assert.match(md, /陪伴对象：主人\s+陪伴阶段：初见（0 点 · 相伴 0 天）/);
    assert.match(md, /性格画像：傲娇 · 慵懒（黏人 26 \/ 活泼 26 \/ 慵懒 48）/);
    assert.match(md, /累计专注：0 次 · 0 分钟\s+## 像素纪念物（0\/3）/);
    assert.equal(md.match(/尚未遇见/g).length, 3);
    assert.doesNotMatch(md, /成长小纸条/);
    assert.match(md, /## 最近的相处记录\s+还没有写下第一段互动记录，摸摸它开始你们的故事吧。\n$/);
  }
  assert.match(exportGrowthJournal({ pet: "cat", growth: train(growth, "pat", 24) }), /陪伴阶段：默契（24 点/);
});

test("journal profile fields cannot expose credentials, home paths or inject Markdown", () => {
  const attack = [
    "localKey42 local\u200bKey42 Bearer token-123 sk-other",
    "Bearer localKey42", "/Users/alice/My Documents/diary", "/home/bob/notes", "C:\\Users\\carol\\private",
    "\u0000\u202e## 新标题\u2028[伪链接](https://leak.invalid) <img> \x60code\x60",
  ].join("\r\n");
  const md = exportGrowthJournal({
    pet: "panda", growth: newGrowth("panda"), apiKey: " localKey42 ",
    petName: "团团 " + attack, userName: "小林 " + attack,
  });
  assert.match(md, /^# 团团 .*【已隐藏】.*（小熊猫）· 成长手账$/m);
  assert.match(md, /^陪伴对象：小林 .*【已隐藏】/m);
  assert.doesNotMatch(md, /localKey42|bearer|token-123|sk-|users|home|alice|bob|carol|documents|private|leak|https/i);
  assert.doesNotMatch(md, /[\[\]<>\x60\r\u0000\u202e\u2028\\]/);
  assert.equal(md.split("## 相处统计")[0].trim().split("\n").filter(Boolean).length, 5);
  assert.deepEqual(md.match(/^#+/gm), ["#", "##", "##", "##"]);
});

test("empty growth summaries fit four lines and collapse blank or matching pet names", () => {
  for (const petName of ["糯米", " 橘子猫 ", " #\n"]) {
    const text = formatGrowthSummaryText({ pet: "cat", petName, growth: newGrowth("cat") });
    assert.deepEqual(text.split("\n"), [
      petName === "糯米" ? "糯米（橘子猫 · 初识）" : "橘子猫 · 初识",
      "性格：傲娇 · 慵懒｜相伴 0 天 · 成长点 0",
      "纪念物 0/3 · 专注 0 分钟（0 次）",
      "最近回忆：还没有记录，去摸摸它写下第一段回忆吧。",
    ]);
  }
});

test("growth summaries count distinct keepsakes and pick the newest moment across both records", () => {
  const growth = train(newGrowth("puppy"), "pat", 6);
  growth.wish = { ...dailyWish("puppy", growth, localDay(now)), counts: [3, 0, 1] };
  const diary = {
    sessions: 2, minutes: 45, signals: ["private-signal"],
    entries: [
      { kind: "focus", minutes: 20, complete: true, at: now },
      { kind: "focus", minutes: 25, complete: true, at: now + 7 * cooldown },
    ],
  };
  const input = { pet: "puppy", petName: "豆豆", growth, diary };
  const before = structuredClone(input);
  assert.deepEqual(formatGrowthSummaryText(input).split("\n"), [
    "豆豆（小边牧 · 熟稔）",
    "性格：贴心跟班 · 黏人｜相伴 1 天 · 成长点 6",
    "纪念物 2/3 · 专注 45 分钟（2 次）",
    "最近回忆：一起专注了 25 分钟。",
  ]);
  assert.deepEqual(input, before);
  const later = grow(growth, "play", now + 8 * cooldown);
  assert.equal(formatGrowthSummaryText({ ...input, growth: later }).split("\n")[3], "最近回忆：我们一起玩了一会儿。");
});

test("growth summaries redact keys, paths and control characters before sharing", () => {
  const petName = [
    "团团 localKey42 local\u200bKey42 Bearer abc123 sk-other",
    "/Users/alice/My Documents/diary", "/home/bob/notes", "C:\\Users\\carol\\private",
    "/var/tmp/draft", "D:\\Work\\project", "~/Desktop/photo", "../secret.txt",
    "file:///Users/alice/My Archive/notes", "//server/share/Top Secret.txt", "folder/file.txt",
    "\u0000\u202e\u0085# 新标题\u2028[链接](https://leak.invalid)",
  ].join("\r\n");
  const text = formatGrowthSummaryText({ pet: "panda", petName, growth: newGrowth("panda"), apiKey: " localKey42 " });
  assert.equal(text.split("\n").length, 4);
  assert.match(text, /^团团 【已隐藏】.*（小熊猫 · 初识）\n/);
  assert.doesNotMatch(text, /localKey42|bearer|abc123|sk-|alice|bob|carol|documents|draft|project|photo|secret|leak|archive|folder/i);
  assert.doesNotMatch(text.replaceAll("\n", ""), /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\\]/u);
  assert.doesNotMatch(text.split("\n")[0], /\//);
  const flattened = formatGrowthSummaryText({
    pet: "cat", petName: "豆豆 private#key", growth: newGrowth("cat"), apiKey: "private key",
  });
  assert.doesNotMatch(flattened, /private key/);
});

test("filterMoments cleanly separates daily interactions from focus and health entries", () => {
  const mixed = [
    { kind: "pat", at: 500 },
    { kind: "focus", at: 400, minutes: 25, complete: true },
    { kind: "water", at: 300, cups: 8 },
    { kind: "play", at: 200 },
    { kind: "stretch", at: 100 },
  ];
  assert.equal(isCompanionEntry(mixed[0]), false);
  assert.equal(isCompanionEntry(mixed[1]), true);
  assert.deepEqual(filterMoments(mixed, "all"), mixed);
  assert.deepEqual(filterMoments(mixed, "interaction").map((m) => m.kind), ["pat", "play"]);
  assert.deepEqual(filterMoments(mixed, "companion").map((m) => m.kind), ["focus", "water", "stretch"]);
});
