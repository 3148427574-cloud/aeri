import type { Pet } from "../animation/animations";
import { localDay } from "./wishes.ts";

export const MAX_DAILY_TASKS = 3;
export const MAX_TASK_LEN = 40;
export const TASKS_STORAGE_KEY = "aeri_desk_tasks_v1";
export const TASKS_UPDATED_EVENT = "aeri-tasks-updated";

export type DeskTask = { id: string; text: string; done: boolean };
export type DeskTaskBoard = { day: number; items: DeskTask[] };
export type RemovedDeskTask = { task: DeskTask; index: number };

export function sanitizeTaskText(raw: string): string {
  const clean = raw
    .replace(/[\r\n\u0085\u2028\u2029]+/g, " ")
    .replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}\u200b\u206a-\u206f\ufeff]/gu, "")
    .trim();
  return Array.from(clean).slice(0, MAX_TASK_LEN).join("").trimEnd();
}

export function fortuneTaskStatus(board: DeskTaskBoard, rawText: string): "ready" | "exists" | "full" {
  const text = sanitizeTaskText(rawText);
  if (!text || board.items.some((task) => task.text === text)) return "exists";
  return board.items.length >= MAX_DAILY_TASKS ? "full" : "ready";
}

export function emptyTaskBoard(now: number): DeskTaskBoard {
  return { day: localDay(now), items: [] };
}

export function readTaskBoard(raw: string | null, now: number): DeskTaskBoard {
  const board = emptyTaskBoard(now);
  if (!raw) return board;
  try {
    const data = JSON.parse(raw);
    if (data?.day !== board.day || !Array.isArray(data.items) || data.items.length > MAX_DAILY_TASKS)
      return board;
    const items: DeskTask[] = [];
    for (const item of data.items) {
      if (
        typeof item?.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(item.id) ||
        items.some((task) => task.id === item.id) ||
        typeof item.text !== "string" || !item.text || sanitizeTaskText(item.text) !== item.text ||
        typeof item.done !== "boolean"
      ) return board;
      items.push({ id: item.id, text: item.text, done: item.done });
    }
    return { day: board.day, items };
  } catch {
    return board;
  }
}

export function addTask(
  board: DeskTaskBoard,
  rawText: string,
  now: number,
  reservedIds?: string | readonly string[],
): DeskTaskBoard {
  const text = sanitizeTaskText(rawText);
  if (!text || board.items.length >= MAX_DAILY_TASKS) return board;
  const reserved = typeof reservedIds === "string" ? [reservedIds] : (reservedIds ?? []);
  // A fixed clock must not reuse the ID of a task still available for undo.
  let suffix = 0;
  const prefix = now.toString(36) + "-";
  while (reserved.includes(prefix + suffix) || board.items.some((item) => item.id === prefix + suffix)) suffix++;
  const task = { id: prefix + suffix, text, done: false };
  return { ...board, items: [...board.items, task] };
}

export function toggleTask(board: DeskTaskBoard, id: string) {
  const task = board.items.find((item) => item.id === id);
  const items = task
    ? board.items.map((item) => item === task ? { ...item, done: !item.done } : item)
    : board.items;
  return {
    board: task ? { ...board, items } : board,
    completedNow: task?.done === false,
    allDone: items.length > 0 && items.every((item) => item.done),
  };
}

export function removeTask(board: DeskTaskBoard, id: string): DeskTaskBoard {
  const items = board.items.filter((item) => item.id !== id);
  return items.length === board.items.length ? board : { ...board, items };
}

export function clearCompletedTasks(board: DeskTaskBoard): {
  board: DeskTaskBoard;
  removed: RemovedDeskTask[];
} {
  const removed: RemovedDeskTask[] = [];
  const items: DeskTask[] = [];
  board.items.forEach((task, index) => {
    if (task.done) removed.push({ task, index });
    else items.push(task);
  });
  if (!removed.length) return { board, removed };
  return { board: { ...board, items }, removed };
}

const petStarters: Record<Pet | "custom", string> = {
  puppy: "散步或伸展 10 分钟",
  cat: "整理桌面小角落",
  bunny: "喝杯温水歇歇眼睛",
  panda: "专注推进一件核心事",
  chick: "写下今天最重要的小目标",
  custom: "专注推进一件核心事",
};
const commonStarters = ["补水并舒展肩颈", "完成一段 25 分钟专注", "清理一个未读收件箱", "早点休息不熬夜"];

export function availableTaskStarters(board: DeskTaskBoard, pet?: Pet): string[] {
  if (board.items.length >= MAX_DAILY_TASKS) return [];
  const suggestions = new Set([petStarters[pet ?? "custom"], ...commonStarters]);
  for (const item of board.items) suggestions.delete(item.text);
  return [...suggestions].slice(0, 3);
}

export function restoreTask(board: DeskTaskBoard, task: DeskTask, index: number): DeskTaskBoard {
  if (board.items.length >= MAX_DAILY_TASKS || board.items.some((item) => item.id === task.id) ||
      !task.text || sanitizeTaskText(task.text) !== task.text) return board;
  const items = [...board.items];
  items.splice(Math.max(0, Math.min(index, items.length)), 0, task);
  return { ...board, items };
}

export function restoreTasks(board: DeskTaskBoard, removed: readonly RemovedDeskTask[]): DeskTaskBoard {
  if (!removed.length) return board;
  let next = board;
  for (const entry of [...removed].sort((a, b) => a.index - b.index)) {
    next = restoreTask(next, entry.task, entry.index);
  }
  return next;
}

const cheers: Record<Pet | "custom", [string, string, string]> = {
  puppy: ["汪！这一勾，我用尾巴画给你看！", "又一件！尾巴摇得停不下来啦。", "汪！全做完啦，出门遛一圈？"],
  cat: ["喵，做得不错。爪印盖这里。", "又划掉一件，赏你摸摸下巴。", "全勾好啦，窗台给你留了半边。"],
  bunny: ["耳朵竖起来啦，你做到了！", "又往前蹦了一小步，真好呀。", "都完成啦，送你一捧蒲公英。"],
  panda: ["啃下一节啦，慢慢来就好。", "又一节！这口竹笋格外甜。", "都搞定啦，竹枕分你靠一靠。"],
  chick: ["啾！为你扑扑小翅膀！", "又一件，啾啾！给你两声喝彩。", "全做完啦，啾！送你一颗小太阳。"],
  custom: ["你做到了，真好。", "又完成一件，替你开心。", "都完成了，安心歇一会儿吧。"],
};

export function taskCheer(pet: Pet | undefined, doneCount: number, totalCount: number): string {
  const lines = cheers[pet ?? "custom"];
  return lines[doneCount > 0 && doneCount === totalCount ? 2 : doneCount > 1 ? 1 : 0];
}

export function formatDeskTasksText(board: DeskTaskBoard, pet?: Pet): string {
  if (!board.items.length) {
    return `今日三件小事（0/${MAX_DAILY_TASKS}）\n还没有添加小事。`;
  }
  const done = board.items.filter((item) => item.done).length;
  const lines = [
    `今日三件小事（${done}/${board.items.length}）`,
    ...board.items.map((item) => `- [${item.done ? "x" : " "}] ${item.text}`),
  ];
  if (done === board.items.length) lines.push(taskCheer(pet, done, board.items.length));
  return lines.join("\n");
}
