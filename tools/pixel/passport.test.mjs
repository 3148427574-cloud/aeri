import test from "node:test";
import assert from "node:assert/strict";
import { pets } from "../../src/systems/animation/animations.ts";
import { balance, earned, freshDecor } from "../../src/systems/companion/decor.ts";
import { newGrowth, species } from "../../src/systems/companion/growth.ts";
import { keepsakes } from "../../src/systems/companion/wishes.ts";
import { emptyDiary } from "../../src/systems/companion/presence.ts";
import {
  birthdayGreeting, buildFamilyMilestones, buildFamilyPassport, buildKeepsakeAlbum, filterFamilyMilestones,
  filterKeepsakeAlbum, formatFamilyPassportText, cleanPassportOwner, daysUntilBirthday, isBirthday, isBirthdayToday,
  passportCardSpec, passportFilename, readCelebratedYear, suggestedPetName,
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

test("birthday countdown counts local dates regardless of the time or year boundary", () => {
  const now = new Date(2027, 2, 13, 23, 59);
  for (const value of [undefined, "", "03-32", "13-01", "02-30", "3-13"])
    assert.equal(daysUntilBirthday(value, now), null);
  assert.equal(daysUntilBirthday("03-13", now), 0);
  assert.equal(daysUntilBirthday("03-15", now), 2);
  assert.equal(daysUntilBirthday("03-12", now), 365);
  assert.equal(daysUntilBirthday("01-02", new Date(2026, 11, 31, 23, 59)), 2);
  assert.equal(daysUntilBirthday("11-08", new Date(2027, 10, 6)), 2);
});

test("leap birthdays use the calendar of each occurrence, including next year", () => {
  for (const [year, month, day, expected] of [
    [2026, 2, 28, 0], [2026, 3, 1, 364],
    [2027, 2, 28, 0], [2027, 3, 1, 365],
    [2028, 2, 28, 1], [2028, 2, 29, 0], [2028, 3, 1, 364],
    [2100, 2, 28, 0],
  ]) {
    const now = new Date(year, month - 1, day, 12);
    assert.equal(daysUntilBirthday("02-29", now), expected, now.toDateString());
  }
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
  for (const root of ["/Users", "/home"]) {
    const safe = cleanPassportOwner(`小雨 sk-secret-123 ${root}/alice/docs`, "myKey999");
    assert.doesNotMatch(safe, /sk-secret|alice|myKey999/);
  }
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
  const summaryText = formatFamilyPassportText(full);
  assert.deepEqual(summaryText.split("\n"), [
    "Aeri 五宠陪伴档案",
    `成长点 ${full.totals.totalPoints} · 专注 ${full.totals.totalFocusMinutes} 分钟 · 纪念物 15/15 · 暖星 ${full.totals.availableStars}`,
    `陪伴里程碑：${buildFamilyMilestones(full.totals).unlockedCount}/5 已达成`,
    "五宠：" + full.members.map((m) => `${m.species}(${m.stageLabel}·${m.keepsakesCount}/3)`).join(" / "),
  ]);
  assert.doesNotMatch(summaryText, /\/Users\/|birthday|apiKey/i);
});

test("family milestones unlock independently at their thresholds and keep actual totals", () => {
  const totals = { totalPoints: 9, totalFocusMinutes: 59, totalKeepsakes: 4, totalFurniture: 4, availableStars: 500 };
  const locked = buildFamilyMilestones(totals);
  assert.equal(locked.totalCount, 5);
  assert.equal(locked.unlockedCount, 0);
  assert.ok(locked.items.every((item) => !item.unlocked));

  const partial = buildFamilyMilestones({ ...totals, totalPoints: 10, totalKeepsakes: 6 });
  assert.equal(partial.unlockedCount, 2);
  assert.deepEqual(partial.items, [
    { id: "first-bond", title: "初遇相伴", current: 10, target: 10, unit: "成长点", unlocked: true },
    { id: "focus-hour", title: "静心一小时", current: 59, target: 60, unit: "分钟", unlocked: false },
    { id: "keepsake-shelf", title: "纪念物收藏家", current: 6, target: 5, unit: "件", unlocked: true },
    { id: "cozy-home", title: "温馨小屋主", current: 4, target: 5, unit: "件家具", unlocked: false },
    { id: "warm-family", title: "五宠满堂彩", current: 10, target: 300, unit: "成长点", unlocked: false },
  ]);

  const full = buildFamilyMilestones({
    ...totals, totalPoints: 300, totalFocusMinutes: 60, totalKeepsakes: 5, totalFurniture: 5,
  });
  assert.deepEqual([full.unlockedCount, full.totalCount], [5, 5]);
  assert.ok(full.items.every((item) => item.unlocked));
});

test("empty keepsake album keeps every name and hides placements until unlocked", () => {
  const growths = Object.fromEntries(pets.map((pet) => [pet, newGrowth(pet)]));
  const { groups, ...stats } = buildKeepsakeAlbum({ growths, activeAvatar: "custom" });
  assert.deepEqual(stats, { collected: 0, total: 15, locked: 15, totalEarned: 0, completePets: 0 });
  assert.deepEqual(groups.map((g) => g.pet), pets);
  for (const group of groups) {
    assert.equal(group.species, species[group.pet]);
    assert.equal(group.active, false);
    assert.equal(group.collected, 0);
    assert.deepEqual(group.items, keepsakes[group.pet].map((name, index) => ({
      index, name, count: 0, unlocked: false, slot: index, placementLabel: "完成今日心愿解锁",
    })));
  }
  assert.deepEqual(filterKeepsakeAlbum(groups, "collected"), []);
  assert.deepEqual(filterKeepsakeAlbum(groups, "locked"), groups);
});

test("keepsake album reads live journals, stored gifts, swapped slots and invalid layouts", () => {
  const growths = {
    puppy: { wish: { counts: [4, 1, 2] } },
    cat: { data: { wish: { counts: [0, 3, 2] } }, error: false },
  };
  const layouts = { puppy: [2, -1, 0], cat: [2, 2, -1] };
  const { groups, ...stats } = buildKeepsakeAlbum({ growths, layouts, activeAvatar: "cat" });
  assert.deepEqual(stats, { collected: 5, total: 15, locked: 10, totalEarned: 12, completePets: 1 });
  assert.deepEqual(groups.filter((g) => g.active).map((g) => g.pet), ["cat"]);
  assert.deepEqual(groups.slice(0, 2).flatMap((g) => g.items.map((i) => [i.slot, i.placementLabel])),
    [[2, "矮柜"], [-1, "已收起"], [0, "墙架"], [0, "完成今日心愿解锁"], [1, "垫旁"], [2, "矮柜"]]);
  const summary = (filter) => filterKeepsakeAlbum(groups, filter)
    .map((g) => [g.pet, g.collected, g.items.map((i) => i.index)]);
  assert.deepEqual(summary("collected"), [["puppy", 3, [0, 1, 2]], ["cat", 2, [1, 2]]]);
  assert.deepEqual(summary("locked"), [
    ["cat", 2, [0]], ["bunny", 0, [0, 1, 2]], ["panda", 0, [0, 1, 2]], ["chick", 0, [0, 1, 2]],
  ]);
  assert.deepEqual(summary("all"), pets.map((pet, i) => [pet, [3, 2, 0, 0, 0][i], [0, 1, 2]]));
});

test("keepsake counts reject malformed values without losing valid neighbours", () => {
  const values = [[-1, 1.5, 7], [NaN, Infinity, "4"], [Number.MAX_SAFE_INTEGER + 1, null], [2], undefined];
  const growths = Object.fromEntries(pets.map((pet, i) => [pet, { wish: { counts: values[i] } }]));
  const { groups, ...stats } = buildKeepsakeAlbum({ growths, activeAvatar: "puppy" });
  assert.deepEqual(groups.map((g) => g.items.map((i) => i.count)),
    [[0, 0, 7], [0, 0, 0], [0, 0, 0], [2, 0, 0], [0, 0, 0]]);
  assert.deepEqual(stats, { collected: 2, total: 15, locked: 13, totalEarned: 9, completePets: 0 });
});

test("full keepsake album counts repeat gifts without exceeding 15 distinct items", () => {
  const growths = Object.fromEntries(pets.map((pet) => [pet, { wish: { counts: [1, 2, 3] } }]));
  const { groups, ...stats } = buildKeepsakeAlbum({ growths, activeAvatar: "bunny" });
  assert.deepEqual(stats, { collected: 15, total: 15, locked: 0, totalEarned: 30, completePets: 5 });
  assert.deepEqual(filterKeepsakeAlbum(groups, "locked"), []);
  assert.deepEqual(filterKeepsakeAlbum(groups, "collected"), groups);
});

test("suggestedPetName offers the built-in species name only when different from current name", () => {
  for (const pet of pets) {
    assert.equal(suggestedPetName(pet, "Aeri"), species[pet]);
    assert.equal(suggestedPetName(pet, species[pet]), null);
    assert.equal(suggestedPetName(pet, ` ${species[pet]} `), null);
  }
  assert.equal(suggestedPetName("custom", "Aeri"), null);
  assert.equal(suggestedPetName("unknown", "Aeri"), null);
});

test("filterFamilyMilestones partitions unlocked and pending milestones without mutating input", () => {
  const zero = buildFamilyMilestones({ totalPoints: 0, totalFocusMinutes: 0, totalKeepsakes: 0, totalFurniture: 0 }).items;
  assert.equal(filterFamilyMilestones(zero, "all").length, 5);
  assert.equal(filterFamilyMilestones(zero, "unlocked").length, 0);
  assert.equal(filterFamilyMilestones(zero, "pending").length, 5);

  const partial = buildFamilyMilestones({ totalPoints: 51, totalFocusMinutes: 60, totalKeepsakes: 5, totalFurniture: 1 }).items;
  assert.deepEqual(filterFamilyMilestones(partial, "unlocked").map((m) => m.title), ["初遇相伴", "静心一小时", "纪念物收藏家"]);
  assert.deepEqual(filterFamilyMilestones(partial, "pending").map((m) => m.title), ["温馨小屋主", "五宠满堂彩"]);

  const done = buildFamilyMilestones({ totalPoints: 300, totalFocusMinutes: 60, totalKeepsakes: 5, totalFurniture: 5 }).items;
  assert.equal(filterFamilyMilestones(done, "unlocked").length, 5);
  assert.equal(filterFamilyMilestones(done, "pending").length, 0);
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
    assert.equal(upgraded.appVersion, "2.24.0");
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
