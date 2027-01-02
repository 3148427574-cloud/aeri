import { goals } from "../water/journal.ts";
import { pets, type Action, type Pet } from "../animation/animations.ts";
import type { EmotionState } from "../emotion/types";
import { species, type Growth } from "./growth.ts";
import { keepsakes, localDay } from "./wishes.ts";

export const minute = 60_000;
export const durations = [15, 25, 45] as const;
export const focusTags = ["study", "write", "code", "read"] as const;
export type FocusTag = (typeof focusTags)[number];
export const focusTagLabels: Record<FocusTag, string> = {
  study: "学习", write: "写作", code: "编码", read: "阅读",
};
export function isFocusTag(v: unknown): v is FocusTag {
  return focusTags.some((tag) => tag === v);
}
export type Focus = { pet: Pet; start: number; minutes: number; tag?: FocusTag };
export type Entry = { at: number } & (
  | { kind: "focus"; minutes: number; complete: boolean }
  | { kind: "water"; cups: number }
  | { kind: "stretch" }
  | { kind: "return"; days: number }
  | { kind: "invite"; item: number }
);
export type Diary = {
  seen?: number;
  bonus?: number;
  spokenAt?: number;
  reunionDay?: number;
  sessions: number;
  minutes: number;
  entries: Entry[];
  day?: number;
  signals: string[];
};
export const emptyDiary = (): Diary => ({ sessions: 0, minutes: 0, entries: [], signals: [] });

export function validateDiary(d: Diary) {
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (
    !Array.isArray(d?.signals) ||
    !d.signals.every((s) => typeof s === "string") ||
    d.signals.length > 5 ||
    !Array.isArray(d.entries) ||
    d.entries.length > 12 ||
    ![d.seen, d.day, d.bonus, d.spokenAt, d.reunionDay].every((n) => n === undefined || (count(n) && n <= 8.64e15)) ||
    !count(d.sessions) ||
    !count(d.minutes) ||
    !d.entries.every(
      (e) =>
        e &&
        Number.isSafeInteger(e.at) &&
        e.at > 0 &&
        e.at <= 8.64e15 &&
        (e.kind === "invite"
          ? [0, 1, 2].includes(e.item)
          : e.kind === "return"
            ? count(e.days)
            : e.kind === "water"
              ? goals.includes(e.cups)
              : e.kind === "stretch" || (e.kind === "focus" && count(e.minutes) && typeof e.complete === "boolean")),
    )
  )
    throw new Error("Unreadable presence history");
}

function entryBonus(e: Entry) {
  return e.kind === "focus" && e.complete ? 10 : e.kind === "return" && e.days >= 3 ? 12 : 0;
}
export function pastBonus(d: Diary) {
  return d.bonus ?? d.entries.reduce((n, e) => n + entryBonus(e), 0);
}
export function recordEntry(diary: Diary, event: Entry): Diary {
  // Lifetime earnings outlast the short list of recent entries.
  const bonus = pastBonus(diary) + entryBonus(event);
  const result = { ...diary, bonus, entries: [event, ...diary.entries].slice(0, 12) };
  if (event.kind === "focus") {
    result.sessions++;
    result.minutes += event.minutes;
  }
  return result;
}

export function focusFinishText(minutes: number, tag?: FocusTag) {
  return "陪你" + (tag ? focusTagLabels[tag] : "专注") + "了" + minutes + "分钟，松松肩吧。";
}

export type FocusWeekScope = "all" | Pet;
type FocusPetTotal = { pet: Pet; minutes: number; sessions: number };

function collectFocusWeek(diaries: Record<Pet, Diary>, now: number, scope: FocusWeekScope) {
  const end = new Date(now);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (6 - i));
    const today = i === 6;
    return {
      day: localDay(date.getTime()),
      label: today ? "今" : "日一二三四五六"[date.getDay()],
      minutes: 0, sessions: 0, today,
    };
  });
  const byDay = new Map(days.map((day) => [day.day, day]));
  const petTotals: FocusPetTotal[] = [];
  for (const pet of scope === "all" ? pets : [scope]) {
    let minutes = 0;
    let sessions = 0;
    for (const entry of diaries[pet].entries) {
      if (entry?.kind !== "focus" || !Number.isSafeInteger(entry.at) || entry.at <= 0 || entry.at > now) continue;
      if (!Number.isSafeInteger(entry.minutes) || entry.minutes < 0) continue;
      const day = byDay.get(localDay(entry.at));
      if (!day) continue;
      day.minutes += entry.minutes;
      day.sessions++;
      minutes += entry.minutes;
      sessions++;
    }
    if (minutes > 0) petTotals.push({ pet, minutes, sessions });
  }
  // Stable sort preserves pets order for ties, including the all-pet leader.
  petTotals.sort((a, b) => b.minutes - a.minutes);
  return { days, petTotals };
}

