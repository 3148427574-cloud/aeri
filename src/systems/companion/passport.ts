import { pets, type Pet } from "../animation/animations.ts";
import { dateLabel, redact } from "../markdown.ts";
import { balance, familyEarnings, journalData, type Decor, type FamilyJournals } from "./decor.ts";
import { companion, personality, species, stages } from "./growth.ts";
import { readLayout } from "./room.ts";
import { keepsakes } from "./wishes.ts";

export const passportCardSpec = { width: 960, height: 560 } as const;

export function passportFilename(now = new Date()): string {
  return `aeri-family-${dateLabel(now)}.png`;
}

export function cleanPassportOwner(userName: string, apiKey = ""): string {
  const clean = redact(userName, apiKey.trim())
    .replace(/(?:[a-z]:)?[\\/]+(?:users|home)[\\/].*/gi, "【已隐藏】")
    .replace(/(?:bearer\b|sk[-_])\s*\S*/gi, "【已隐藏】")
    .replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(clean);
  if (!chars.length) return "主人";
  return chars.length > 14 ? chars.slice(0, 13).join("") + "…" : chars.join("");
}

export const birthdayDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export function isBirthday(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{2}-\d{2}$/.test(v)) return false;
  const [month, day] = v.split("-").map(Number);
  return day >= 1 && day <= birthdayDays[month - 1];
}

export function isBirthdayToday(birthday: string | undefined, now: Date): boolean {
  return daysUntilBirthday(birthday, now) === 0;
}

export function daysUntilBirthday(birthday: string | undefined, now: Date): number | null {
  if (!isBirthday(birthday)) return null;
  const [month, day] = birthday.split("-").map(Number);
  const year = now.getFullYear();
  // Compare local calendar dates as UTC day numbers, even across 23/25-hour days.
  const today = Date.UTC(year, now.getMonth(), now.getDate()) / 86400000;
  function occurrence(y: number) {
    const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    const date = birthday === "02-29" && !leap ? 28 : day;
    return Date.UTC(y, month - 1, date) / 86400000;
  }
  const thisYear = occurrence(year);
  return (thisYear < today ? occurrence(year + 1) : thisYear) - today;
}

const greetings: Record<Pet, string> = {
  puppy: "你许愿，我摇尾巴加油！",
  cat: "今天破例，最暖的窗台归你。",
  bunny: "悄悄把一朵小花放在你手心。",
  panda: "来竹荫下，慢慢吃块蛋糕吧。",
  chick: "啾！蜡烛上也有小太阳呀！",
};

export function birthdayGreeting(pet: Pet, userName: string): string {
  const chars = Array.from(userName.replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, "").trim());
  const name = chars.length > 8 ? chars.slice(0, 7).join("") + "…" : chars.join("") || "主人";
  return `${name}，生日快乐！${greetings[pet]}`;
}

export function readCelebratedYear(raw: string | null): number | null {
  return raw && /^[1-9]\d{3}$/.test(raw) ? Number(raw) : null;
}

type PassportInput = FamilyJournals & { activeAvatar: string; decor: Decor };

export function buildFamilyPassport(input: PassportInput) {
  const { activeAvatar, growths, diaries, decor } = input;
  const members = pets.map((pet) => {
    const growth = journalData(growths[pet]);
    const { rank, title, trait } = personality(pet, growth);
    return {
      pet,
      species: species[pet],
      stageLabel: stages[rank],
      persona: `${title} · ${trait}`,
      days: growth.days,
      points: growth.points,
      keepsakesCount: growth.wish?.counts.filter((count) => count > 0).length ?? 0,
      focusMinutes: journalData(diaries[pet]).minutes,
      wearing: decor.wearing?.[pet],
      active: activeAvatar === pet,
    };
  });
  const totals = {
    totalPoints: members.reduce((sum, m) => sum + m.points, 0),
    totalFocusMinutes: members.reduce((sum, m) => sum + m.focusMinutes, 0),
    totalKeepsakes: members.reduce((sum, m) => sum + m.keepsakesCount, 0),
    totalFurniture: decor.owned.length,
    availableStars: balance(decor, familyEarnings(input)),
  };
  return { members, totals };
}

