import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pets } from "../../src/systems/animation/animations.ts";
import {
  formatAppearanceProfileText,
  formatAppearanceSummary,
} from "../../src/systems/companion/appearanceSummary.ts";
import { grow, newGrowth } from "../../src/systems/companion/growth.ts";
import { emptyDiary, recordEntry } from "../../src/systems/companion/presence.ts";
import { freshDecor } from "../../src/systems/companion/decor.ts";
import { dailyWish } from "../../src/systems/companion/wishes.ts";
import { restoreConnection } from "../../src/systems/ai/connection.ts";
import { checkIn, rollJournal, waterDefaults, waterKey } from "../../src/systems/water/journal.ts";
import {
  backupVersions,
  compareBackup,
  exportBackup,
  maxBytes,
  parseBackup,
  restoreBackup,
  summary,
} from "../../src/systems/release/backup.ts";
import { allowedRelease, appVersion, formatVersionSummary, newer } from "../../src/systems/release/version.ts";
import { isNightHour, nextDaylightFlipMs } from "../../src/systems/release/daylight.ts";
import {
  isQuickJumpShortcut,
  quickJumpActions,
  quickJumpAutoDaylightAction,
  quickJumpDrinkAction,
  quickJumpEntries,
  quickJumpFocusAction,
  quickJumpMuteAction,
  quickJumpPetActions,
  quickJumpSceneAction,
  quickJumpStretchAction,
  searchQuickJump,
  searchQuickJumpItems,
} from "../../src/systems/release/quickJump.ts";
import { pageKeys, shortcutPage } from "../../src/systems/release/shortcuts.ts";

const shortcut = { key: "5", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false };

test("Command and Control digits follow the nine settings pages in order", () => {
  const pages = ["shirt", "paw", "chat", "sound", "memory", "water", "chip", "gear", "user"];
  for (const [index, page] of pages.entries()) {
    const key = String(index + 1);
    assert.equal(shortcutPage({ ...shortcut, key }), page);
    assert.equal(shortcutPage({ ...shortcut, key, metaKey: false, ctrlKey: true }), page);
  }
});

test("settings shortcuts leave editing, composition, extra modifiers and other keys alone", () => {
  assert.equal(shortcutPage({ ...shortcut, metaKey: false }), null);
  for (const flag of ["altKey", "shiftKey", "isComposing", "editable"])
    assert.equal(shortcutPage({ ...shortcut, [flag]: true }), null, flag);
  for (const key of ["0", "10", "01", " 1", "１", "Digit1", "a", ""])
    assert.equal(shortcutPage({ ...shortcut, key }), null, key);
});

test("quick jump accepts Command or Control K without extra modifiers or composition", () => {
  const command = { ...shortcut, key: "k" };
  assert.equal(isQuickJumpShortcut(command), true);
  assert.equal(isQuickJumpShortcut({ ...command, key: "K", metaKey: false, ctrlKey: true }), true);
  assert.equal(isQuickJumpShortcut({ ...command, metaKey: false }), false);
  for (const flag of ["altKey", "shiftKey", "isComposing"])
    assert.equal(isQuickJumpShortcut({ ...command, [flag]: true }), false, flag);
  for (const key of ["1", "p", "Enter", "KeyK", ""])
    assert.equal(isQuickJumpShortcut({ ...command, key }), false, key);
});

test("quick jump opens with all nine pages in shortcut order", () => {
  for (const query of ["", "  \t\n "]) {
    const pages = searchQuickJump(query);
    assert.deepEqual(pages.map((item) => item.page), pageKeys);
    assert.ok(pages.every((item, i) => item.primary && item.shortcut === i + 1));
    assert.deepEqual(pages, quickJumpEntries.slice(0, 9));
  }
  for (const item of quickJumpEntries)
    assert.equal(shortcutPage({ ...shortcut, key: String(item.shortcut) }), item.page);
});

test("quick jump matches Chinese and English terms across title, page and keywords", () => {
  for (const [query, page] of [
    ["温馨 布置", "shirt"], ["暖星", "shirt"], ["外观 SnApShOt PNG", "shirt"],
    ["明信片", "paw"], ["专注 timer", "paw"], ["今日 todo", "paw"],
    ["诊断", "chat"], ["模型 OLLAMA deepseek", "chat"], ["静音 ambient TTS", "sound"],
    ["记忆 模板", "memory"], ["喝水 stretch", "water"], ["stc-b 舒适度", "chip"],
    ["  备份\tJsOn ", "gear"], ["差异 对比 预览 diff compare", "gear"],
    ["全家福", "user"], ["生日 passport", "user"],
  ]) {
    assert.deepEqual(searchQuickJump(query).map((item) => item.page), [page], query);
  }
  assert.deepEqual(searchQuickJump("暖星 备份"), []);
  assert.deepEqual(searchQuickJump("不存在的入口"), []);
});

