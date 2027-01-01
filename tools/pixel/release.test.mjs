import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pets } from "../../src/systems/animation/animations.ts";
import { grow, newGrowth } from "../../src/systems/companion/growth.ts";
import { emptyDiary, recordEntry } from "../../src/systems/companion/presence.ts";
import { freshDecor } from "../../src/systems/companion/decor.ts";
import { dailyWish } from "../../src/systems/companion/wishes.ts";
import { restoreConnection } from "../../src/systems/ai/connection.ts";
import { checkIn, rollJournal, waterDefaults, waterKey } from "../../src/systems/water/journal.ts";
import {
  backupVersions,
  exportBackup,
  maxBytes,
  parseBackup,
  restoreBackup,
  summary,
} from "../../src/systems/release/backup.ts";
import { allowedRelease, appVersion, newer } from "../../src/systems/release/version.ts";
import { isNightHour, nextDaylightFlipMs } from "../../src/systems/release/daylight.ts";
import { isQuickJumpShortcut, quickJumpEntries, searchQuickJump } from "../../src/systems/release/quickJump.ts";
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
    ["  备份\tJsOn ", "gear"], ["全家福", "user"], ["生日 passport", "user"],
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
const versions = ["2.0.0", "2.1.0", "2.2.0", "2.3.0", "2.4.0", "2.5.0", "2.6.0", "2.7.0", "2.8.0"];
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
    assert.equal(upgraded.appVersion, "2.8.0");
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
    (b) => (b.appVersion = "2.9.0"),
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
test("strict SemVer precedence and consistent application versions", () => {
  assert.equal(appVersion, "2.8.0");
  assert.deepEqual(backupVersions, versions);
  for (const tag of ["2.8.1", "v2.9.0", "2.10.0+foo", "3.0.0-beta.1"]) assert.ok(newer(tag));
  for (const tag of ["2.7.0", "2.7.1", "2.8.0", "v2.8.0", "2.8.0-beta.1", "2.8.0+build", "1.9.9", "2.01.0", "3.0", "3.0.0-01", "v3.0.0\n"])
    assert.ok(!newer(tag));
  for (const file of ["package.json", "package-lock.json", "src-tauri/tauri.conf.json"])
    assert.equal(JSON.parse(readFileSync(file)).version, appVersion);
  assert.equal(readFileSync("src-tauri/Cargo.toml", "utf8").match(/^version = "([^"]+)"/m)[1], appVersion);
  assert.equal(JSON.parse(readFileSync("package-lock.json")).packages[""].version, appVersion);
  assert.equal(readFileSync("src-tauri/Cargo.lock", "utf8").match(/name = "aeri"\nversion = "([^"]+)"/)[1], appVersion);
  assert.equal(JSON.parse(readFileSync("src-tauri/tauri.conf.json")).identifier, "com.maka.aeri");
  assert.ok(readFileSync("src-tauri/src/tray.rs", "utf8").includes('.tooltip("Aeri 2.8")'));
  assert.ok(readFileSync("docs/RELEASE.md", "utf8").startsWith("# Aeri " + appVersion + " "));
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
