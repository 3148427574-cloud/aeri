import assert from "node:assert/strict";
import { test } from "node:test";
import { actions, pets, sequence } from "../../src/systems/animation/animations.ts";
import { newGrowth, species } from "../../src/systems/companion/growth.ts";
import {
  buildPostcard, formatPostcardText, postcardFilename, postcardPalettes, postcardThemes,
  resolvePostcardTheme, sanitizePostcardQuote,
} from "../../src/systems/companion/postcard.ts";

const now = new Date(2026, 11, 31, 0, 1);
const input = (pet) => ({ pet, petName: "Aeri", userName: "小满", growth: newGrowth(pet), now, season: "auto", night: false });

test("auto and omitted paper follow the room while explicit themes stay fixed", () => {
  assert.deepEqual(postcardThemes.map(({ id }) => id), ["auto", "cream", "sakura", "starry"]);
  for (const night of [false, true]) {
    const source = { ...input("cat"), night };
    const expected = night ? "starry" : "cream";
    assert.equal(resolvePostcardTheme("auto", night), expected);
    assert.equal(buildPostcard(source).paperTheme, expected);
    assert.deepEqual(buildPostcard(source), buildPostcard({ ...source, theme: "auto" }));
    for (const theme of ["cream", "sakura", "starry"]) {
      assert.equal(resolvePostcardTheme(theme, night), theme);
      assert.equal(buildPostcard({ ...source, theme }).paperTheme, theme);
    }
  }
});

test("sakura lettering has at least 4.5:1 contrast on the paper and stamp", () => {
  const { ink, soft, sealText, paper, tint } = postcardPalettes.sakura;
  function luminance(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255)
      .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  for (const [text, background] of [[ink, paper], [soft, paper], [sealText, paper], [sealText, tint]]) {
    assert.ok((luminance(background) + 0.05) / (luminance(text) + 0.05) >= 4.5);
  }
});

test("custom quotes remove controls and bidi marks, flatten lines and cap at 36 Unicode code points", () => {
  assert.equal(sanitizePostcardQuote(" \t\u0000\u007f\u009f\u202e\u2069\n "), "");
  assert.equal(sanitizePostcardQuote(" 你\u061c\u200e\u200f好\u202a呀\u202c\u2066！\u2069 "), "你好呀！");
  assert.equal(sanitizePostcardQuote("春\r\n夏\r秋\n冬\u2028风\u2029雪"), "春 夏 秋 冬 风 雪");
  assert.equal(sanitizePostcardQuote("  " + "春".repeat(37)), "春".repeat(36));
  assert.equal(sanitizePostcardQuote("🐾".repeat(35) + "🌸尾"), "🐾".repeat(35) + "🌸");
});

test("a clean custom quote overrides rotation and blank input falls back to the current greeting", () => {
  const source = { ...input("bunny"), quoteOffset: 2 };
  const card = buildPostcard({ ...source, customQuote: "  和你\u202e\n看月亮🌙  " });
  assert.equal(card.quote, "和你 看月亮🌙");
  assert.equal(formatPostcardText(card).split("\n")[2], "“和你 看月亮🌙”");
  assert.deepEqual(buildPostcard({ ...source, customQuote: " \n\u2066\t " }), buildPostcard(source));
});

test("five distinct voices, local postmarks and filenames without private fields", () => {
  const quotes = new Set();
  for (const pet of pets) {
    const source = input(pet);
    source.apiKey = "private-key";
    source.growth.recent = [{ kind: "chat", at: +now, content: "private-message" }];
    source.diary = { sessions: 0, minutes: 0, signals: ["private-signal"] };
    const card = buildPostcard(source);
    assert.deepEqual(card.stamp, { title: "AERI POST", date: "2026.12.31", seasonLabel: "冬" });
    assert.equal(postcardFilename(pet, now), `aeri-postcard-${pet}-20261231.png`);
    assert.doesNotMatch(JSON.stringify(card), /private|apiKey|content|signals|chat/);
    assert.equal(card.recentInteractions, 1);
    assert.ok(card.quote.length > 5);
    quotes.add(card.quote);
    assert.equal(buildPostcard({ ...source, night: true, now: new Date(2026, 11, 31, 23, 59) }).quote, card.quote);
  }
  assert.equal(quotes.size, 5);
  assert.match(postcardFilename("../pet", new Date(2027, 0, 1)), /^aeri-postcard-[a-z]+-20270101\.png$/);
});

