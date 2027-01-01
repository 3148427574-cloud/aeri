import test from "node:test";
import assert from "node:assert/strict";
import { pets } from "../../src/systems/animation/animations.ts";
import { balance, earned, freshDecor } from "../../src/systems/companion/decor.ts";
import { newGrowth } from "../../src/systems/companion/growth.ts";
import { emptyDiary } from "../../src/systems/companion/presence.ts";
import {
  birthdayGreeting, buildFamilyPassport, cleanPassportOwner, isBirthday, isBirthdayToday,
  passportCardSpec, passportFilename, readCelebratedYear,
} from "../../src/systems/companion/passport.ts";
import { backupVersions, exportBackup, parseBackup, restoreBackup } from "../../src/systems/release/backup.ts";
import { appVersion } from "../../src/systems/release/version.ts";

test("birthdays require an exact MM-DD with valid calendar bounds", () => {
  for (const value of ["01-01", "02-29", "04-30", "12-31"]) assert.equal(isBirthday(value), true);
  for (const value of [undefined, null, 101, {}, ["01-01"], "", "00-01", "01-00", "02-30", "04-31",
    "06-31", "09-31", "11-31", "13-01", "1-01", "01-1", "01/01", "01-01\n", " 01-01", "01-aa"])
    assert.equal(isBirthday(value), false, String(value));
});

test("local birthday rolls leap day back only in common years, including centuries", () => {
  for (const year of [2000, 2024, 2027, 2100]) {
    const leap = year === 2000 || year === 2024;
    assert.equal(isBirthdayToday("02-29", new Date(year, 1, 28, 23, 59)), !leap);
    assert.equal(isBirthdayToday("02-29", new Date(year, 1, 29)), leap);
    assert.equal(isBirthdayToday("02-29", new Date(year, 2, 1)), false);
  }
  const now = new Date(2027, 0, 1, 0, 1);
  assert.equal(isBirthdayToday("01-01", now), true);
  for (const value of [undefined, "01-02", "01-32"]) assert.equal(isBirthdayToday(value, now), false);
});

test("birthday papers have five voices and short printable names, and parse only whole years", () => {
  const lines = pets.map((pet) => birthdayGreeting(pet, "\r\n\u202e" + "🐾".repeat(100)));
  assert.equal(new Set(lines).size, 5);
  for (const line of lines) assert.ok(line.startsWith("🐾".repeat(7) + "…，生日快乐！"));
  assert.match(birthdayGreeting("puppy", "\t\0 "), /^主人，生日快乐/);
  assert.equal(readCelebratedYear("2027"), 2027);
  for (const raw of [null, "", "0", "-2027", " 2027", "2027.5", "2027x", "2e03", "99999"])
    assert.equal(readCelebratedYear(raw), null);
});

test("family portrait filename and owner redaction stay deterministic and secret-free", () => {
  assert.equal(passportFilename(new Date(2026, 0, 5, 8, 30)), "aeri-family-2026-01-05.png");
  assert.equal(passportCardSpec.width, 960);
  assert.equal(passportCardSpec.height, 560);
  assert.equal(cleanPassportOwner("   "), "主人");
  assert.equal(cleanPassportOwner("一二三四五六七八九十十一十二十三"), "一二三四五六七八九十十一十…");
  const safe = cleanPassportOwner("小雨 sk-secret-123 /Users/alice/docs", "myKey999");
  assert.doesNotMatch(safe, /sk-secret|alice|myKey999/);
  assert.equal(cleanPassportOwner("myKey999", "myKey999"), "【已隐藏】");
});

test("passport totals count distinct keepsakes but earn every copy, including focus, water and purchases", () => {
  const growths = Object.fromEntries(pets.map((pet, i) => [pet, { ...newGrowth(pet), points: i * 6, days: i }]));
  growths.cat.wish = { day: 1, activity: "pat", reward: 1, counts: [4, 0, 2] };
  const diaries = Object.fromEntries(pets.map((pet, i) => [pet, { ...emptyDiary(), minutes: i * 15, bonus: i * 10 }]));
  const decor = { ...freshDecor(), owned: ["rug", "frame"], accessories: ["crown"], wearing: { cat: "crown" } };
  const input = { activeAvatar: "cat", growths, diaries, decor, waterBonus: 7 };
  const { members, totals } = buildFamilyPassport(input);
  assert.deepEqual(members.map((m) => m.pet), ["puppy", "cat", "bunny", "panda", "chick"]);
  assert.deepEqual(members.filter((m) => m.active), [{
    pet: "cat", species: "橘子猫", stageLabel: "熟稔", persona: "午睡搭子 · 慵懒",
    days: 1, points: 6, keepsakesCount: 2, focusMinutes: 15, wearing: "crown", active: true,
  }]);
  assert.equal(members[0].stageLabel, "初识");
  assert.equal(members[4].stageLabel, "默契");
  const stars = pets.reduce((n, pet) => n + earned(growths[pet], diaries[pet]), input.waterBonus);
  assert.deepEqual(totals, {
    totalPoints: 60, totalFocusMinutes: 150, totalKeepsakes: 2, totalFurniture: 2,
    availableStars: balance(decor, stars),
  });
  const stale = { ...growths, cat: { data: growths.cat, error: true } };
  assert.equal(buildFamilyPassport({ ...input, growths: stale }).totals.availableStars,
    balance(decor, stars - earned(growths.cat, diaries.cat)));
  for (const pet of pets) growths[pet].wish = { ...growths.cat.wish, counts: [2, 3, 4] };
  const full = buildFamilyPassport({ ...input, activeAvatar: "custom" });
  assert.equal(full.totals.totalKeepsakes, 15);
  assert.ok(full.members.every((m) => !m.active && m.keepsakesCount === 3));
});

const key = "aeri_user_profile";
function disk(birthday) {
  const data = new Map([[key, JSON.stringify({ version: 0, state: { userName: "小满", birthday } })]]);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
    profile: () => JSON.parse(data.get(key)).state,
  };
}

for (const version of backupVersions) {
  const target = version === appVersion ? "current" : version;
  test(version + " round trip projects only supported fields and importing old data clears birthday", () => {
    const source = disk("02-29"), dest = disk("12-31");
    const backup = parseBackup(exportBackup(source, "", target));
    assert.equal(backup.appVersion, version);
    assert.equal(source.profile().birthday, "02-29");
    const expected = ["2.0.0", "2.1.0", "2.2.0"].includes(version) ? { userName: "小满" } : source.profile();
    assert.deepEqual(backup.data[key].state, expected);
    restoreBackup(dest, backup);
    assert.deepEqual(dest.profile(), expected);
    const upgraded = parseBackup(exportBackup(dest));
    assert.equal(upgraded.appVersion, "2.9.0");
    assert.deepEqual(upgraded.data[key].state, expected);
    assert.deepEqual(parseBackup(exportBackup(dest, "", target)).data, backup.data);
    const old = parseBackup(exportBackup(disk(), "", target));
    assert.ok(!("birthday" in old.data[key].state));
    restoreBackup(source, old, undefined, { [key]: { birthday: undefined } });
    assert.deepEqual(source.profile(), { userName: "小满" });
  });

  test(version + " rejects invalid birthdays before writing any local data", () => {
    const dest = disk("01-01"), before = new Map(dest.data);
    const backup = parseBackup(exportBackup(disk(), "", target));
    for (const value of ["02-31", "", 101, false, null, ["01-01"]]) {
      backup.data[key].state.birthday = value;
      assert.throws(() => restoreBackup(dest, backup), /无效/);
      assert.deepEqual(dest.data, before);
    }
  });
}