test("quick jump ranks title prefixes before substrings and keywords, keeping ties stable", () => {
  const titles = (query) => searchQuickJump(query).map((item) => item.title);
  assert.deepEqual(titles("设置"), ["语音设置", "通用设置", "一键声音情景", "数据备份与自动昼夜"]);
  assert.deepEqual(titles("喝水"), ["喝水提醒", "7 天喝水洞察与伸懒腰"]);
  assert.deepEqual(titles("声音"), ["一键声音情景", "语音设置"]);
});

test("quick jump search items include instant theme toggle without altering empty nine-page order", () => {
  assert.deepEqual(searchQuickJumpItems("", false), quickJumpEntries.slice(0, 9));
  assert.deepEqual(searchQuickJumpItems("  ", true), quickJumpEntries.slice(0, 9));
  assert.deepEqual(quickJumpActions(false).map((a) => [a.action, a.icon, a.title]), [
    ["toggle-night", "moon", "切换到深色模式"],
  ]);
  assert.deepEqual(quickJumpActions(true).map((a) => [a.action, a.icon, a.title]), [
    ["toggle-night", "sun", "切换到浅色模式"],
  ]);
  const darkHit = searchQuickJumpItems("深色", false);
  assert.equal(darkHit[0].action, "toggle-night");
  assert.equal(darkHit[0].title, "切换到深色模式");
  const lightHit = searchQuickJumpItems("light theme", true);
  assert.equal(lightHit[0].action, "toggle-night");
  assert.equal(lightHit[0].title, "切换到浅色模式");
  assert.equal(searchQuickJumpItems("暖星", false).length, 1);
  assert.equal(searchQuickJumpItems("暖星", false)[0].page, "shirt");
  assert.deepEqual(quickJumpPetActions("puppy").map((a) => a.pet), ["cat", "bunny", "panda", "chick"]);
  assert.deepEqual(quickJumpPetActions("custom").map((a) => a.pet), pets);
  const catHit = searchQuickJumpItems("橘猫", false, "puppy");
  assert.equal(catHit.length, 1);
  assert.equal(catHit[0].action, "switch-pet");
  assert.equal(catHit[0].pet, "cat");
  assert.equal(searchQuickJumpItems("小边牧", false, "puppy").length, 0);
  const switchHits = searchQuickJumpItems("切宠", false, "cat").filter((i) => "action" in i);
  assert.equal(switchHits.length, 4);
  assert.equal(quickJumpSceneAction(true).title, "切换到樱花草地");
  assert.equal(quickJumpSceneAction(false).title, "切换到室内场景");
  const meadowHit = searchQuickJumpItems("草地", false, "puppy", true);
  assert.equal(meadowHit[0].action, "toggle-indoors");
  assert.equal(meadowHit[0].title, "切换到樱花草地");
  const roomHit = searchQuickJumpItems("室内", false, "puppy", false);
  assert.equal(roomHit[0].action, "toggle-indoors");
  assert.equal(roomHit[0].title, "切换到室内场景");
  assert.equal(searchQuickJumpItems("小屋", false, "puppy", true).length, 4);
  assert.equal(quickJumpMuteAction(false).title, "一键全部静音");
  assert.equal(quickJumpMuteAction(true).title, "恢复轻柔音效");
  const muteHit = searchQuickJumpItems("全部静音", false, "puppy", true, false);
  assert.equal(muteHit[0].action, "toggle-mute");
  assert.equal(muteHit[0].title, "一键全部静音");
  const unmuteHit = searchQuickJumpItems("取消静音", false, "puppy", true, true);
  assert.equal(unmuteHit[0].action, "toggle-mute");
  assert.equal(unmuteHit[0].title, "恢复轻柔音效");
  assert.equal(searchQuickJumpItems("小屋", false, "puppy", true, false).length, 4);
  assert.deepEqual(searchQuickJumpItems("声音", false, "puppy", true, false).map((i) => i.title), ["一键声音情景", "语音设置"]);
});