test("local calendar boundaries include the entire seventh day across months and exclude tomorrow", () => {
  const source = input("puppy");
  source.now = new Date(2026, 10, 3, 23, 59);
  source.growth.recent = [
    new Date(2026, 9, 27, 23, 59, 59, 999), new Date(2026, 9, 28),
    new Date(2026, 10, 1, 12), source.now, new Date(2026, 10, 4),
  ].map((date) => ({ kind: "pat", at: +date }));
  source.waterDays = { "2026-10-27": 80, "2026-10-28": 5, "2026-11-03": 4, "2026-11-04": 70 };
  const card = buildPostcard(source);
  assert.equal(card.recentInteractions, 3);
  assert.equal(card.weekWaterCups, 9);
  assert.equal(card.stamp.seasonLabel, "秋");
  assert.equal(postcardFilename("puppy", source.now), "aeri-postcard-puppy-20261103.png");
});

test("a new journal safely prints zeroes and falls back to the species name", () => {
  const card = buildPostcard({ ...input("panda"), petName: "  ", userName: "" });
  for (const key of ["days", "points", "recentInteractions", "focusMinutes", "focusSessions", "weekWaterCups", "keepsakeCount"])
    assert.equal(card[key], 0);
  assert.deepEqual(card.unlockedKeepsakes, []);
  assert.equal(card.petName, species.panda);
  assert.equal(card.stageLabel, "初识");
  assert.equal(card.persona, "悠闲 · 慵懒");
});

test("names stay on one line, with bounded length and intact Unicode code points", () => {
  const card = buildPostcard({ ...input("cat"), userName: "\n\u202e" + "🐾".repeat(200), petName: "猫".repeat(300) });
  assert.equal(card.userName, "🐾".repeat(11) + "…");
  assert.equal(card.petName, "猫".repeat(11) + "…");
});

test("counts distinct gifts, reads cumulative focus and uses stage, topic and local day for the greeting", () => {
  const source = input("bunny");
  const first = buildPostcard(source);
  Object.assign(source.growth, { days: 9, points: 24, wish: { counts: [4, 0, 2] } });
  const play = buildPostcard(source);
  assert.notEqual(play.quote, first.quote);
  assert.notEqual(play.quote, buildPostcard({ ...source, now: new Date(2027, 0, 1) }).quote);
  const focus = buildPostcard({ ...source, season: "summer", diary: { sessions: 3, minutes: 64 } });
  const water = buildPostcard({ ...source, season: "spring", waterDays: { "2026-12-31": 7 } });
  assert.equal(new Set([play.quote, focus.quote, water.quote]).size, 3);
  assert.equal(focus.stamp.seasonLabel, "夏");
  assert.equal(water.stamp.seasonLabel, "春");
  assert.deepEqual([focus.days, focus.points, focus.focusSessions, focus.focusMinutes], [9, 24, 3, 64]);
  assert.equal(focus.persona, "贴心跟班 · 黏人");
  assert.equal(focus.stageLabel, "默契");
  assert.equal(focus.keepsakeCount, 2);
  assert.deepEqual(focus.unlockedKeepsakes, [0, 2]);
});

test("the puppy still has all 151 poses covered by the original source fidelity suite", () => {
  assert.equal(actions.reduce((n, action) => n + sequence("puppy", action).frames.length, 0), 151);
});

test("quoteOffset cycles all nine pet greetings cleanly and formatPostcardText omits personal names", () => {
  for (const pet of pets) {
    const base = buildPostcard(input(pet));
    const seen = new Set([base.quote]);
    for (let offset = 1; offset < 9; offset++) {
      seen.add(buildPostcard({ ...input(pet), quoteOffset: offset }).quote);
    }
    assert.equal(seen.size, 9);
    assert.equal(buildPostcard({ ...input(pet), quoteOffset: 9 }).quote, base.quote);
    assert.equal(buildPostcard({ ...input(pet), quoteOffset: -3 }).quote, base.quote);
  }
  const card = buildPostcard({
    ...input("puppy"),
    userName: "绝密主人名",
    petName: "绝密昵称",
    diary: { sessions: 2, minutes: 50 },
  });
  const text = formatPostcardText(card);
  assert.equal(text.split("\n").length, 3);
  assert.ok(text.includes("Aeri 陪伴明信片 · 2026.12.31（冬）"));
  assert.ok(text.includes("小边牧 · 初识（相伴 0 天 · 专注 50 分钟 · 纪念物 0/3）"));
  assert.ok(text.includes(`“${card.quote}”`));
  assert.ok(!text.includes("绝密主人名") && !text.includes("绝密昵称"));
});
