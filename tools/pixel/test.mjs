import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PNG } from "pngjs";
import { pets, actions, cell, pickRandomAction, quickActions, sample, sequence } from "../../src/systems/animation/animations.ts";
import { paintPuppy, puppyPose, puppySize } from "../../src/systems/animation/puppy.ts";
import { start, play, advance, transition } from "../../src/systems/animation/controller.ts";
import { canTossToy, clampStageLanding, sampleToyArc, signatureToy } from "../../src/systems/companion/toy.ts";
import { keepsakes } from "../../src/systems/companion/wishes.ts";

test("the quick pose bar has eight distinct actions from the full preview list", () => {
  assert.equal(quickActions.length, 8);
  assert.equal(new Set(quickActions).size, quickActions.length);
  for (const id of quickActions) assert.ok(actions.includes(id));
});

test("random poses cover every other non-idle action and clamp invalid draws", () => {
  for (const current of actions) {
    const pool = actions.filter((id) => id !== "idle" && id !== current);
    for (const [i, id] of pool.entries()) {
      assert.equal(pickRandomAction(current, () => (i + 0.5) / pool.length), id);
    }
    for (const r of [0, 0.999999, 1, -1, NaN, Infinity, -Infinity]) {
      const pose = pickRandomAction(current, () => r);
      assert.ok(actions.includes(pose));
      assert.notEqual(pose, "idle");
      assert.notEqual(pose, current);
      assert.equal(pose, r === 1 || r === 0.999999 ? pool.at(-1) : pool[0]);
    }
  }
});

test("the original dog's face and ear region uses a single unscaled source for all poses", () => {
  const original = PNG.sync.read(readFileSync("src/assets/images/puppy.png"));
  assert.deepEqual([original.width, original.height], [494, 505]);
  const paws = Array.from({ length: 17 }, (_, i) =>
    PNG.sync.read(readFileSync("src/assets/sprites/walk/walk_" + i + ".png")),
  );
  for (const action of actions) {
    const { frames, limit } = sequence("puppy", action);
    let elapsed = 0;
    const poses = new Set();
    for (const frame of frames.keys()) {
      const pose = puppyPose(action, frame);
      const { x, y, baseline } = pose;
      assert.ok(y > 0 && baseline <= 720 && x > 0 && x + original.width < puppySize);
      assert.equal(sample("puppy", action, elapsed).frame, frame);
      elapsed += frames[frame];
      const calls = [];
      const ctx = {
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        fillRect() {},
        drawImage(source, ...rect) {
          if (source === original) calls.push(rect);
        },
      };
      paintPuppy(ctx, original, action === "walk" ? paws[frame] : undefined, action, frame);
      if (action === "idle" && frame === 0) assert.deepEqual(calls, [[0, 0]]);
      else
        assert.ok(
          calls.some(
            ([sx, sy, w, h, dx, dy, dw, dh]) =>
              sx <= 120 &&
              sy === 0 &&
              w + sx >= 481 &&
              h >= 316 &&
              dx === sx &&
              dy === sy &&
              w === dw &&
              h === dh,
          ),
          action + " frame " + frame,
        );
      poses.add(JSON.stringify(pose));
    }
    assert.ok(poses.size >= 4, action + " should animate");
    if (action !== "idle")
      assert.deepEqual(advance({ ...start(), ...play(start(), action) }, "puppy", limit), start());
  }
});

for (const pet of pets) {
  if (pet === "puppy") continue;
  const sheet = PNG.sync.read(readFileSync("src/assets/motion/" + pet + ".png"));
  test(pet + " — every frame is visible, distinct from empty space and plays at its scheduled time", () => {
    assert.equal(sheet.height, cell * actions.length);
    for (const [row, action] of actions.entries()) {
      const { frames, duration, limit } = sequence(pet, action);
      const distinct = new Set(),
        ground = [];
      let elapsed = 0;
      for (const [index, time] of frames.entries()) {
        assert.equal(sample(pet, action, elapsed).frame, index);
        assert.equal(sample(pet, action, elapsed + time - 1).frame, index);
        const tile = new PNG({ width: cell, height: cell });
        PNG.bitblt(sheet, tile, cell * index, cell * row, cell, cell, 0, 0);
        if (action === "idle" && index === 0) {
          const avatar = PNG.sync.read(readFileSync("src/assets/studio/" + pet + ".png"));
          const crop = new PNG({ width: 36, height: 36 });
          PNG.bitblt(tile, crop, 6, 9, 36, 36, 0, 0);
          assert.ok(avatar.data.equals(crop.data));
        }
        let bottom = 0;
        for (let i = 3; i < tile.data.length; i += 4) {
          if (!tile.data[i]) continue;
          const y = Math.floor(i / 4 / cell),
            x = Math.floor(i / 4) % cell;
          assert.ok(y > 0 && y <= 44 && x > 0 && x < cell - 1, [action, index, x, y].join(" "));
          bottom = y;
        }
        assert.ok(bottom > 0);
        ground.push(bottom);
        distinct.add(tile.data.toString("base64"));
        elapsed += time;
      }
      assert.ok(distinct.size >= 4, action + " should animate");
      assert.equal(sample(pet, action, duration).frame, 0);
      if (action === "bounce") {
        assert.equal(ground[0], 44);
        assert.equal(ground.at(-1), 44);
        assert.ok(Math.min(...ground) < 39);
      }
      if (action !== "idle") {
        const state = { ...start(), ...play(start(), action) };
        assert.equal(sample(pet, action, limit - 1).finished, false);
        assert.deepEqual(advance(state, pet, limit), start());
      }
    }
  });
}