test("quick jump drink and focus actions reflect today's counts and current timer", () => {
  assert.deepEqual(quickJumpDrinkAction(3.8, 8.9), {
    action: "log-drink", icon: "water", title: "记一杯喝水（今日 3/8）", section: "快捷操作",
    keywords: "记一杯 喝了一杯 补水打卡 饮水打卡 log drink cup",
  });
  assert.equal(quickJumpDrinkAction(-1, 0).title, "记一杯喝水（今日 0/1）");
  assert.deepEqual(quickJumpFocusAction(false, 45), {
    action: "toggle-focus", icon: "paw", title: "开始 45 分钟专注", section: "快捷操作",
    keywords: "开始专注 结束专注 专注计时 番茄钟计时 start focus stop focus pomodoro",
  });
  assert.equal(quickJumpFocusAction(true, 45).title, "结束当前专注");
  assert.deepEqual(quickJumpStretchAction(2.9), {
    action: "log-stretch", icon: "water", title: "记一次舒展（今日 2 次）", section: "快捷操作",
    keywords: "记一次舒展 伸个懒腰 久坐舒展 拉伸打卡 log stretch break",
  });
  assert.equal(quickJumpStretchAction(-3).title, "记一次舒展（今日 0 次）");
  assert.equal(quickJumpStretchAction(Number.NaN).title, "记一次舒展（今日 0 次）");
  assert.deepEqual(quickJumpAutoDaylightAction(true), {
    action: "toggle-auto-daylight", icon: "moon", title: "暂停按时间自动昼夜", section: "快捷操作",
    keywords: "自动昼夜 按时间昼夜 昼夜自动切换 开启自动昼夜 暂停自动昼夜 auto daylight schedule",
  });
  assert.equal(quickJumpAutoDaylightAction(false).title, "开启按时间自动昼夜");
  assert.equal(quickJumpAutoDaylightAction(false).icon, "sun");
});

test("quick jump only offers focus for supported companions and preserves page matches", () => {
  const quick = { cupsToday: 2, dailyGoal: 8, stretchToday: 3, autoDayNight: true, canFocus: true, focusing: false, focusMinutes: 15 };
  const search = (query, overrides) =>
    searchQuickJumpItems(query, false, "puppy", true, false, { ...quick, ...overrides });
  assert.deepEqual(search("记一杯"), [quickJumpDrinkAction(2, 8)]);
  assert.deepEqual(search("记一次舒展"), [quickJumpStretchAction(3)]);
  assert.deepEqual(search("伸个懒腰", { canFocus: false }), [quickJumpStretchAction(3)]);
  assert.deepEqual(search("暂停自动昼夜"), [quickJumpAutoDaylightAction(true)]);
  assert.deepEqual(search("开启自动昼夜", { autoDayNight: false }), [quickJumpAutoDaylightAction(false)]);
  assert.equal(search("自动昼夜")[0].action, "toggle-auto-daylight");
  assert.deepEqual(search("开始专注"), [quickJumpFocusAction(false, 15)]);
  assert.deepEqual(search("结束专注", { focusing: true }), [quickJumpFocusAction(true, 15)]);
  assert.deepEqual(search("开始专注", { canFocus: false }), []);
  assert.deepEqual(search("结束专注", { canFocus: false, focusing: true }), []);
  assert.deepEqual(search("记一杯", { canFocus: false }), [quickJumpDrinkAction(2, 8)]);
  assert.deepEqual(search(""), quickJumpEntries.slice(0, 9));
  assert.equal(search("小屋").length, 4);
  assert.deepEqual(search("声音").map((item) => item.title), ["一键声音情景", "语音设置"]);
  for (const query of ["暖星", "全家福", "纪念物", "里程碑"])
    assert.deepEqual(search(query), searchQuickJump(query), query);
});

test("local night starts at 19:00 and ends at 06:00", () => {
  for (const [hour, minute, expected] of [
    [5, 59, true], [6, 0, false], [12, 0, false], [18, 59, false], [19, 0, true], [23, 59, true],
  ]) {
    assert.equal(isNightHour(new Date(2026, 11, 31, hour, minute)), expected, `${hour}:${minute}`);
  }
});

test("next local flip handles midnight, exact boundaries and the one-second minimum", () => {
  const delay = (...time) => nextDaylightFlipMs(new Date(2026, 11, 31, ...time));
  const hour = 3600000;
  assert.equal(delay(5, 59, 58, 750), 1250);
  assert.equal(delay(5, 59, 59, 999), 1000);
  assert.equal(delay(6), 13 * hour);
  assert.equal(delay(18, 59), 60000);
  assert.equal(delay(18, 59, 59, 500), 1000);
  assert.equal(delay(19), 11 * hour);
  assert.equal(delay(23, 59, 59, 250), 6 * hour + 750);
});

