import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { actions, cell, pets, sequence } from "../../src/systems/animation/animations.ts";
import { puppyPose, puppySize } from "../../src/systems/animation/puppy.ts";
import { accessories, accessoryIds, accessoryPose, anchors } from "../../src/systems/companion/accessories.ts";
import { balance, buy, buyAccessory, freshDecor, validDecor, wear } from "../../src/systems/companion/decor.ts";
import { exportBackup, parseBackup, restoreBackup } from "../../src/systems/release/backup.ts";
import { createSfx } from "../../src/systems/audio/sfx.ts";

test("furniture and accessories share one wallet, with no duplicates or overdrafts", () => {
  const start = freshDecor();
  assert.deepEqual(accessoryIds.map((id) => accessories[id].price), [12, 16, 14, 22, 28]);
  const clip = buyAccessory(start, "sakura_clip", 0);
  assert.equal(balance(clip, 0), 8);
  assert.equal(buyAccessory(clip, "sakura_clip", 100), clip);
  assert.equal(buyAccessory(clip, "crown", 19), clip);
  assert.equal(buy(clip, "books", 5, "puppy", new Date()), clip);
  const room = buy(clip, "books", 6, "puppy", new Date());
  assert.equal(balance(room, 6), 0);
  assert.equal(buyAccessory(room, "clover", 19), room);
  assert.equal(balance(buyAccessory(room, "clover", 20), 20), 0);
  assert.equal(balance(start, 0), 20);
});

test("shared purchases support independent outfits, replacement and removal", () => {
  let data = freshDecor();
  assert.equal(wear(data, "cat", "shades"), data);
  for (const id of accessoryIds) data = buyAccessory(data, id, 100);
  for (const [i, pet] of pets.entries()) data = wear(data, pet, accessoryIds[i]);
  const same = wear(data, "cat", "sakura_clip");
  assert.equal(same.wearing.puppy, same.wearing.cat);
  const removed = wear(same, "puppy");
  assert.equal(removed.wearing.puppy, undefined);
  assert.equal(removed.wearing.cat, "sakura_clip");
  assert.deepEqual(Object.values(data.wearing), accessoryIds);
  assert.deepEqual(removed.accessories, accessoryIds);
  assert.equal(balance(removed, 100), 28);
  assert.ok(validDecor(removed));
});

test("25 anchors follow every frame, including the collie's native pose and real atlas noses", () => {
  const dimensions = { sakura_clip: [9,8], red_scarf: [17,8], clover: [10,10], shades: [17,5], crown: [11,8] };
  const noses = { cat: 0x873e33ff, bunny: 0xcf736cff, panda: 0x2a2220ff, chick: 0xff9b35ff };
  for (const pet of pets) {
    const sheet = pet !== "puppy" && PNG.sync.read(readFileSync("src/assets/motion/" + pet + ".png"));
    const size = sheet ? cell : puppySize;
    for (const [row, action] of actions.entries()) {
      for (const frame of sequence(pet, action).frames.keys()) {
        for (const id of accessoryIds) {
          const label = [pet, id, action, frame].join("/");
          const pose = accessoryPose(pet, id, action, frame);
          if (id === "shades" && action === "sleep") {
            assert.equal(pose, undefined, label);
            continue;
          }
          const { x, y, unit, tuck } = pose;
          const [w, h] = dimensions[id];
          assert.ok(x >= 0 && y >= 0 && x + w * unit <= size && y + (tuck ? 5 : h) * unit <= size, label);
          const [dx, dy] = anchors[pet][id];
          if (!sheet) {
            const dog = puppyPose(action, frame);
            assert.deepEqual([x - dx, y - dy], [dog.x, dog.y], label);
          } else if (id === "crown" || id === "shades") {
            const u = frame * cell + x - dx + (pet === "chick" ? 5 : 4);
            const v = row * cell + y - dy + (pet === "chick" ? 2 : 1);
            assert.equal(sheet.data.readUInt32BE((v * sheet.width + u) * 4), noses[pet], label);
          }
        }
      }
    }
  }
});

