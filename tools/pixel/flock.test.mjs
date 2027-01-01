import test from "node:test";
import assert from "node:assert/strict";
import { pets } from "../../src/systems/animation/animations.ts";
import { advanceFlock, companions, emptyFlock, roster, samplePair } from "../../src/systems/ecosystem/flock.ts";
import {
  activeDesktopPreset, allGuestsHome, buildDesktopPresetPatch, captureDesktopSnapshot,
} from "../../src/systems/ecosystem/presets.ts";

test("desktop presets match all six preferences exactly and return independent patches", () => {
  const expected = {
    lively: { roam: true, windowPerch: true, cursorReaction: true, multiPet: true, frequency: "often", growthNotes: true },
    gentle: { roam: true, windowPerch: true, cursorReaction: true, multiPet: false, frequency: "normal", growthNotes: true },
    quiet: { roam: false, windowPerch: false, cursorReaction: false, multiPet: false, frequency: "off", growthNotes: false },
  };
  for (const [id, state] of Object.entries(expected)) {
    const patch = buildDesktopPresetPatch(id);
    assert.deepEqual(patch, state);
    assert.equal(activeDesktopPreset({ ...patch, doubleTap: false, petsAtHome: ["cat"] }), id);
    for (const [key, value] of Object.entries(state)) {
      const changed = { ...state, [key]: key === "frequency" ? "rare" : !value };
      assert.equal(activeDesktopPreset(changed), null, id + " " + key);
    }
    patch.roam = !patch.roam;
    assert.deepEqual(buildDesktopPresetPatch(id), state);
  }
});

test("desktop undo restores custom behavior without rolling back other settings or guests", () => {
  const custom = { roam: false, windowPerch: true, cursorReaction: false, multiPet: true, frequency: "rare", growthNotes: true };
  const settings = { ...custom, doubleTap: false, petsAtHome: ["cat"] };
  const snapshot = captureDesktopSnapshot(settings);
  Object.assign(settings, buildDesktopPresetPatch("quiet"), { doubleTap: true, petsAtHome: [] });
  assert.deepEqual(snapshot, custom);
  assert.deepEqual({ ...settings, ...snapshot }, { ...custom, doubleTap: true, petsAtHome: [] });
});

test("sending everyone home excludes the lead and clears every selectable companion", () => {
  for (const main of [...pets, "custom"]) {
    const home = allGuestsHome(main, pets);
    assert.deepEqual(home, pets.filter(id => id !== main).slice(0, 4));
    assert.deepEqual(roster(main, true, home), []);
    assert.deepEqual(roster(main, true, []), home);
  }
  assert.deepEqual(allGuestsHome("cat", ["cat", "panda", "panda"]), ["panda"]);
});

const pet = (id, x, extra = {}) => ({
  id, x, y: 340, left: 20, right: 1100, surface: -1, energy: 0.8, facing: 1, action: "idle",
  busy: false, chat: false, dragging: false, sleeping: false, lively: false, focus: false, ...extra,
});
const team = [pet("puppy", 100), pet("chick", 260)];
const run = (members = team, night = false, roll = 0.5) =>
  advanceFlock(emptyFlock(), members, 0, night, roll);
const frames = (pair, t) => [pair.a, pair.b].map(m => samplePair(pair, m.id, t));

test("default off, whitelist, stable four companions, automatic swap and recall", () => {
  assert.deepEqual(roster("puppy", false, []), []);
  assert.deepEqual(companions("puppy", ["puppy", "custom", "cat", "cat"]), ["cat"]);
  for (const main of pets) {
    const others = roster(main, true, []);
    assert.equal(others.length, 4);
    assert.deepEqual(new Set([main, ...others]), new Set(pets));
    assert.equal(roster(main, true, [others[0]]).length, 3);
  }
  assert.equal(companions("custom", pets).length, 4);
});

test("both directions and every chase gap remain safe through the happy finish", () => {
  for (const x of [60, 770]) for (let distance = 48; distance <= 240; distance++) {
    const [p] = run([pet("puppy", x), pet("cat", x+distance)], false, 0.1).pairs;
    assert.equal(p.kind, "chase");
    assert.equal(p.direction, x === 60 ? 1 : -1);
    const duration = p.duration - 1100;
    assert.ok(duration >= 3000 && duration <= 5000);
    for (let t = 0; t < p.duration; t += 33) {
      const [a,b] = frames(p,t);
      assert.ok(a.x >= 20 && b.x <= 1100 && b.x - a.x >= 44);
      assert.equal(a.facing, b.facing);
      assert.equal(a.action, t < duration ? "walk" : "happy");
      assert.equal(a.action, b.action);
    }
  }
});

