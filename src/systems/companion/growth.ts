import { isWish, type Wish } from "./wishes.ts";
import { makeNote, reasons, type Note } from "./notes.ts";
import { pets, type Action, type Pet } from "../animation/animations.ts";
import { createDefaultEmotion, decayEmotion } from "../emotion/engine.ts";
import type { EmotionState } from "../emotion/types";

export const species = { puppy: "小边牧", cat: "橘子猫", bunny: "雪团兔", panda: "小熊猫", chick: "小黄鸡" };
export function companion(id: string) {
  return pets.find((p) => p === id);
}
export const kinds = ["pat", "play", "sleep", "wake", "chat"] as const;
export type Kind = (typeof kinds)[number];
export const labels = { pat: "摸摸", play: "逗玩", sleep: "哄睡", wake: "叫醒", chat: "聊天" };
export const traits = ["黏人", "活泼", "慵懒"] as const;
type Scores = [number, number, number];
const seeds: Record<Pet, { name: string; values: Scores; habit: Action }> = {
  puppy: { name: "机灵", values: [45, 40, 15], habit: "wag_tail" },
  cat: { name: "傲娇", values: [26, 26, 48], habit: "stretch" },
  bunny: { name: "慢热", values: [38, 29, 33], habit: "happy" },
  panda: { name: "悠闲", values: [27, 17, 56], habit: "sleep" },
  chick: { name: "好奇", values: [25, 58, 17], habit: "curious_look" },
};
const lessons: Record<Kind, Scores> = {
  pat: [85, 10, 5],
  play: [10, 85, 5],
  sleep: [10, 5, 85],
  wake: [25, 60, 15],
  chat: [65, 25, 10],
};
export const stages = ["初识", "熟稔", "默契"];
export const thresholds = [0, 6, 24];
export const stage = (points: number) => (points >= thresholds[2] ? 2 : points >= thresholds[1] ? 1 : 0);
export const cooldown = 30_000;
export type Moment = { kind: Kind; at: number };
export type Growth = {
  version: 1;
  counts: Record<Kind, number>;
  days: number;
  points: number;
  first: number;
  lastCredit: Partial<Record<Kind, number>>;
  scores: Scores;
  recent: Moment[];
  notes?: Note[];
  wish?: Wish;
  mood?: { value: EmotionState; at: number };
};

export function newGrowth(pet: Pet): Growth {
  return {
    version: 1,
    counts: { pat: 0, play: 0, sleep: 0, wake: 0, chat: 0 },
    days: 0,
    points: 0,
    first: 0,
    lastCredit: {},
    scores: [...seeds[pet].values],
    recent: [],
  };
}

export function personality(pet: Pet, g: Growth) {
  const rank = stage(g.points);
  const lead = g.scores.indexOf(Math.max(...g.scores));
  const title = rank === 0 ? seeds[pet].name : ["贴心跟班", "元气玩伴", "午睡搭子"][lead];
  return { rank, lead, title, seed: seeds[pet].name, trait: traits[lead] };
}

export function restoredMood(g?: Growth, now = Date.now()) {
  return g?.mood ? decayEmotion(g.mood.value, Math.max(0, now - g.mood.at)) : createDefaultEmotion();
}

// Preserve every accepted interaction. Only spaced repetitions shape long-term habits.
export function grow(old: Growth, kind: Kind, at: number, mood?: EmotionState): Growth {
  const last = old.lastCredit[kind];
  const credit = last === undefined || at - last >= cooldown || at < last;
  const previous = old.recent[0];
  const newDay = !previous || new Date(previous.at).toDateString() !== new Date(at).toDateString();
  const next: Growth = {
    ...old,
    first: old.first || at,
    days: old.days + Number(newDay),
    recent: [{ kind, at }, ...old.recent].slice(0, 24),
    counts: { ...old.counts, [kind]: old.counts[kind] + 1 },
    ...(mood ? { mood: { value: mood, at } } : {}),
  };
  if (credit) {
    next.points++;
    next.lastCredit = { ...old.lastCredit, [kind]: at };
    // Mature personalities change more slowly, but new habits can always overtake old ones.
    const rate = 1 / Math.min(24, 8 + old.points);
    next.scores = old.scores.map((v, i) => v + (lessons[kind][i] - v) * rate) as Scores;
  }
  const note = makeNote(old, next, stage(next.points), stage(next.points) > stage(old.points));
  if (note) {
    const notes = [note, ...(old.notes ?? [])];
    // The first greeting and both milestones stay even when ordinary notes rotate out.
    next.notes = notes.filter(
      (n, i) => i < 12 || n.reason === "初见" || n.reason === "熟稔" || n.reason === "默契",
    );
  }
  return next;
}

export function habitWeight(pet: Pet, g: Growth, action: Action) {
  const [cuddle, active, calm] = g.scores;
  const rank = stage(g.points);
  let scale = seeds[pet].habit === action ? 1.35 : 1;
  if (pet === "cat" && action === "wag_tail") scale *= rank ? 1.6 : 0.5;
  if (pet === "puppy" && rank === 2 && (action === "bounce" || action === "wag_tail")) scale *= 1.6;
  if (pet === "bunny" && action === "wag_tail" && cuddle > 50) scale *= 1.6;
  const affinity =
    action === "happy" || action === "wag_tail"
      ? cuddle
      : ["excited", "bounce", "walk"].includes(action)
        ? active
        : action === "stretch" || action === "sleep"
          ? calm
          : undefined;
  return affinity === undefined ? scale : scale * (0.5 + affinity / 55);
}

const validNumber = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
const integer = (n: unknown) => validNumber(n) && Number.isSafeInteger(n);
const time = (n: unknown) => integer(n) && Number(n) <= 8.64e15;
export function isGrowth(g: Growth): boolean {
  return (
    g?.version === 1 &&
    integer(g.points) &&
    integer(g.days) &&
    time(g.first) &&
    !!g.counts &&
    !!g.lastCredit &&
    kinds.every((k) => integer(g.counts[k]) && (g.lastCredit[k] === undefined || time(g.lastCredit[k]))) &&
    Array.isArray(g.scores) &&
    g.scores.length === 3 &&
    g.scores.every((v) => validNumber(v) && v <= 100) &&
    Array.isArray(g.recent) &&
    g.recent.length <= 24 &&
    g.recent.every((m) => kinds.includes(m?.kind) && time(m.at)) &&
    (g.wish === undefined || isWish(g.wish)) &&
    (g.notes === undefined ||
      (Array.isArray(g.notes) &&
        g.notes.length <= 15 &&
        g.notes.every(
          (n) => reasons.includes(n?.reason) && time(n.at) && integer(n.days) && [0, 1, 2].includes(n.lead),
        ))) &&
    (g.mood === undefined ||
      (!!g.mood?.value &&
        time(g.mood.at) &&
        Object.keys(g.mood.value).length === 6 &&
        Object.keys(createDefaultEmotion()).every((k) => {
          const v = g.mood!.value[k as keyof EmotionState];
          return validNumber(v) && v <= 1;
        })))
  );
}
