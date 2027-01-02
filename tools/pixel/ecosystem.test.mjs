import test from "node:test";
import assert from "node:assert/strict";
import {
  Perch, below, exposed, leapArc, leapTarget, placement, sampleLeap, snap,
} from "../../src/systems/ecosystem/perch.ts";
import { attention, quiet } from "../../src/systems/ecosystem/cursor.ts";
import {
  buildDesktopPresetPatch, formatDesktopProfileText, formatDesktopSummary,
} from "../../src/systems/ecosystem/presets.ts";

test("desktop summaries and two-line profiles describe all three presets", () => {
  for (const [id, title, summary, details] of [
    ["lively", "元气满屋", "漫游开 · 爬窗开 · 指针反应开 · 多宠（5/5） · 动作活泼 · 纸条开",
      "漫游 开 · 爬窗 开 · 指针反应 开 · 同屏 多宠（5/5） · 动作频次 活泼 · 成长纸条 开"],
    ["gentle", "轻量相伴", "漫游开 · 爬窗开 · 指针反应开 · 独宠 · 动作适中 · 纸条开",
      "漫游 开 · 爬窗 开 · 指针反应 开 · 同屏 独宠 · 动作频次 适中 · 成长纸条 开"],
    ["quiet", "安静勿扰", "漫游关 · 爬窗关 · 指针反应关 · 独宠 · 动作关闭 · 纸条关",
      "漫游 关 · 爬窗 关 · 指针反应 关 · 同屏 独宠 · 动作频次 关闭 · 成长纸条 关"],
  ]) {
    const state = buildDesktopPresetPatch(id);
    assert.equal(formatDesktopSummary(state, 5), `${title} · ${summary}`);
    assert.equal(formatDesktopProfileText(state, 5), `Aeri 桌面互动配置（${title}）\n${details}`);
  }
});

test("custom desktop text only includes the public behavior fields and active count", () => {
  const state = {
    ...buildDesktopPresetPatch("lively"), roam: false, cursorReaction: false, frequency: "rare",
    petName: "私密昵称", path: "/private/avatar.png", petsAtHome: ["cat", "bunny"],
  };
  assert.equal(formatDesktopSummary(state, 3),
    "自定义 · 漫游关 · 爬窗开 · 指针反应关 · 多宠（3/5） · 动作安静 · 纸条开");
  assert.equal(formatDesktopProfileText(state, 3), "Aeri 桌面互动配置（自定义）\n" +
    "漫游 关 · 爬窗 开 · 指针反应 关 · 同屏 多宠（3/5） · 动作频次 安静 · 成长纸条 开");
});

test("desktop text clamps and truncates active counts, ignoring them in single-pet mode", () => {
  const multi = buildDesktopPresetPatch("lively");
  const solo = { ...multi, multiPet: false };
  for (const format of [formatDesktopSummary, formatDesktopProfileText]) {
    for (const [input, count] of [[-2, 1], [0, 1], [NaN, 1], [3.9, 3], [6, 5], [Infinity, 5]]) {
      assert.ok(format(multi, input).includes(`多宠（${count}/5）`));
      assert.equal(format(solo, input), format(solo, 1));
    }
    assert.match(format(solo, 1), /独宠/);
  }
});

const bounds = { left: 0, right: 960, top: 72, bottom: 800 };
const a = { id: 1, left: 50, right: 300, top: 320, bottom: 680 };
const b = { id: 2, left: 460, right: 780, top: 270, bottom: 590 };
const edge = { x: 284, y: 320 };

test("foreground slices can split, trim or hide a ledge but never cover from below", () => {
  const cover = { ...b, left: 130, right: 180 };
  assert.deepEqual(exposed(a, [cover, { ...a, right: 90 }, { ...a, top: 321 }]),
    [{ left: 90, right: 130 }, { left: 180, right: 300 }]);
  assert.deepEqual(exposed(a, [{ ...cover, bottom: 320 }]), [{ left: 50, right: 300 }]);
  assert.deepEqual(exposed(a, [a]), []);
});