function disk() {
  const entries = new Map();
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
    save(key, state) {
      this.setItem(key, JSON.stringify({ state, version: 0 }));
    },
    state(key) {
      return JSON.parse(this.getItem(key)).state;
    },
  };
}
function connection(apiKey, baseUrl = "https://cloud.example.org/v1") {
  return restoreConnection({ config: { apiKey, baseUrl, model: "example" }, city: "上海" });
}
function fixture() {
  const db = disk();
  db.setItem("foreign", "unrelated");
  for (const pet of pets) {
    const g = grow(newGrowth(pet), "pat", 1725300400000);
    g.wish = dailyWish(pet, g, 20000);
    db.setItem("aeri_growth_v1_" + pet, JSON.stringify(g));
    db.setItem(
      "aeri_presence_v1_" + pet,
      JSON.stringify(
        recordEntry(emptyDiary(), {
          kind: "focus",
          at: 1725300400000,
          minutes: 25,
          complete: true,
        }),
      ),
    );
  }
  db.setItem("aeri_decor_v1", JSON.stringify({ ...freshDecor(), season: "winter", owned: ["frame"] }));
  db.save("aeri_preferences", { night: true, layouts: { cat: [1, 0, 2] } });
  db.save("aeri_user_profile", { petAvatar: "puppy", userName: "主人" });
  db.save("aeri_audio_settings", { volume: 0.7, outputChannel: "pc" });
  db.save("aeri_hardware_settings", { lastConnectedPort: "port", baudRate: 9600 });
  db.save("aeri_memory_palace", {
    memories: [undefined, "cat"].map((avatar, i) => ({
      id: String(i),
      avatar,
      category: "profile",
      content: "主人的名字",
      importance: 4,
      createdAt: 1,
      updatedAt: 1,
      lastAccessedAt: 1,
      accessCount: 0,
      source: "manual",
    })),
  });
  db.save("aeri_chat_store", {
    config: connection("prior-secret").config,
    messages: [{ role: "user", content: "test prior-secret" }],
  });
  db.save("aeri_connection", { ...connection("fake-secret"), apiKey: "stale-secret" });
  return db;
}

test("complete archive covers the five journals, focus, furniture and both memories, never secrets", () => {
  const json = exportBackup(fixture());
  assert.doesNotMatch(json, /secret|foreign/);
  const b = parseBackup(json);
  assert.equal(Object.keys(b.data).length, 18);
  assert.equal(b.data.aeri_connection.state.config.apiKey, "");
  assert.equal(b.data.aeri_connection.state.city, "上海");
  assert.equal(b.data.aeri_connection.state.local.preset, "ollama");
  assert.deepEqual(summary(b), { pets: 5, memories: 2, furniture: 1 });
  assert.equal(b.data.aeri_decor_v1.season, "winter");
});
test("backup comparison is read-only and exposes just counts, known avatars and safe connection flags", () => {
  const db = fixture();
  db.save("aeri_user_profile", { petAvatar: "custom", userAvatar: "~/private/avatar.png" });
  const backup = parseBackup(exportBackup(db));
  const { data } = backup;
  data.aeri_user_profile.state.petAvatar = "cat";
  data.aeri_growth_v1_cat.points += 9;
  data.aeri_growth_v1_cat.wish.counts = [4, 0, 2];
  data.aeri_presence_v1_cat.minutes = 10;
  data.aeri_memory_palace.state.memories.pop();
  data.aeri_chat_store.state.messages.push({ role: "assistant", content: "private chat" });
  data.aeri_decor_v1.accessories = ["crown"];
  const original = structuredClone(backup);
  const writes = [];
  const diff = compareBackup({ getItem: db.getItem, setItem: () => writes.push("set"), removeItem: () => writes.push("remove") }, backup);
  assert.deepEqual(writes, []);
  assert.deepEqual(backup, original);
  assert.deepEqual(diff.points, { current: 5, incoming: 14, delta: 9 });
  assert.deepEqual(diff.keepsakes, { current: 0, incoming: 2, delta: 2 });
  assert.deepEqual(diff.focusMinutes, { current: 125, incoming: 110, delta: -15 });
  assert.deepEqual(diff.memories, { current: 2, incoming: 1, delta: -1 });
  assert.deepEqual(diff.messages, { current: 1, incoming: 2, delta: 1 });
  assert.deepEqual(diff.furniture, { current: 1, incoming: 1, delta: 0 });
  assert.deepEqual(diff.accessories, { current: 0, incoming: 1, delta: 1 });
  assert.deepEqual(diff.activePet, { current: "custom", incoming: "cat", changed: true });
  assert.deepEqual(diff.perPet.map((row) => row.pet), pets);
  assert.deepEqual(diff.perPet[1], {
    pet: "cat", currentPoints: 1, incomingPoints: 10, currentKeepsakes: 0, incomingKeepsakes: 2,
    currentFocusMinutes: 25, incomingFocusMinutes: 10, changed: true,
  });
  assert.equal(diff.changedPetsCount, 1);
  assert.equal(diff.identical, false);
  assert.deepEqual(diff.regressions, ["专注时长", "长期记忆"]);
  assert.equal(diff.hasRegression, true);
  assert.doesNotMatch(JSON.stringify(diff), /secret|private|主人的名字|Users|example\.org|已隐藏/);
});