function storage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
}
test("old and dressed v1 rooms and independent audio preferences round-trip through backup", () => {
  const legacy = { layouts: { cat: { books: { x: 48, y: 112 } } }, owned: ["books"], season: "auto", festive: true };
  let dressed = legacy;
  for (const [i, pet] of pets.entries()) {
    const id = accessoryIds[i];
    dressed = wear(buyAccessory(dressed, id, 100), pet, id);
  }
  for (const room of [legacy, dressed]) {
    const audio = room === legacy ? { volume: 0.2 } : { volume: 0.2, sfxEnabled: false, sfxVolume: 0.89 };
    const disk = storage();
    disk.setItem("aeri_decor_v1", JSON.stringify(room));
    disk.setItem("aeri_audio_settings", JSON.stringify({ version: 0, state: audio }));
    const backup = parseBackup(exportBackup(disk));
    const target = storage();
    restoreBackup(target, backup);
    assert.deepEqual(JSON.parse(target.getItem("aeri_decor_v1")), room);
    assert.deepEqual(JSON.parse(target.getItem("aeri_audio_settings")).state, {
      ...audio, ambientMode: "off", ambientVolume: .35, ambientFocusOnly: true,
    });
    assert.ok(validDecor(room));
  }
});
test("backup rejects corrupt inventory, forged outfits and invalid volumes", () => {
  const backup = parseBackup(exportBackup(storage()));
  for (const fields of [
    { accessories: ["crown", "crown"] }, { accessories: ["unknown"] }, { accessories: null },
    { wearing: [] }, { wearing: null }, { wearing: { cat: "clover" } },
    { accessories: ["crown"], wearing: { custom: "crown" } },
  ]) {
    const room = { ...freshDecor(), ...fields };
    assert.ok(!validDecor(room));
    backup.data.aeri_decor_v1 = room;
    assert.throws(() => parseBackup(JSON.stringify(backup)));
  }
  delete backup.data.aeri_decor_v1;
  for (const state of [{ sfxVolume: 1.1 }, { sfxVolume: -1 }, { sfxEnabled: "yes" }]) {
    backup.data.aeri_audio_settings = { version: 0, state };
    assert.throws(() => parseBackup(JSON.stringify(backup)));
  }
});

const input = { isTrusted: true };
const prefs = { enabled: true, volume: 0.35, sleeping: false, focus: false };
test("no Web Audio, blocked device and rejected resume are silent", async () => {
  const fx = createSfx(() => prefs);
  fx.unlock(input);
  fx.play("pat");
  globalThis.AudioContext = class { constructor() { throw Error("no output"); } };
  try {
    fx.unlock(input);
    fx.play("play");
    globalThis.AudioContext = class {
      state = "suspended";
      resume() { return Promise.reject(Error("locked")); }
    };
    fx.unlock(input);
    fx.play("lamp");
    assert.equal(fx.ready(), false);
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    delete globalThis.AudioContext;
  }
});

test("trusted unlock, independent 120 ms cooldown, focus, sleep, mute and 220 ms envelopes", (t) => {
  let state = prefs, time = 0;
  t.mock.method(performance, "now", () => time);
  const ends = [], peaks = [];
  globalThis.AudioContext = class {
    state = "running";
    currentTime = 0;
    createOscillator() {
      return { frequency: {}, connect() {}, start() {}, stop(at) { ends.push(at); } };
    }
    createGain() {
      return { connect() {}, gain: {
        setValueAtTime() {}, exponentialRampToValueAtTime() {},
        linearRampToValueAtTime(value) { if (value) peaks.push(value); },
      } };
    }
  };
  try {
    const fx = createSfx(() => state);
    fx.unlock({ isTrusted: false });
    fx.play("pat");
    assert.equal(fx.ready(), false);
    fx.unlock(input);
    assert.equal(fx.ready(), true);
    for (const guard of [{ enabled: false }, { focus: true }, { sleeping: true }, { volume: 0 }]) {
      state = { ...prefs, ...guard };
      fx.play("note");
    }
    assert.equal(ends.length, 0);
    state = prefs;
    for (const [id, count] of Object.entries({ pat: 2, play: 3, note: 3, lamp: 2, place: 2, focus_done: 4, flock: 2 })) {
      const before = ends.length;
      fx.play(id);
      assert.equal(ends.length, before + count);
    }
    time = 119;
    fx.play("pat");
    assert.equal(ends.length, 18);
    time = 120;
    fx.play("pat");
    assert.equal(ends.length, 20);
    assert.ok(ends.every((at) => at > 0 && at <= 0.220));
    assert.equal(peaks[0], prefs.volume * .13);
  } finally {
    delete globalThis.AudioContext;
  }
});
