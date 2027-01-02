import type { Pet } from "../animation/animations";
import type { PetState } from "../animation/controller";
import { localDay } from "../companion/wishes.ts";

export const waterKey = "aeri_water_v1";
export const goals = [4, 6, 8, 10];
export const intervals = [900, 1800, 2700, 3600, 5400, 7200];
export const stretchIntervals = [1800, 2700, 3600, 5400];
export const waterDefaults = {
  enabled: true, intervalSeconds: 1800, baselineDistance: 12, distanceThreshold: 4,
  stretchEnabled: false, stretchIntervalSeconds: 2700,
};

export function waterPreferences(saved?: Partial<typeof waterDefaults>) {
  const cfg = { ...waterDefaults, ...saved };
  // Retire the old 20-second developer option without losing calibration.
  if (!intervals.includes(cfg.intervalSeconds)) cfg.intervalSeconds = waterDefaults.intervalSeconds;
  if (!stretchIntervals.includes(cfg.stretchIntervalSeconds)) cfg.stretchIntervalSeconds = 2700;
  return cfg;
}

export type Health = "drink" | "stretch";
export type Journal = {
  day: string;
  dailyGoal: number;
  history: Record<string, number>;
  reached: Record<string, number>; // Goal when first reached, independent of later edits.
  stretchToday: number;
  lastDrinkCredit?: string;
  lastStretchCredit?: string;
  bonus: number; // Lifetime shared stars outlast the seven-day window.
};

// localDay encodes the local calendar as an ordinal, including 23/25 hour days.
const dateKey = (ordinal: number) => new Date(ordinal * 86400000).toISOString().slice(0, 10);
export const todayKey = (at = Date.now()) => dateKey(localDay(at));
export function week(day: string) {
  const end = Date.parse(day) / 86400000;
  return Array.from({ length: 7 }, (_, i) => dateKey(end + i - 6));
}

export function hydrationProgress(count: number, dailyGoal: number) {
  const safeGoal = Math.max(1, Math.floor(Number.isFinite(dailyGoal) ? dailyGoal : 1));
  const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  const remaining = Math.max(0, safeGoal - safeCount);
  const reached = safeCount >= safeGoal;
  return {
    percent: Math.min(100, Math.round((safeCount / safeGoal) * 100)),
    remaining,
    reached,
    label: reached ? "今日已达标 · +6 暖星" : `还差 ${remaining} 杯达标 · +6 暖星`,
  };
}

export function hydrationSummary(journal: Journal) {
  const days = week(journal.day);
  const weekTotal = days.reduce((total, day) => total + (journal.history[day] ?? 0), 0);
  const weekAverage = Math.round((weekTotal / 7) * 10) / 10;
  const reachedDays = days.filter(day => journal.reached[day]).length;
  // Give today until midnight to continue yesterday's streak.
  const end = days.length - (journal.reached[journal.day] ? 1 : 2);
  let streak = 0;
  for (let i = end; i >= 0 && journal.reached[days[i]]; i--) streak++;
  return { weekTotal, weekAverage, reachedDays, streak };
}

export function rollJournal(saved?: Journal, at = Date.now()): Journal {
  const day = todayKey(at);
  if (saved?.day === day) return saved;
  const days = week(day);
  const recent = (values?: Record<string, number>) =>
    Object.fromEntries(Object.entries(values ?? {}).filter(([key]) => days.includes(key)));
  return {
    day, dailyGoal: saved?.dailyGoal ?? 8, stretchToday: 0,
    history: recent(saved?.history), reached: recent(saved?.reached), bonus: saved?.bonus ?? 0,
    lastDrinkCredit: saved?.lastDrinkCredit,
    lastStretchCredit: saved?.lastStretchCredit,
  };
}