test("regressions follow the six progress totals in order and exclude accessories", () => {
  const db = fixture();
  for (const pet of pets) {
    const key = "aeri_growth_v1_" + pet;
    const g = JSON.parse(db.getItem(key));
    g.wish.counts = [1, 4, 2];
    db.setItem(key, JSON.stringify(g));
  }
  db.setItem("aeri_decor_v1", JSON.stringify({ ...freshDecor(), owned: ["frame"], accessories: ["crown"] }));
  const diff = compareBackup(db, parseBackup(exportBackup(disk())));
  assert.deepEqual(diff.keepsakes, { current: 15, incoming: 0, delta: -15 });
  assert.deepEqual(diff.regressions, ["成长点", "纪念物", "专注时长", "长期记忆", "聊天记录", "小屋家具"]);
  const backup = parseBackup(exportBackup(db));
  assert.equal(compareBackup(db, backup).identical, true);
  delete backup.data.aeri_decor_v1.accessories;
  const onlyAccessory = compareBackup(db, backup);
  assert.equal(onlyAccessory.hasRegression, false);
  assert.deepEqual(onlyAccessory.regressions, []);
  assert.equal(onlyAccessory.identical, false);
});

test("offsetting per-pet focus changes still count even with equal totals", () => {
  const db = fixture();
  const backup = parseBackup(exportBackup(db));
  backup.data.aeri_presence_v1_chick.minutes += 5;
  backup.data.aeri_presence_v1_panda.minutes -= 5;
  const diff = compareBackup(db, backup);
  assert.equal(diff.focusMinutes.delta, 0);
  assert.equal(diff.changedPetsCount, 2);
  assert.equal(diff.identical, false);
  assert.equal(diff.hasRegression, false);
});

test("the runtime key takes priority and only a keyed cross-origin import protects the local endpoint", () => {
  const db = fixture();
  const backup = parseBackup(exportBackup(db));
  db.save("aeri_connection", connection("disk-secret", "https://other.example"));
  assert.equal(compareBackup(db, backup).connection.keptLocalCloudOrigin, true);
  for (const [key, url, kept] of [
    ["runtime-secret", "https://cloud.example.org:443/v2", false],
    ["runtime-secret", "https://cloud.example.org:444/v1", true],
    ["", "https://other.example", false],
    ["runtime-secret", "broken address", false],
  ]) {
    const runtime = { ...connection(key, url), provider: "local" };
    const diff = compareBackup(db, backup, runtime);
    assert.deepEqual(diff.connection, {
      currentProvider: "local", incomingProvider: "cloud", providerChanged: true,
      hasLocalKey: !!key, keptLocalCloudOrigin: kept,
    });
    assert.equal(diff.identical, false);
    assert.doesNotMatch(JSON.stringify(diff), /secret|example|broken address/);
  }
});

test("missing, unreadable and malformed local slots default independently without leaking values", () => {
  const backup = parseBackup(exportBackup(disk()));
  const empty = compareBackup(disk(), backup);
  assert.equal(empty.identical, true);
  assert.equal(empty.changedPetsCount, 0);
  assert.deepEqual(empty.activePet, { current: "puppy", incoming: "puppy", changed: false });
  assert.equal(empty.connection.currentProvider, "cloud");
  assert.equal(empty.connection.hasLocalKey, false);
  assert.deepEqual(compareBackup({ getItem() { throw Error("denied"); } }, backup), empty);
  const db = disk();
  db.setItem("aeri_growth_v1_puppy", "{");
  db.setItem("aeri_presence_v1_panda", '{"minutes":"private"}');
  db.setItem("aeri_growth_v1_bunny", '{"points":-1,"wish":{"counts":"private"}}');
  db.setItem("aeri_decor_v1", '{"owned":{"length":9}}');
  db.save("aeri_user_profile", { petAvatar: "/private/path" });
  db.save("aeri_chat_store", { messages: "private" });
  db.save("aeri_connection", { provider: "private", config: null });
  assert.deepEqual(compareBackup(db, backup), empty);
  db.setItem("aeri_growth_v1_cat", JSON.stringify({ ...newGrowth("cat"), points: 42 }));
  assert.equal(compareBackup(db, backup).points.current, 42);
});