test("lively traits and species tip the same roll toward chase", () => {
  const meet = (id, lively) => run([pet(id,100,{lively}),pet("panda",300)]).pairs[0].kind;
  assert.equal(meet("cat",false),"play");
  assert.equal(meet("cat",true),"chase");
  for (const id of ["puppy","chick"]) assert.equal(meet(id,false),"chase");
});

test("play turns inward, stands still, shares one symbol and cycles three actions", () => {
  for (const gap of [48,54,72,150]) {
    const [p] = run([pet("cat",100),pet("panda",100+gap)]).pairs;
    assert.equal(p.kind,"play");
    for (const [t, action] of [[0,"wag_tail"],[1400,"bounce"],[2600,"happy"]]) {
      const [a,b] = frames(p,p.approach+t);
      assert.equal(b.x-a.x,72);
      assert.equal(a.heart,36);
      assert.equal(b.heart,undefined);
      assert.deepEqual([a.facing,b.facing],[1,-1]);
      assert.deepEqual([a.action,b.action],[action,action]);
    }
    assert.equal(samplePair(p,"puppy",2000),undefined);
  }
});

test("evening or either low energy member settles, stretches in turn and naps", () => {
  for (const [night, ea, eb] of [[true,1,1],[false,0.4,1],[false,1,0.39]]) {
    const [p] = run([pet("puppy",100,{energy:ea}),pet("chick",250,{energy:eb})],night).pairs;
    assert.equal(p.kind,"snuggle");
    const actions = t => frames(p,p.approach+t).map(f=>f.action);
    assert.deepEqual(actions(100),["stretch","idle"]);
    assert.deepEqual(actions(500),["stretch","stretch"]);
    assert.deepEqual(actions(1800),["sleep","stretch"]);
    const [a,b] = frames(p,p.approach+3000);
    assert.deepEqual([a.action,b.action],["sleep","sleep"]);
    assert.equal(b.x-a.x,50);
    assert.deepEqual(frames(p,p.duration),[undefined,undefined]);
  }
});

test("no off-band, occluded, busy, dragged, sleeping or chatting partner", () => {
  for (const flag of [{x:147},{x:341},{y:365},{surface:42},{left:120},{busy:true},
    {dragging:true},{sleeping:true},{chat:true}]) {
    assert.deepEqual(run([team[0],{...team[1],...flag}]).pairs,[]);
  }
  assert.equal(run([team[0], pet("cat",180,{busy:true}),team[1]]).pairs.length,0);
});

test("disjoint simultaneous pairs, uninterrupted third pet and global focus silence", () => {
  const members = [...team,pet("cat",720),pet("bunny",784),pet("panda",960)];
  const before = structuredClone(members);
  const state = run(members);
  assert.deepEqual(state.pairs.map(p=>p.kind),["chase","play"]);
  assert.deepEqual(members,before);
  const focused = members.map(m=>({...m,focus:m.id==="panda"}));
  assert.deepEqual(advanceFlock(state,focused,800,false,0).pairs,[]);
  assert.deepEqual(run(focused).pairs,[]);
  assert.deepEqual(advanceFlock(state,members,800,false,0,true).pairs,[]);
  assert.equal(state.pairs.length,2);
});

test("completion and interruption both cool down for twenty seconds", () => {
  const state = run();
  for (const end of [500, state.pairs[0].duration]) {
    const now = end === 500 ? [{...team[0],dragging:true},team[1]] : team;
    const done = advanceFlock(state,now,end,false,0);
    assert.equal(done.until,end+20000);
    assert.equal(advanceFlock(done,team,end+19999,false,0).pairs.length,0);
    assert.equal(advanceFlock(done,team,end+20000,false,0).pairs.length,1);
  }
});

test("simultaneous chases share the space between two groups", () => {
  const members = [pet("puppy",50),pet("cat",150),pet("chick",850),pet("bunny",980)];
  const {pairs} = run(members,false,0.7);
  assert.deepEqual(pairs.map(p=>p.kind),["chase","chase"]);
  for (let t=0;t<pairs[0].duration;t+=16) {
    const right = frames(pairs[0],t)[1].x;
    const left = frames(pairs[1],t)[0].x;
    assert.ok(left-right>=84);
  }
});
