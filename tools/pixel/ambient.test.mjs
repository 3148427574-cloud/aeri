import test from "node:test";
import assert from "node:assert/strict";
import {
  ambientDefaults, ambientLabels, createAmbient, resolveAmbientScene,
} from "../../src/systems/audio/ambient.ts";
import { backupVersions, exportBackup, parseBackup, restoreBackup } from "../../src/systems/release/backup.ts";
import { appVersion } from "../../src/systems/release/version.ts";

test("ambient scene matrix covers 48 mode, season and daylight combinations", () => {
  const scenes = {
    spring: ["breeze", "breeze"], summer: ["rain", "crickets"],
    autumn: ["breeze", "breeze"], winter: ["hearth", "hearth"],
  };
  assert.deepEqual(Object.keys(ambientLabels), ["off", "auto", "breeze", "rain", "hearth", "crickets"]);
  for (const [season, pair] of Object.entries(scenes)) {
    for (const night of [false, true]) {
      for (const mode of Object.keys(ambientLabels)) {
        const expected = mode === "off" ? null : mode === "auto" ? pair[+night] : mode;
        assert.equal(resolveAmbientScene(mode, season, night), expected);
      }
    }
  }
});

const input = { isTrusted: true };
const state = {
  ...ambientDefaults, ambientMode: "auto", season: "spring", night: false,
  focus: false, sleeping: false, preview: false,
};

function device(t) {
  const contexts = [];
  globalThis.AudioContext = class {
    state = "running";
    sampleRate = 12000;
    currentTime = 0;
    destination = {};
    nodes = new Set();
    constructor() { contexts.push(this); }
    async close() { this.state = "closed"; }
    node() {
      const all = this.nodes;
      const node = {
        connect(next) { this.next = next; return next; },
        disconnect() { all.delete(this); },
      };
      all.add(node);
      return node;
    }
    createGain() {
      const gain = {
        ramps: [], values: [],
        cancelScheduledValues(at) { this.cancelAt = at; },
        setValueAtTime(value, at) { this.values.push([value, at]); },
        linearRampToValueAtTime(value, at) { this.ramps.push([value, at]); },
      };
      return Object.assign(this.node(), { gain });
    }
    createIIRFilter() { return this.node(); }
    createBiquadFilter() { return Object.assign(this.node(), { frequency: {}, Q: {} }); }
    createBuffer(_, count, rate) {
      const samples = new Float32Array(count);
      return { duration: count / rate, getChannelData: () => samples };
    }
    createBufferSource() {
      return Object.assign(this.node(), {
        start(at) { this.started = at; },
        stop(at) { this.end = at; },
      });
    }
    createOscillator() { return Object.assign(this.createBufferSource(), { frequency: {} }); }
    outputs() { return [...this.nodes].filter((n) => n.next === this.destination).map((n) => n.gain); }
    advance(time) {
      this.currentTime = time;
      for (const n of [...this.nodes]) if (n.end <= time) n.onended?.();
    }
  };
  const prefs = { ...state };
  const player = createAmbient(() => prefs);
  t.after(() => {
    player.dispose();
    delete globalThis.AudioContext;
  });
  function update(change) { Object.assign(prefs, change); player.sync(); }
  return { contexts, player, update };
}

test("trusted gesture, focus, mid-ramp volume, zero volume and sleep gate one soft output", (t) => {
  const { contexts, player, update } = device(t);
  player.unlock({ isTrusted: false });
  player.sync();
  assert.equal(contexts.length, 0);
  player.unlock(input);
  const [ctx] = contexts;
  assert.equal(ctx.nodes.size, 0);
  update({ focus: true });
  player.unlock(input);
  assert.equal(contexts.length, 1);
  const [master] = ctx.outputs();
  assert.deepEqual(master.ramps, [[.18 * .35, .35]]);
  ctx.advance(.175);
  update({ ambientVolume: 1 });
  assert.deepEqual(master.values.at(-1), [.18 * .35 / 2, .175]);
  assert.deepEqual(master.ramps.at(-1), [.18, .175 + .35]);
  ctx.advance(1);
  update({ focus: false });
  assert.deepEqual(master.ramps.at(-1), [0, 1.35]);
  ctx.advance(1.34);
  assert.equal(ctx.outputs().length, 1);
  ctx.advance(1.35);
  assert.equal(ctx.nodes.size, 0);
  for (const [start, end] of [
    [{ preview: true }, { preview: false }],
    [{ ambientFocusOnly: false }, { sleeping: true }],
    [{ sleeping: false }, { ambientVolume: 0 }],
    [{ ambientVolume: .5 }, { ambientMode: "off" }],
  ]) {
    update(start);
    assert.equal(ctx.outputs().length, 1);
    update(end);
    ctx.advance(ctx.currentTime + .36);
    assert.equal(ctx.nodes.size, 0);
  }
});