export function buildFamilyMilestones(totals: ReturnType<typeof buildFamilyPassport>["totals"]) {
  const items = [
    { id: "first-bond", title: "初遇相伴", current: totals.totalPoints, target: 10, unit: "成长点" },
    { id: "focus-hour", title: "静心一小时", current: totals.totalFocusMinutes, target: 60, unit: "分钟" },
    { id: "keepsake-shelf", title: "纪念物收藏家", current: totals.totalKeepsakes, target: 5, unit: "件" },
    { id: "cozy-home", title: "温馨小屋主", current: totals.totalFurniture, target: 5, unit: "件家具" },
    { id: "warm-family", title: "五宠满堂彩", current: totals.totalPoints, target: 300, unit: "成长点" },
  ].map((item) => ({ ...item, unlocked: item.current >= item.target }));
  return { items, unlockedCount: items.filter((item) => item.unlocked).length, totalCount: items.length };
}

export type KeepsakeFilter = "all" | "collected" | "locked";
export const placementLabels = { 0: "墙架", 1: "垫旁", 2: "矮柜", "-1": "已收起" } as const;
const itemIndices = [0, 1, 2] as const;

export function buildKeepsakeAlbum({ growths, layouts, activeAvatar }: {
  growths: FamilyJournals["growths"];
  layouts?: Partial<Record<Pet, unknown>>;
  activeAvatar: string;
}) {
  let totalEarned = 0;
  const groups = pets.map((pet) => {
    const journal = growths[pet];
    const counts = journal && journalData(journal)?.wish?.counts;
    const layout = readLayout(layouts?.[pet]);
    const items = itemIndices.map((index) => {
      const value = Array.isArray(counts) ? counts[index] : 0;
      const count = Number.isSafeInteger(value) && value > 0 ? value : 0;
      totalEarned += count;
      const unlocked = count > 0;
      const slot = layout[index] as -1 | 0 | 1 | 2;
      return {
        index, name: keepsakes[pet][index], count, unlocked, slot,
        placementLabel: unlocked ? placementLabels[slot] : "完成今日心愿解锁",
      };
    });
    const collected = items.filter((item) => item.unlocked).length;
    return { pet, species: species[pet], active: activeAvatar === pet, collected, items };
  });
  const total = groups.length * itemIndices.length;
  const collected = groups.reduce((sum, group) => sum + group.collected, 0);
  const completePets = groups.filter((group) => group.collected === itemIndices.length).length;
  return { groups, collected, total, locked: total - collected, totalEarned, completePets };
}

export function filterKeepsakeAlbum(groups: ReturnType<typeof buildKeepsakeAlbum>["groups"], filter: KeepsakeFilter) {
  if (filter === "all") return groups;
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.unlocked === (filter === "collected")) }))
    .filter((group) => group.items.length > 0);
}

export type MilestoneFilter = "all" | "unlocked" | "pending";

export function filterFamilyMilestones(
  items: ReturnType<typeof buildFamilyMilestones>["items"],
  filter: MilestoneFilter,
) {
  if (filter === "all") return items;
  return items.filter((item) => item.unlocked === (filter === "unlocked"));
}

export function suggestedPetName(petAvatar: string, currentName: string): string | null {
  const pet = companion(petAvatar);
  if (!pet) return null;
  const canonical = species[pet];
  return currentName.trim() === canonical ? null : canonical;
}

export function formatFamilyPassportText(passport: ReturnType<typeof buildFamilyPassport>): string {
  const { members, totals } = passport;
  const { unlockedCount, totalCount } = buildFamilyMilestones(totals);
  const roster = members.map((m) => `${m.species}(${m.stageLabel}·${m.keepsakesCount}/3)`).join(" / ");
  return [
    "Aeri 五宠陪伴档案",
    `成长点 ${totals.totalPoints} · 专注 ${totals.totalFocusMinutes} 分钟 · 纪念物 ${totals.totalKeepsakes}/${members.length * 3} · 暖星 ${totals.availableStars}`,
    `陪伴里程碑：${unlockedCount}/${totalCount} 已达成`,
    `五宠：${roster}`,
  ].join("\n");
}
