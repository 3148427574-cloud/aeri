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

export function allowHealth(state: PetState, focus: boolean, chat: boolean, occupied: boolean) {
  return state === "IDLE" && !focus && !chat && !occupied;
}