test("season changes crossfade, release every source and do not restart on unchanged input", (t) => {
  const { contexts, player, update } = device(t);
  update({ focus: true });
  player.unlock(input);
  const [ctx] = contexts;
  const cutoff = () => [...ctx.nodes].find((n) => n.type === "lowpass").frequency.value;
  const spring = cutoff();
  for (const change of [{ season: "autumn" }, { season: "summer" }, { night: true }, { season: "winter" }]) {
    ctx.advance(ctx.currentTime + 1);
    const old = [...ctx.nodes];
    update(change);
    player.sync();
    const outputs = ctx.outputs();
    assert.equal(outputs.length, 2);
    assert.deepEqual(outputs[0].ramps.at(-1), [0, ctx.currentTime + .35]);
    assert.deepEqual(outputs[1].ramps[0], [.18 * .35, ctx.currentTime + .35]);
    ctx.advance(ctx.currentTime + .36);
    assert.ok(old.every((node) => !ctx.nodes.has(node)));
    if (change.season === "autumn") assert.ok(cutoff() < spring);
  }
  update({ ambientMode: "rain" });
  update({ ambientMode: "breeze" });
  player.dispose();
  assert.equal(ctx.nodes.size, 0);
  assert.equal(ctx.state, "closed");
});

test("missing device, blocked resume and partial graph failures stay silent and recover on trusted input", async (t) => {
  const { player, contexts, update } = device(t);
  const Device = globalThis.AudioContext;
  delete globalThis.AudioContext;
  player.unlock(input);
  globalThis.AudioContext = class { constructor() { throw Error("device unavailable"); } };
  player.unlock(input);
  let calls = 0;
  globalThis.AudioContext = class extends Device {
    state = "suspended";
    async resume() {
      if (++calls === 1) throw Error("blocked");
      this.state = "running";
    }
  };
  update({ focus: true });
  player.unlock(input);
  await new Promise((resolve) => setImmediate(resolve));
  const [ctx] = contexts;
  player.unlock({ isTrusted: false });
  assert.equal(calls, 1);
  assert.equal(ctx.nodes.size, 0);
  ctx.createBuffer = () => { throw Error("unavailable"); };
  player.unlock(input);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(ctx.nodes.size, 0);
  delete ctx.createBuffer;
  player.unlock(input);
  assert.equal(ctx.outputs().length, 1);
});

const key = "aeri_audio_settings";
const saved = { ambientMode: "hearth", ambientVolume: .8, ambientFocusOnly: false, sfxEnabled: true };
function disk() {
  const data = new Map([[key, JSON.stringify({ version: 0, state: saved })]]);
  return {
    data, getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k),
    audio: () => JSON.parse(data.get(key)).state,
  };
}

for (const version of backupVersions) {
  test(version + " audio preview and restore, with or without an audio record", () => {
    const db = disk();
    const target = version === appVersion ? "current" : version;
    const backup = parseBackup(exportBackup(db, "", target));
    assert.equal(backup.appVersion, version);
    const expected = version === "2.0.0" ? {} : version === "2.1.0" ? { sfxEnabled: true } : saved;
    assert.deepEqual(backup.data[key].state, expected);
    backup.data[key].state.volume = .4;
    restoreBackup(db, backup);
    assert.deepEqual(db.audio(), { ...ambientDefaults, ...expected, volume: .4 });
    const upgraded = parseBackup(exportBackup(db));
    assert.equal(upgraded.appVersion, "2.7.0");
    assert.deepEqual(upgraded.data[key].state, db.audio());
    assert.deepEqual(parseBackup(exportBackup(db, "", target)).data, backup.data);
    delete backup.data[key];
    restoreBackup(db, backup);
    assert.deepEqual(db.audio(), ambientDefaults);
    assert.deepEqual(parseBackup(exportBackup(db)).data[key].state, ambientDefaults);
  });
}

test("ambient preferences round-trip, invalid data never touches storage", () => {
  const db = disk();
  const backup = parseBackup(exportBackup(db));
  db.data.clear();
  assert.deepEqual(parseBackup(exportBackup(db)).data[key].state, ambientDefaults);
  restoreBackup(db, backup);
  assert.deepEqual(db.audio(), saved);
  const before = new Map(db.data);
  for (const bad of [
    { ambientMode: "fog" }, { ambientMode: "constructor" }, { ambientMode: 1 },
    { ambientFocusOnly: 1 }, { ambientFocusOnly: "true" },
    ...[-.1, 1.1, NaN, Infinity, "0", null].map((ambientVolume) => ({ ambientVolume })),
  ]) {
    backup.data[key].state = { ...saved, ...bad };
    assert.throws(() => restoreBackup(db, backup), /未更改/);
    assert.deepEqual(db.data, before);
  }
});