test("28px inclusive snap, centred paws 16px from each end, nearest wins", () => {
  for (const x of [66, 284]) for (const y of [292, 348]) assert.equal(snap({ x, y }, [a]), a);
  for (const x of [65, 285]) assert.equal(snap({ x, y: 320 }, [a]), undefined);
  for (const y of [291, 349]) assert.equal(snap({ x: 66, y }, [a]), undefined);
  assert.equal(snap(edge, [{ ...a, top: 315 }, a]), a);
});

function advance(pet, ledges, n = 1, dx = 0, roll = 1, dir = 1) {
  for (let i = 0; i < n; i++) dir = pet.step(1000 / 30, ledges, bounds, 72, dir, dx, roll);
  return dir;
}

test("snap settles smoothly, sits, follows window origin instead of fragment start", () => {
  const pet = new Perch({ x: 200, y: 348 });
  pet.attach(a);
  advance(pet, [a]);
  assert.ok(pet.point.y > 320 && pet.point.y < 348);
  advance(pet, [a], 45);
  assert.deepEqual(pet.point, { x: 200, y: 320 });
  assert.equal(pet.pose, "perch_sit");
  const moved = { ...a, originLeft: 90, left: 174, top: 365 };
  advance(pet, [moved]);
  assert.ok(pet.point.x > 200 && pet.point.x < 240);
  advance(pet, [moved], 25);
  assert.deepEqual(pet.point, { x: 240, y: 365 });
});

test("occluded paws fall to nearest lower support then to work area when minimized", () => {
  const pet = new Perch(edge);
  pet.attach(a);
  const c = { ...b, left: 120, top: 560 };
  const d = { ...c, id: 3, top: 610 };
  const fragment = { ...a, right: 200 };
  assert.equal(below(edge, [d, c], bounds), c);
  advance(pet, [fragment, d, c]);
  assert.equal(pet.pose, "fall");
  assert.ok(pet.point.y < 560);
  advance(pet, [fragment, d, c], 30);
  assert.equal(pet.point.y, 560);
  advance(pet, [], 30);
  assert.equal(pet.point.y, bounds.bottom);
  assert.equal(pet.busy, false);
});

test("both endpoints turn, rare jumps charge, fly, cushion, land and cool down", () => {
  const pet = new Perch(edge);
  pet.attach(a);
  assert.equal(advance(pet, [a,b], 1, 3), -1);
  assert.equal(advance(pet, [a,b], 1, 320, 1, -1), 1);
  assert.equal(pet.point.x, 66);
  advance(pet, [a,b], 1, 320, 0);
  assert.equal(pet.pose, "charge");
  const poses = new Set();
  for (let n = 0; n < 28; n++) {
    advance(pet, [a,b]);
    poses.add(pet.pose);
  }
  assert.ok(poses.has("flight") && poses.has("land"));
  assert.deepEqual(pet.point, { x: 476, y: 270 });
  assert.equal(advance(pet, [a,b], 1, 1, 0, -1), 1);
  assert.equal(pet.flight, undefined);
});

test("reach limits, head clearance, intervening windows and leftward leaps", () => {
  const choose = (...targets) => leapTarget(a, edge, 1, [a, ...targets], bounds, 72);
  for (const gap of [35,36,320,321]) {
    assert.equal(!!choose({ ...b, left: 300 + gap }), gap === 36 || gap === 320);
  }
  for (const delta of [-181,-180,180,181]) {
    assert.equal(!!choose({ ...b, top: a.top + delta }), Math.abs(delta) === 180);
  }
  assert.ok(!choose(b, { id: 3, left: 344, right: 440, top: 100, bottom: 252 }));
  assert.ok(leapTarget(b, { x: 476, y: 270 }, -1, [a,b], bounds, 72));
  assert.ok(!leapTarget(a, edge, 1, [a,b], { ...bounds, top: 260 }, 72));
});