const versions = ["2.0.0", "2.1.0", "2.2.0", "2.3.0", "2.4.0", "2.5.0", "2.6.0", "2.7.0", "2.8.0", "2.9.0", "2.10.0", "2.11.0", "2.12.0", "2.13.0", "2.14.0", "2.15.0", "2.16.0", "2.17.0", "2.18.0", "2.19.0", "2.20.0", "2.21.0", "2.22.0", "2.23.0", "2.24.0", "2.25.0"];
for (const version of versions) {
  test(`v1 backup from Aeri ${version} restores and re-exports with the installed version`, () => {
    const original = fixture();
    const supportsAuto = !["2.0.0", "2.1.0", "2.2.0"].includes(version);
    const at = 1725300400000;
    original.setItem(waterKey, JSON.stringify(checkIn(rollJournal(undefined, at), "drink", at)));
    original.save("aeri_preferences", { night: true, autoDayNight: true, petVisible: false, water: waterDefaults });
    original.save("aeri_user_profile", { birthday: "02-29", petAvatar: "puppy" });
    const target = version === appVersion ? "current" : version;
    const source = parseBackup(exportBackup(original, "", target));
    assert.equal(source.version, 1);
    assert.equal(source.appVersion, version);
    assert.equal(waterKey in source.data, version !== "2.0.0");
    assert.equal("stretchEnabled" in source.data.aeri_preferences.state.water, version !== "2.0.0");
    if (supportsAuto) assert.deepEqual(source.data, parseBackup(exportBackup(original)).data);
    assert.equal("autoDayNight" in source.data.aeri_preferences.state, supportsAuto);
    assert.equal(original.state("aeri_preferences").autoDayNight, true);
    assert.deepEqual(summary(source), { pets: 5, memories: 2, furniture: 1 });
    const db = disk();
    db.save("aeri_preferences", { autoDayNight: true });
    restoreBackup(db, source, undefined, { aeri_preferences: { petVisible: true, autoDayNight: false } });
    assert.equal(db.state("aeri_preferences").petVisible, version === "2.0.0");
    assert.equal(db.state("aeri_preferences").autoDayNight, supportsAuto);
    assert.equal(db.state("aeri_preferences").night, true);
    const upgraded = parseBackup(exportBackup(db));
    assert.equal(upgraded.appVersion, "2.25.0");
    assert.deepEqual(parseBackup(exportBackup(db, "", target)).data, source.data);
    if (supportsAuto) assert.deepEqual(upgraded.data, source.data);
    assert.equal(upgraded.data.aeri_preferences.state.autoDayNight, supportsAuto);
    assert.deepEqual(summary(upgraded), { pets: 5, memories: 2, furniture: 1 });
  });
}
test("non-boolean autoDayNight never reaches storage or a compatibility export", () => {
  for (const value of ["true", 1, 0, null, [], {}]) {
    const b = parseBackup(exportBackup(fixture()));
    b.data.aeri_preferences.state.autoDayNight = value;
    const db = disk();
    assert.throws(() => restoreBackup(db, b), /无效/);
    assert.equal(db.entries.size, 0);
    db.save("aeri_preferences", { autoDayNight: value });
    assert.throws(() => exportBackup(db, "", "2.2.0"), /无效/);
  }
});
test("malformed, oversized UTF-8, wrong version and unknown keys never reach storage", () => {
  const json = exportBackup(fixture());
  assert.throws(() => parseBackup("{"));
  assert.throws(() => parseBackup("宠".repeat(Math.ceil(maxBytes / 3))), /10 MB/);
  for (const corrupt of [
    (b) => b.version++,
    (b) => (b.appVersion = "2.0.1"),
    (b) => (b.appVersion = "2.5.1"),
    (b) => (b.appVersion = "2.6.1"),
    (b) => (b.appVersion = "2.7.1"),
    (b) => (b.appVersion = "2.8.1"),
    (b) => (b.appVersion = "2.9.1"),
    (b) => (b.appVersion = "2.10.1"),
    (b) => (b.appVersion = "2.11.1"),
    (b) => (b.appVersion = "2.12.1"),
    (b) => (b.appVersion = "2.13.1"),
    (b) => (b.appVersion = "2.14.1"),
    (b) => (b.appVersion = "2.15.1"),
    (b) => (b.appVersion = "2.16.1"),
    (b) => (b.appVersion = "2.17.1"),
    (b) => (b.appVersion = "2.18.1"),
    (b) => (b.appVersion = "2.19.1"),
    (b) => (b.appVersion = "2.20.1"),
    (b) => (b.appVersion = "2.21.1"),
    (b) => (b.appVersion = "2.22.1"),
    (b) => (b.appVersion = "2.23.1"),
    (b) => (b.appVersion = "2.24.1"),
    (b) => (b.appVersion = "2.25.1"),
    (b) => (b.appVersion = "2.26.0"),
    (b) => (b.format = "other"),
    (b) => (b.exportedAt = "?"),
    (b) => (b.data.aeri_growth_v1_unknown = {}),
    (b) => (b.data.aeri_growth_v1_cat.scores = []),
    (b) => (b.data.aeri_growth_v1_panda.wish.reward = 5),
    (b) => (b.data.aeri_presence_v1_puppy.entries[0].complete = "true"),
    (b) => (b.data.aeri_decor_v1.layouts = { cat: { frame: { x: 99, y: 77 } } }),
    (b) => (b.data.aeri_connection.state.config.apiKey = "unsafe"),
    (b) => (b.data.aeri_connection.state.local.baseUrl = "https://remote.example"),
    (b) => (b.data.aeri_preferences.state.update = "overwrite"),
    (b) => (b.data.aeri_preferences.state.layouts.cat = [1, 1, 1]),
    (b) => (b.data.aeri_user_profile.state.customPet = "https://tracker.invalid"),
    (b) => (b.data.aeri_memory_palace.state.memories[0].category = "constructor"),
    (b) => (b.data.aeri_chat_store.state.messages = [null]),
    (b) => (b.data.aeri_hardware_settings.state.baudRate = -1),
    (b) => (b.data.aeri_audio_settings.state.ttsEnabled = 1),
  ]) {
    const b = JSON.parse(json);
    corrupt(b);
    const target = disk();
    assert.throws(() => restoreBackup(target, b));
    assert.equal(target.entries.size, 0);
  }
  assert.throws(() => parseBackup(json.replace('"data":{', '"data":{"__proto__":{},')));
});
test("restore all five without persisting the runtime key or redirecting it to an imported host", () => {
  const db = disk(),
    original = fixture();
  const current = connection("runtime-secret", "https://local.example.org");
  db.save("aeri_connection", connection("", current.config.baseUrl));
  db.setItem("foreign", "keep");
  restoreBackup(db, parseBackup(exportBackup(original)), current);
  assert.equal(db.getItem("foreign"), "keep");
  assert.equal(db.state("aeri_connection").config.baseUrl, current.config.baseUrl);
  assert.equal(current.config.apiKey, "runtime-secret");
  assert.doesNotMatch(db.getItem("aeri_connection"), /secret/);
  for (const pet of pets)
    for (const prefix of ["aeri_growth_v1_", "aeri_presence_v1_"])
      assert.equal(db.getItem(prefix + pet), original.getItem(prefix + pet));
});
test("quota failure rolls back every affected slot including removals", () => {
  const target = fixture();
  const before = new Map(target.entries);
  const set = target.setItem;
  target.setItem = (key, value) => {
    if (key === "aeri_restore") throw Error("quota");
    set(key, value);
  };
  assert.throws(() => restoreBackup(target, parseBackup(exportBackup(disk()))), /回滚/);
  assert.deepEqual(target.entries, before);
});
test("SemVer compares double-digit minor versions numerically", () => {
  assert.equal(newer("v2.24.0"), false);
  assert.equal(newer("v2.25.0"), false);
  assert.equal(newer("v2.25.1"), true);
  assert.equal(newer("v2.26.0"), true);
});
test("strict SemVer precedence and consistent application versions", () => {
  assert.equal(appVersion, "2.25.0");
  assert.deepEqual(backupVersions, versions);
  for (const tag of ["2.25.1", "2.26.0+foo", "3.0.0-beta.1"]) assert.ok(newer(tag));
  for (const tag of ["2.24.0", "2.24.1", "2.25.0", "2.25.0-beta.1", "2.25.0+build", "1.9.9", "2.01.0", "3.0", "3.0.0-01", "v3.0.0\n"])
    assert.ok(!newer(tag));
  for (const file of ["package.json", "package-lock.json", "src-tauri/tauri.conf.json"])
    assert.equal(JSON.parse(readFileSync(file)).version, appVersion);
  assert.equal(readFileSync("src-tauri/Cargo.toml", "utf8").match(/^version = "([^"]+)"/m)[1], appVersion);
  assert.equal(JSON.parse(readFileSync("package-lock.json")).packages[""].version, appVersion);
  assert.equal(readFileSync("src-tauri/Cargo.lock", "utf8").match(/name = "aeri"\nversion = "([^"]+)"/)[1], appVersion);
  assert.equal(JSON.parse(readFileSync("src-tauri/tauri.conf.json")).identifier, "com.maka.aeri");
  assert.ok(readFileSync("src-tauri/src/tray.rs", "utf8").includes('.tooltip("Aeri 2.25")'));
  assert.ok(readFileSync("docs/RELEASE.md", "utf8").startsWith("# Aeri " + appVersion + " "));
  const desktopSummary = formatVersionSummary("desktop", `2.0.0–${appVersion}`);
  assert.equal(desktopSummary, `Aeri v${appVersion}（桌面端 · 备份兼容 2.0.0–${appVersion}）`);
  assert.equal(
    formatVersionSummary("browser", `2.0.0–${appVersion}`),
    `Aeri v${appVersion}（浏览器预览 · 备份兼容 2.0.0–${appVersion}）`,
  );
  assert.doesNotMatch(desktopSummary, /\/Users\/|apiKey/i);
});
test("release URLs require the exact HTTPS repo and a validated tag", () => {
  const repo = "https://github.com/3148427574-cloud/aeri/releases";
  assert.ok(allowedRelease(repo));
  assert.ok(allowedRelease(repo + "/tag/v2.1.0"));
  for (const url of [
    repo.replace("https:", "http:"),
    repo.replace(".com", ".com@evil.org"),
    repo + "x",
    repo + "/tag/../",
    repo + "/tag/v3.0.0%2f",
    repo + "?q=foo",
    repo + "/tag/v2.1.0#evil",
  ])
    assert.ok(!allowedRelease(url));
});
test("desktop migration, retry, origin binding, rotation and clear via in-memory IPC", async (t) => {
  const db = disk();
  db.save("aeri_connection", connection("legacy-secret"));
  let item = null,
    denied = true;
  globalThis.isTauri = true;
  globalThis.window = {
    localStorage: db,
    __TAURI_INTERNALS__: {
      invoke: async (cmd, args) => {
        switch (cmd) {
          case "has_secure_storage":
            return true;
          case "save_api_key":
            if (denied) throw Error("denied");
            item = args.key;
            return;
          case "load_api_key":
            return item;
          case "clear_api_key":
            item = null;
            return;
          default:
            throw Error(cmd);
        }
      },
    },
  };
  t.after(() => {
    delete globalThis.isTauri;
    delete globalThis.window;
  });
  const { useConnectionStore: store, useKeyStatus } = await import("../../src/stores/useSettingsStore.ts");
  await store.persist.rehydrate();
  assert.equal(useKeyStatus.getState().status, "failed");
  assert.equal(db.state("aeri_connection").config.apiKey, "legacy-secret");
  denied = false;
  await store.persist.rehydrate();
  assert.equal(useKeyStatus.getState().status, "secure");
  assert.equal(db.state("aeri_connection").config.apiKey, "");
  assert.equal(store.getState().config.apiKey, "legacy-secret");
  await store.getState().save(connection("replacement"));
  assert.doesNotMatch(db.getItem("aeri_connection"), /replacement/);
  restoreBackup(db, parseBackup(exportBackup(fixture())), store.getState());
  await store.persist.rehydrate();
  assert.equal(store.getState().config.apiKey, "replacement");
  db.save("aeri_connection", connection("", "https://evil.example"));
  await store.persist.rehydrate();
  assert.equal(store.getState().config.apiKey, "");
  db.save("aeri_connection", connection(""));
  await store.persist.rehydrate();
  await store.getState().save(connection(""));
  assert.equal(item, null);
});

test("appearance summary formatters describe built-in and custom pets with clamped metrics", () => {
  assert.equal(
    formatAppearanceSummary({
      petAvatar: "puppy",
      indoors: true,
      night: false,
      accentLabel: "鸢尾紫",
      size: 100,
      opacity: 100,
    }),
    "小边牧 · 室内小屋 · 浅色 · 鸢尾紫 · 大小 100% · 不透明度 100%",
  );
  assert.equal(
    formatAppearanceSummary({
      petAvatar: "custom",
      indoors: false,
      night: true,
      accentLabel: "  ",
      size: 999,
      opacity: 5,
    }),
    "自定义形象 · 樱花草地 · 深色 · 默认主题 · 大小 150% · 不透明度 20%",
  );
  assert.equal(
    formatAppearanceProfileText({
      petAvatar: "cat",
      indoors: false,
      night: true,
      accentLabel: "薄荷绿",
      size: Number.NaN,
      opacity: Number.POSITIVE_INFINITY,
    }),
    "Aeri 外观配置（橘子猫）\n场景：樱花草地 · 主题：深色模式 / 薄荷绿 · 大小 100% · 不透明度 100%",
  );
});
