import assert from "node:assert/strict";
import { test } from "node:test";
import { pets } from "../../src/systems/animation/animations.ts";
import {
  addTask, emptyTaskBoard, readTaskBoard, removeTask, sanitizeTaskText, taskCheer, toggleTask,
} from "../../src/systems/companion/tasks.ts";

const now = +new Date(2026, 11, 31, 23, 59, 59);
const empty = emptyTaskBoard(now);
const full = ["写信", "看书", "散步"].reduce((board, text) => addTask(board, text, now), empty);

test("desk task text removes controls and bidi overrides and cuts at 40 code points", () => {
  assert.equal(sanitizeTaskText(" \x00写\x7f信\r\n\n给\u061c\u200f\u202e\u2066你\u2069 "), "写信 给你");
  assert.equal(sanitizeTaskText("🌱".repeat(41)), "🌱".repeat(40));
  assert.equal(sanitizeTaskText("读".repeat(39) + " 一章"), "读".repeat(39));
});

test("desk tasks ignore blank or fourth entries and allow a replacement with the same clock", () => {
  assert.equal(addTask(empty, " \t\u202e ", now), empty);
  assert.equal(addTask(full, "第四件", now), full);
  assert.equal(full.items.length, 3);
  const removed = removeTask(full, full.items[1].id);
  assert.equal(removeTask(full, "unknown"), full);
  const replaced = addTask(removed, "  整理\n书桌 ", now);
  assert.deepEqual(replaced.items.map((t) => t.text), ["写信", "散步", "整理 书桌"]);
  assert.equal(new Set(replaced.items.map((t) => t.id)).size, 3);
  assert.deepEqual(readTaskBoard(JSON.stringify(replaced), now), replaced);
});

test("only transitions to checked cheer, including a recheck, and empty boards never count as done", () => {
  const [a, b, c] = full.items;
  const missing = toggleTask(empty, a.id);
  assert.deepEqual(missing, { board: empty, completedNow: false, allDone: false });
  const first = toggleTask(full, a.id);
  assert.ok(first.completedNow && !first.allDone);
  assert.equal(a.done, false);
  const last = toggleTask(toggleTask(first.board, b.id).board, c.id);
  assert.ok(last.completedNow && last.allDone);
  const undo = toggleTask(last.board, a.id);
  assert.ok(!undo.completedNow && !undo.allDone);
  assert.deepEqual(toggleTask(undo.board, a.id), last);
  assert.deepEqual(readTaskBoard(JSON.stringify(last.board), now), last.board);
});

test("desk tasks expire at local midnight and reject invalid boards as a whole", () => {
  const tomorrow = now + 1000;
  assert.deepEqual(readTaskBoard(JSON.stringify(full), tomorrow), emptyTaskBoard(tomorrow));
  const [item] = full.items;
  const badFields = [
    { id: "" }, { id: "a\u202e" }, { id: 2 }, { text: " " }, { text: 2 }, { text: "x".repeat(41) },
    { text: "未\n清洗" }, { done: 1 },
  ];
  const badItems = [
    {}, null, [...full.items, item], [item, item], [item, null],
    ...badFields.map((fields) => [item, { ...item, id: "other", ...fields }]),
  ];
  const invalid = badItems.map((items) => JSON.stringify({ day: full.day, items }));
  for (const raw of [null, "{", "null", "[]", '{"items":[]}', ...invalid]) {
    assert.deepEqual(readTaskBoard(raw, now), empty, raw);
  }
});

test("each companion and the custom avatar have distinct progress and completion cheers", () => {
  const lines = [...pets, undefined].flatMap((pet) => [1, 2, 3].map((n) => taskCheer(pet, n, 3)));
  assert.ok(lines.every((line) => line.trim()));
  assert.equal(new Set(lines).size, lines.length);
});