test("integer quadratic peaks 28–48px above the higher end even for steep drops", () => {
  for (const dy of [-180,0,180]) for (const dx of [68,352]) {
    const end = { x: edge.x + dx, y: edge.y + dy };
    const arc = leapArc(edge, end);
    const points = Array.from({length: arc.duration + 1}, (_, i) => sampleLeap(arc, i, bounds));
    assert.ok(arc.duration >= 480 && arc.duration <= 640);
    assert.deepEqual(points[0], edge);
    assert.deepEqual(points.at(-1), end);
    assert.ok(points.every(({x,y}) => Number.isInteger(x) && Number.isInteger(y)));
    const peak = Math.min(edge.y, end.y) - Math.min(...points.map(p => p.y));
    assert.ok(peak >= 28 && peak <= 48);
    assert.deepEqual(sampleLeap(arc, 700, { ...bounds, right: 300, bottom: 120 }), { x: 300, y: 120 });
  }
});

test("logical window clamp leaves an exact paw anchor near corners and on Retina", () => {
  const scene = { workArea: bounds, petRect: { width: 260, height: 280, scaleFactor: 2 } };
  const foot = { x: 130, y: 220 };
  for (const p of [{x:48,y:180},{x:914,y:800},{x:300,y:355}]) {
    const { x, y, offsetX, offsetY } = placement(p, scene, foot);
    assert.ok(x >= 0 && y >= 72 && x <= 700 && y <= 520);
    assert.deepEqual({x:x+foot.x+offsetX, y:y+foot.y+offsetY},p);
  }
});

const react = (pet, x, roll = 0.2, familiar = false, ms = 8000, blocked = false) =>
  attention(pet, familiar, {x,y:0}, 1, ms, 0, roll, blocked);

test("outer attention turns without chasing, near circle includes 68, cooldown includes 7999ms", () => {
  assert.equal(react("puppy", -141), undefined);
  assert.deepEqual(react("puppy", -140, 0.9), { direction: -1, action: undefined });
  assert.equal(react("puppy", -68, 0.9).action, "happy");
  assert.equal(react("puppy", -68, 0, false, 7999), undefined);
  assert.equal(react("puppy", -68, 0, false, 8000).action, "wag_tail");
});

test("personality weights distinguish familiar cats, shy rabbits, pandas and energetic chicks", () => {
  const count = (id, x, familiar, action) =>
    Array.from({length:100}, (_,i) => react(id,x,i/100,familiar).action).filter(a => a === action).length;
  assert.equal(count("cat",40,false,"curious_look"),100);
  assert.equal(count("cat",40,true,"wag_tail"),74);
  assert.equal(count("bunny",40,true,"curious_look"),100);
  assert.equal(count("chick",40,false,"bounce"),55);
  assert.ok(count("panda",100,false,"curious_look") < count("puppy",100,false,"wag_tail"));
});

test("drag, focus, sleep, chats, notes and reduced motion remain quiet", () => {
  const base = {state:"IDLE",focus:false,chat:false,note:false,reduced:false};
  assert.equal(quiet(base),false);
  for (const mode of [{state:"DRAGGED"},{state:"SLEEPING"},{state:"THINKING"},{state:"TALKING"},
    {focus:true},{chat:true},{note:true},{reduced:true}]) {
    assert.equal(react("chick",30,0,false,9000,quiet({...base,...mode})),undefined);
  }
});

test("only foreground obstructions count, including small windows without ledges", () => {
  const tiny = { id:3, left:360, right:405, top:220, bottom:280 };
  assert.ok(!leapTarget(a,edge,1,[a,b],bounds,72,[tiny,a,b]));
  assert.ok(leapTarget(a,edge,1,[a,b],bounds,72,[a,b,tiny]));
});

test("a minimized landing window cancels flight and cannot leave a hovering pet", () => {
  const pet = new Perch(edge);
  pet.attach(a);
  advance(pet,[a,b],1,4,0);
  advance(pet,[a,b],11);
  assert.equal(pet.pose,"flight");
  advance(pet,[],35);
  assert.equal(pet.busy,false);
  assert.equal(pet.point.y,bounds.bottom);
});
