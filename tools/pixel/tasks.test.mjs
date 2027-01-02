import assert from "node:assert/strict";
import { test } from "node:test";
import { pets } from "../../src/systems/animation/animations.ts";
import { drawDailyFortune } from "../../src/systems/companion/fortune.ts";
import {
  MAX_TASK_LEN, addTask, availableTaskStarters, clearCompletedTasks, emptyTaskBoard, formatDeskTasksText,
  fortuneTaskStatus, readTaskBoard, removeTask, restoreTask, restoreTasks,
  sanitizeTaskText, taskCheer, toggleTask,
} from "../../src/systems/companion/tasks.ts";

const now = +new Date(2026, 11, 31, 23, 59, 59);
const empty = emptyTaskBoard(now);
const full = ["写信", "看书", "散步"].reduce((board, text) => addTask(board, text, now), empty);

test("fortune task status checks clean text and prioritizes existing entries over capacity", () => {
  const one = addTask(empty, "整理 书桌", now);
  assert.equal(fortuneTaskStatus(empty, "整理 书桌"), "ready");
  assert.equal(fortuneTaskStatus(one, "  整理\r\n书桌  "), "exists");
  assert.equal(fortuneTaskStatus(one, "整理书桌"), "ready");
  assert.equal(fortuneTaskStatus(empty, " \n\u200b "), "exists");
  assert.equal(fortuneTaskStatus(full, "整理 书桌"), "full");
  assert.equal(fortuneTaskStatus(full, " 看书 "), "exists");
  assert.equal(fortuneTaskStatus(toggleTask(full, full.items[0].id).board, "写信"), "exists");
});

test("all twelve daily fortune suggestions fit a desk task without truncation", () => {
  const suggestions = new Set();
  for (let day = 1; day <= 365; day++) {
    suggestions.add(drawDailyFortune("puppy", +new Date(2027, 0, day, 12)).goodFor);
  }
  assert.equal(suggestions.size, 12);
  for (const text of suggestions) {
    assert.ok(text.length > 0 && Array.from(text).length <= MAX_TASK_LEN);
    assert.equal(sanitizeTaskText(text), text);
  }
});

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

test("task starters lead with the companion's suggestion and replenish without exact repeats", () => {
  const first = {
    puppy: "散步或伸展 10 分钟", cat: "整理桌面小角落", bunny: "喝杯温水歇歇眼睛",
    panda: "专注推进一件核心事", chick: "写下今天最重要的小目标", custom: "专注推进一件核心事",
  };
  const common = ["补水并舒展肩颈", "完成一段 25 分钟专注", "清理一个未读收件箱", "早点休息不熬夜"];
  for (const pet of [...pets, undefined]) {
    const lead = first[pet ?? "custom"];
    const one = addTask(empty, lead, now);
    const two = addTask(one, common[0], now);
    const checked = toggleTask(two, two.items[0].id).board;
    assert.deepEqual(availableTaskStarters(empty, pet), [lead, ...common.slice(0, 2)]);
    assert.deepEqual(availableTaskStarters(one, pet), common.slice(0, 3));
    assert.deepEqual(availableTaskStarters(checked, pet), common.slice(1));
    assert.equal(availableTaskStarters(addTask(empty, lead + "！", now), pet)[0], lead);
    assert.deepEqual(availableTaskStarters(full, pet), []);
    for (const text of [lead, ...common]) {
      assert.ok(text.length > 0 && text.length <= 14);
      assert.equal(sanitizeTaskText(text), text);
    }
  }
});

test("restoring a task preserves its checkmark and clamps the insertion index without mutating the list", () => {
  const checked = toggleTask(full, full.items[1].id).board;
  const [a, b, c] = checked.items;
  const removed = removeTask(checked, b.id);
  assert.deepEqual(restoreTask(removed, b, 1), checked);
  assert.deepEqual(restoreTask(removed, b, -1).items, [b, a, c]);
  assert.deepEqual(restoreTask(removed, b, 99).items, [a, c, b]);
  assert.deepEqual(removed.items, [a, c]);
});

test("restoring rejects full boards, duplicate IDs and unclean or empty task text", () => {
  const [a, b] = full.items;
  const removed = removeTask(full, b.id);
  assert.equal(restoreTask(full, { ...b, id: "new" }, 0), full);
  assert.equal(restoreTask(removed, { ...b, id: a.id }, 0), removed);
  for (const text of ["", " 看书", "读\n诗", "书".repeat(41)]) {
    assert.equal(restoreTask(removed, { ...b, text }, 0), removed);
  }
});

test("a same-millisecond addition leaves the deleted ID available for undo", () => {
  const [a, b] = full.items;
  const one = { ...empty, items: [a] };
  const added = addTask(one, "收拾书桌", now, b.id);
  assert.notEqual(added.items[1].id, b.id);
  assert.deepEqual(restoreTask(added, b, 1).items, [a, b, added.items[1]]);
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

test("formatDeskTasksText builds a clean Markdown checklist with completion cheer", () => {
  assert.equal(formatDeskTasksText(empty, "puppy"), "今日三件小事（0/3）\n还没有添加小事。");
  const partial = toggleTask(addTask(addTask(empty, "写完周报", now), "喝杯温水", now), addTask(empty, "写完周报", now).items[0].id).board;
  assert.deepEqual(formatDeskTasksText(partial, "cat").split("\n"), [
    "今日三件小事（1/2）",
    "- [x] 写完周报",
    "- [ ] 喝杯温水",
  ]);
  const allDone = full.items.reduce((b, item) => toggleTask(b, item.id).board, full);
  assert.deepEqual(formatDeskTasksText(allDone, "puppy").split("\n"), [
    "今日三件小事（3/3）",
    "- [x] 写信",
    "- [x] 看书",
    "- [x] 散步",
    taskCheer("puppy", 3, 3),
  ]);
});

test("clearCompletedTasks removes only checked items and restoreTasks puts them back in original order", () => {
  assert.deepEqual(clearCompletedTasks(full), { board: full, removed: [] });
  const twoDone = toggleTask(toggleTask(full, full.items[0].id).board, full.items[2].id).board;
  const cleared = clearCompletedTasks(twoDone);
  assert.deepEqual(cleared.board.items.map((t) => t.text), ["看书"]);
  assert.deepEqual(cleared.removed.map((r) => [r.index, r.task.text]), [[0, "写信"], [2, "散步"]]);
  assert.deepEqual(restoreTasks(cleared.board, cleared.removed), twoDone);

  // Adding a new task with reserved IDs prevents ID reuse and caps restoration at MAX_DAILY_TASKS.
  const added = addTask(cleared.board, "泡茶", now, cleared.removed.map((r) => r.task.id));
  assert.ok(!cleared.removed.some((r) => r.task.id === added.items[1].id));
  const partialRestore = restoreTasks(added, cleared.removed);
  assert.equal(partialRestore.items.length, 3);
  assert.deepEqual(partialRestore.items.map((t) => t.text), ["写信", "看书", "泡茶"]);
});