export function focusWeekPetTotals(diaries: Record<Pet, Diary>, now: number) {
  return collectFocusWeek(diaries, now, "all").petTotals;
}

function summarizeFocusWeek({ days, petTotals }: ReturnType<typeof collectFocusWeek>) {
  // Leave today open until the first session, so mornings keep yesterday's streak.
  let streak = 0;
  for (let i = days[6].sessions ? 6 : 5; i >= 0 && days[i].sessions; i--) streak++;
  return {
    days,
    totalMinutes: days.reduce((sum, day) => sum + day.minutes, 0),
    totalSessions: days.reduce((sum, day) => sum + day.sessions, 0),
    activeDays: days.filter((day) => day.sessions > 0).length,
    peakMinutes: Math.max(...days.map((day) => day.minutes)),
    streak,
    topPet: petTotals.length ? petTotals[0] : undefined,
  };
}

export function focusWeekSummary(diaries: Record<Pet, Diary>, now: number) {
  return summarizeFocusWeek(collectFocusWeek(diaries, now, "all"));
}

export function focusWeekSummaryForScope(diaries: Record<Pet, Diary>, now: number, scope: FocusWeekScope) {
  if (scope === "all") return focusWeekSummary(diaries, now);
  const week = summarizeFocusWeek(collectFocusWeek(diaries, now, scope));
  return { ...week, topPet: week.topPet ?? null };
}

export function todayFocusSummary(diaries: Record<Pet, Diary>, now: number) {
  const { minutes, sessions } = focusWeekSummary(diaries, now).days[6];
  return { minutes, sessions };
}

export function formatFocusWeekReport(week: ReturnType<typeof focusWeekSummaryForScope>, scope: FocusWeekScope = "all") {
  const title = scope === "all" ? "Aeri 近 7 天专注陪伴" : `Aeri 近 7 天专注周报（${species[scope]}）`;
  if (!week.totalSessions) {
    return [
      title,
      "近 7 天暂无专注记录，选个时长一起静静吧。",
      "满 3 分钟即会自动点亮手账节奏。",
    ].join("\n");
  }
  const streak = week.streak >= 2 ? ` · 连伴 ${week.streak} 天` : "";
  const stats = `共 ${week.totalMinutes} 分钟 · ${week.totalSessions} 次 · 活跃 ${week.activeDays} 天${streak}`;
  const todayMinutes = week.days[6]?.minutes ?? 0;
  const tail = todayMinutes > 0 ? `今日 ${todayMinutes} 分钟` : `单日最高 ${week.peakMinutes} 分钟`;
  const partner = scope === "all" && week.topPet
    ? `最常相伴：${species[week.topPet.pet]}（${week.topPet.minutes} 分钟） · ${tail}`
    : tail;
  return [title, stats, partner].join("\n");
}

export function focusEntry(focus: Focus, now: number): Entry | undefined {
  const minutes = Math.min(focus.minutes, Math.floor((now - focus.start) / minute));
  if (minutes < 3) return;
  const complete = minutes === focus.minutes;
  return { kind: "focus", at: complete ? focus.start + minutes * minute : now, minutes, complete };
}