test("drag interrupts a jump immediately and blocks outside actions", () => {
  const jump = { ...start("bounce"), currentFrameIndex: 4, animationElapsed: 320 };
  const dragged = { ...jump, ...transition(jump, "DRAGGED") };
  assert.deepEqual(dragged, start("idle", "DRAGGED"));
  assert.deepEqual(play(dragged, "excited"), {});
  assert.deepEqual(transition(dragged, "THINKING"), {});
  assert.deepEqual(transition(dragged, "IDLE"), start());
  assert.deepEqual(play(jump, "unknown"), {});
});

test("explicit commands survive stream notifications, automatic actions yield to chat", () => {
  const sleep = { ...start(), ...play(start(), "sleep") };
  assert.deepEqual(transition(sleep, "TALKING"), {});
  assert.deepEqual(advance(sleep, "cat", 10000), start());
  const think = { ...start(), ...transition(start("walk"), "THINKING") };
  assert.equal(think.currentClipName, "thinking");
  assert.deepEqual(play(think, "happy", true), {});
  assert.deepEqual(transition(think, "TALKING"), start("talking", "TALKING"));
  assert.deepEqual(advance(think, "bunny", 60000), start());
});

test("all 65 preview timelines schedule the next change at the end of the current frame", () => {
  for (const pet of pets) {
    for (const action of actions) {
      const { frames, duration } = sequence(pet, action);
      let start = 0;
      for (const [index, hold] of frames.entries()) {
        const tick = sample(pet, action, start + 0.25);
        assert.equal(tick.remaining, hold - 0.25);
        const boundary = start + 0.25 + tick.remaining;
        assert.equal(sample(pet, action, boundary).frame, (index + 1) % frames.length);
        start = boundary;
      }
      assert.equal(start, duration);
      assert.equal(sample(pet, action, duration).remaining, frames[0]);
    }
  }
});

test("each companion tosses a distinct, existing keepsake with its own catch and celebration", () => {
  const toys = pets.map(signatureToy);
  assert.deepEqual(toys.map(t => t.name), ["飞盘", "毛线球", "胡萝卜", "竹笋", "羽毛"]);
  assert.deepEqual(toys.map(t => t.style), ["glide", "roll", "hop", "tumble", "flutter"]);
  assert.deepEqual(toys.map(t => t.ms), [920, 980, 880, 1020, 1060]);
  for (const [i, toy] of toys.entries()) {
    assert.equal(keepsakes[pets[i]][toy.item], toy.name);
    assert.ok(actions.includes(toy.catchAction) && actions.includes(toy.celebrateAction));
  }
});

test("toy arcs clamp time, reach the target and keep integer pixels and bounded shadows", () => {
  for (const { style } of pets.map(signatureToy)) {
    const at = t => sampleToyArc(style, t, 57.2, 30.3, 184.8, 120);
    for (const t of [0, 0.25, 0.5, 0.85, 1]) {
      const frame = at(t);
      assert.ok(Number.isInteger(frame.x) && Number.isInteger(frame.y));
      assert.ok(Number.isFinite(frame.rotateDeg) && frame.scale > 0);
      assert.ok(frame.shadowScale >= 0.45 && frame.shadowScale <= 1);
      assert.equal(frame.landed, t === 1);
    }
    assert.deepEqual(at(-1), at(0));
    assert.deepEqual(at(2), at(1));
    assert.deepEqual([at(0).x, at(0).y, at(1).x, at(1).y, at(1).shadowScale], [57, 30, 185, 120, 1]);
  }
  const roll = t => sampleToyArc("roll", t, 0, 40, 100, 100);
  assert.deepEqual([0.45, 0.615, 0.78, 0.89, 1].map(t => roll(t).y), [100, 82, 100, 93, 100]);
  assert.deepEqual(clampStageLanding(-1, -1, 320, 132), { x: 58, y: 84 });
  assert.deepEqual(clampStageLanding(999, 999, 320, 132), { x: 262, y: 108 });
});

test("only an idle built-in pet with at least 25% energy outside focus can toss", () => {
  const ready = { pet: "puppy", energy: 0.25, state: "IDLE", focus: false };
  for (const pet of pets) assert.equal(canTossToy({ ...ready, pet }), true);
  for (const patch of [{ pet: undefined }, { pet: "custom" }, { state: "SLEEPING" }, { state: "DRAGGED" },
    { state: "TALKING" }, { energy: 0.2499 }, { focus: true }]) {
    assert.equal(canTossToy({ ...ready, ...patch }), false);
  }
});