function validDay(day: string) {
  return typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

const fields = ["day", "dailyGoal", "history", "reached", "stretchToday", "bonus", "lastDrinkCredit", "lastStretchCredit"];
export function validJournal(value: unknown): value is Journal {
  const j = value as Journal;
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
  const map = (v: unknown) => v && typeof v === "object" && !Array.isArray(v);
  if (
    !map(j) || Object.keys(j).some(k => !fields.includes(k)) ||
    !validDay(j.day) || !goals.includes(j.dailyGoal) || !count(j.stretchToday) || !count(j.bonus) ||
    (j.lastDrinkCredit !== undefined && !validDay(j.lastDrinkCredit)) ||
    (j.lastStretchCredit !== undefined && !validDay(j.lastStretchCredit)) ||
    !map(j.history) || !map(j.reached)
  ) return false;
  const days = week(j.day);
  return Object.entries(j.history).every(([day, n]) => days.includes(day) && count(n)) &&
    Object.entries(j.reached).every(([day, n]) => days.includes(day) && goals.includes(n) && j.history[day] >= n);
}

// Store credit and its daily guard in the same write, shared across all pets.
export function checkIn(before: Journal, action: Health | number, at = Date.now()) {
  const j = rollJournal(before, at);
  const { day } = j;
  if (action === "stretch") {
    // Rewinding the local clock must not re-open an already paid date.
    const first = !j.stretchToday && day > (j.lastStretchCredit ?? "");
    return {
      ...j, stretchToday: j.stretchToday + 1,
      lastStretchCredit: first ? day : j.lastStretchCredit,
      bonus: j.bonus + (first ? 2 : 0),
    };
  }
  if (typeof action === "number" && !goals.includes(action)) return j;
  const dailyGoal = typeof action === "number" ? action : j.dailyGoal;
  const cups = (j.history[day] ?? 0) + Number(action === "drink");
  const met = cups >= dailyGoal && !j.reached[day];
  const first = met && day > (j.lastDrinkCredit ?? "");
  return {
    ...j, dailyGoal, history: { ...j.history, [day]: cups },
    lastDrinkCredit: first ? day : j.lastDrinkCredit,
    reached: met ? { ...j.reached, [day]: dailyGoal } : j.reached,
    bonus: j.bonus + (first ? 6 : 0),
  };
}

export function undoDrink(before: Journal, at = Date.now()): Journal {
  const j = rollJournal(before, at);
  const { day } = j;
  const cups = j.history[day] ?? 0;
  if (cups <= 0) return j;
  const reached = { ...j.reached };
  if (reached[day] && cups - 1 < reached[day]) delete reached[day];
  // Stars may already have been spent. Keep both the credit and its daily guard.
  return { ...j, history: { ...j.history, [day]: cups - 1 }, reached };
}

export const reminders: Record<Health, Record<Pet, string>> = {
  drink: {
    puppy: "汪！喝口水，我陪你歇会儿。",
    cat: "水杯在等你呢，喝一口再忙。",
    bunny: "嗓子干不干？喝点温水吧。",
    panda: "慢慢来，先喝杯水润润喉。",
    chick: "啾！补水时间到，咕嘟一口！",
  },
  stretch: {
    puppy: "我伸前爪，你也伸个懒腰吧！",
    cat: "喵，跟我一起把腰伸长点。",
    bunny: "竖起耳朵，陪我看看远处吧。",
    panda: "松松肩，看看远处的竹子吧。",
    chick: "啾！展展小翅膀，眨眨眼！",
  },
};

const tips: Record<Pet | "custom", { sipping: string; halfway: string; met: string; extra: string }> = {
  puppy: {
    sipping: "汪，喝一口水，再陪你走一小段。",
    halfway: "喝到一半啦，给你摇摇尾巴！",
    met: "今天喝够啦，来碰个爪！",
    extra: "汪，水杯先放一放，陪我歇会儿吧。",
  },
  cat: {
    sipping: "喵，小口喝水，我陪你晒太阳。",
    halfway: "喝到一半啦，给你踩踩奶。",
    met: "今天达标啦，奖励你摸摸下巴。",
    extra: "喵，先歇会儿，渴了再慢慢喝。",
  },
  bunny: {
    sipping: "小口小口喝，像我嚼嫩叶一样。",
    halfway: "蹦过一半啦，接着慢慢来。",
    met: "今天喝够啦，耳朵都开心得竖起来了。",
    extra: "水杯歇一歇，陪我听听风吧。",
  },
  panda: {
    sipping: "我嚼一口竹笋，你抿一口水。",
    halfway: "喝到一半啦，咱们慢悠悠地来。",
    met: "今天达标啦，来竹荫下歇歇吧。",
    extra: "靠着竹子歇歇，渴了再慢慢喝。",
  },
  chick: {
    sipping: "啾，咕嘟一小口，嗓子润润的。",
    halfway: "过半啦，啾啾两声给你加油！",
    met: "啾！今天喝够啦，为你拍拍翅膀。",
    extra: "啾，先缓一缓，水留着慢慢喝。",
  },
  custom: {
    sipping: "有空抿一口，按自己的节奏来。",
    halfway: "已经过半啦，慢慢来就好。",
    met: "今天达标啦，照顾好自己的感觉真好。",
    extra: "喝得挺多啦，歇一歇，渴了再喝。",
  },
};

export function hydrationTip(pet: Pet | undefined, cups: number, goal: number, stretchToday: number): string {
  const lines = tips[pet ?? "custom"];
  if (!cups) return pet ? reminders.drink[pet] : "把水杯放在手边，想喝时就抿一口吧。";
  if (cups >= goal + 2) return lines.extra;
  if (cups >= goal) return lines.met;
  if (cups >= 2 && !stretchToday) return pet ? reminders.stretch[pet] : "起身伸个懒腰，放松一下肩膀吧。";
  return cups >= goal / 2 ? lines.halfway : lines.sipping;
}

export function formatHydrationWeekReport(journal: Journal): string {
  const { weekTotal, weekAverage, reachedDays, streak } = hydrationSummary(journal);
  const todayCups = journal.history[journal.day] ?? 0;
  const todayGoal = journal.reached[journal.day] ?? journal.dailyGoal;
  const title = `Aeri 近 7 天饮水打卡（${journal.day}）`;
  const summaryLine = weekTotal === 0
    ? `近 7 天暂无饮水记录，每日目标 ${journal.dailyGoal} 杯。`
    : `本周 ${weekTotal} 杯 · 日均 ${weekAverage.toFixed(1)} 杯 · 达标 ${reachedDays} 天${streak >= 2 ? ` · 连击 ${streak} 天` : ""}`;
  const todayLine = `今日 ${todayCups}/${todayGoal} 杯${journal.reached[journal.day] ? "（已达标）" : ""} · 伸懒腰 ${journal.stretchToday} 次`;
  return [title, summaryLine, todayLine].join("\n");
}

export function allowHealth(state: PetState, focus: boolean, chat: boolean, occupied: boolean) {
  return state === "IDLE" && !focus && !chat && !occupied;
}