export function countdown(focus: Focus, now: number) {
  const sec = Math.max(0, Math.ceil((focus.start + focus.minutes * minute - now) / 1000));
  return [Math.floor(sec / 60), sec % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

export function period(at: number) {
  const h = new Date(at).getHours();
  return h < 6 || h >= 22 ? "深夜" : h < 11 ? "早晨" : h < 18 ? "白天" : "傍晚";
}

// Count distinct local days, so a burst of taps cannot teach a whole routine.
export function familiarTime(g: Growth, now: number, rest = false) {
  const clock = (at: number) => {
    const date = new Date(at);
    return date.getHours() * 60 + date.getMinutes();
  };
  const days = new Set<number>();
  for (const event of g.recent) {
    const age = localDay(now) - localDay(event.at);
    if (age <= 0 || age > 30 || (rest && event.kind !== "sleep")) continue;
    const distance = Math.abs(clock(now) - clock(event.at));
    if (Math.min(distance, 1440 - distance) <= 60) days.add(age);
  }
  return days.size >= 3;
}

const reunions = {
  puppy: ["你来啦，尾巴先跟你打招呼。", "这几天，尾巴攒了好多劲。", "好久不见，来靠一靠吧。"],
  cat: ["你来了，窗边刚好晒暖了。", "这几天打盹，有点想你。", "好久不见，窗边还留着你的座。"],
  bunny: ["耳朵一动，就知道是你。", "回来啦，挨着我坐吧。", "好久不见，耳朵最先认出你。"],
  panda: ["见到你，先伸个懒腰。", "好几天没见，一起伸个懒腰？", "给你留着最软的角落。"],
  chick: ["啾，今天也一起呀。", "几天没见，给你跳两步。", "啾！好久不见，还是这里暖。"],
};
export type Signal = {
  tag: string;
  text: string;
  action: Action;
  item?: number;
  gesture?: "play" | "pat" | "sleep";
};

export function reunion(pet: Pet, last: number | undefined, now: number): Signal | undefined {
  if (!last || localDay(now) <= localDay(last)) return;
  const hours = (now - last) / (60 * minute);
  if (hours < 20) return;
  const band = hours >= 168 ? 2 : hours >= 72 ? 1 : 0;
  return {
    tag: "return",
    text: reunions[pet][band],
    action: period(now) === "深夜" ? "wag_tail" : (["curious_look", "happy", "excited"] as const)[band],
  };
}

const invitations = {
  puppy: ["叼来飞盘啦，玩一会儿？", "骨头收好啦，摸摸我？", "铃铛一响，就想挨着你。"],
  cat: ["毛线球滚过来啦，陪我扑一下？", "小鱼干分你一半，摸摸我？", "暖垫晒热了，陪我眯一会儿？"],
  bunny: ["抱着胡萝卜，想听你夸夸我。", "蒲公英飞啦，一起追？", "蝴蝶结歪了，帮我顺顺毛？"],
  panda: ["分你半根竹笋，摸摸我的头？", "饭团捏好了，过来靠一靠。", "竹枕凉凉的，陪我歇会儿？"],
  chick: ["叼来颗瓜子，陪我蹦两下？", "羽毛飘起来啦，来接住它？", "蛋壳帽戴好啦，摸摸我？"],
};

export function invitation(pet: Pet, item: number): Signal {
  const name: string = keepsakes[pet][item];
  const gesture = ["暖垫", "竹枕"].includes(name)
    ? "sleep"
    : ["飞盘", "毛线球", "蒲公英", "瓜子", "羽毛"].includes(name)
      ? "play"
      : "pat";
  return { tag: "gift", item, gesture, text: invitations[pet][item], action: "curious_look" };
}

const greetings = {
  早晨: "早呀，一起伸个懒腰？",
  白天: "忙里偷闲，来靠一靠。",
  傍晚: "天色慢慢软下来了，歇歇肩膀吧。",
  深夜: "夜深了，我在这儿安静陪你。",
};

export function suggest(
  pet: Pet,
  g: Growth,
  diary: Diary,
  mood: EmotionState,
  now: number,
  last: number,
): Signal | undefined {
  const day = localDay(now);
  if (now - last < 18 * minute || (diary.day ?? 0) > day) return;
  const sent = diary.day === day ? diary.signals : [];
  if (sent.length >= 5) return;
  const when = period(now);
  const night = when === "深夜";
  if (mood.energy <= 0.3 && !sent.includes("tired"))
    return { tag: "tired", text: "眼皮打架啦，想眯一小会儿。", action: "stretch" };
  if (!night && mood.joy >= 0.75 && !sent.includes("joy"))
    return { tag: "joy", text: "心里甜甜的，再挨近一点。", action: "happy" };
  const familiar = familiarTime(g, now);
  if (!sent.includes(when) && (familiar || night || when === "早晨")) {
    return {
      tag: when,
      text: familiarTime(g, now, true)
        ? "平时这会儿，你常哄我睡觉呢。"
        : familiar
          ? "又是这个时候，真喜欢陪着你。"
          : greetings[when],
      action: "stretch",
    };
  }
  if (night) return;
  const unlocked = [0, 1, 2].filter((i) => g.wish?.counts[i]);
  const invites = sent.filter((s) => s === "gift").length;
  if (
    when !== "早晨" &&
    mood.energy > 0.3 &&
    unlocked.length &&
    invites < 2 &&
    sent[sent.length - 1] !== "gift"
  )
    return invitation(pet, unlocked[(day + invites) % unlocked.length]);
  if (g.points >= 6 && !sent.includes("memory")) {
    const focus = diary.entries.find((e) => e.kind === "focus" && e.at <= now);
    const past = g.recent.find((m) => localDay(m.at) < day);
    const text =
      focus?.kind === "focus"
        ? "还记得一起专注的那" + focus.minutes + "分钟吗？"
        : past &&
          {
            play: "还记得上次一起蹦蹦跳跳吗？",
            pat: "还记得你摸我头时的温度。",
            sleep: "上次你陪我睡的那一觉，真香。",
            wake: "还记得上次你轻轻叫醒我。",
            chat: "还记得上次我们聊天的时候。",
          }[past.kind];
    if (text) return { tag: "memory", text, action: "wag_tail" };
  }
  if (!sent.includes(when)) return { tag: when, text: greetings[when], action: "curious_look" };
}
