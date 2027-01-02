import { petId, type Pet } from "../animation/animations.ts";
import { todayKey, week } from "../water/journal.ts";
import type { Accessory } from "./accessories";
import { resolveSeason, seasons, type Season } from "./decor.ts";
import { personality, species, stages, type Growth } from "./growth.ts";
import type { Diary } from "./presence";
import { localDay } from "./wishes.ts";

export type PostcardTheme = "auto" | "cream" | "sakura" | "starry";
type PaperTheme = Exclude<PostcardTheme, "auto">;
export const postcardThemes = [
  { id: "auto", label: "跟随昼夜" },
  { id: "cream", label: "奶油手账" },
  { id: "sakura", label: "樱花和纸" },
  { id: "starry", label: "星夜绒蓝" },
] as const satisfies readonly { id: PostcardTheme; label: string }[];

type Palette = {
  paper: string; line: string; ink: string; soft: string; seal: string; tint: string; sealText?: string;
};
export const postcardPalettes: Record<PaperTheme, Palette> = {
  cream: {
    paper: "#fdf8f0", line: "#e8dcc8", ink: "#493631", soft: "#795f52", seal: "#b64c42", tint: "#fae8d9",
  },
  sakura: {
    paper: "#fff5f7", line: "#f0d4dc", ink: "#4d2e3a", soft: "#845d6d", seal: "#c74b6c", tint: "#fde2ea",
    // The decorative seal needs darker lettering for 4.5:1 contrast on both pink backgrounds.
    sealText: "#b43759",
  },
  starry: {
    paper: "#232136", line: "#3b3759", ink: "#fff3df", soft: "#c9bfd9", seal: "#ffa995", tint: "#422f43",
  },
};

export function resolvePostcardTheme(theme: PostcardTheme, night: boolean): PaperTheme {
  if (theme === "auto") return night ? "starry" : "cream";
  return theme;
}

export const postcardQuoteLimit = 36;
export function sanitizePostcardQuote(raw: string): string {
  const line = raw.replace(/[\r\n\u0085\u2028\u2029]+/gu, " ").replace(/[\p{Cc}\p{Bidi_Control}]/gu, "").trim();
  return Array.from(line).slice(0, postcardQuoteLimit).join("");
}

export type PostcardInput = {
  pet: Pet;
  petName: string;
  userName: string;
  growth: Growth;
  diary?: Pick<Diary, "minutes" | "sessions">;
  waterDays?: Record<string, number>;
  season: Season;
  night: boolean;
  accessoryId?: Accessory;
  quoteOffset?: number;
  customQuote?: string;
  theme?: PostcardTheme;
  now: Date;
};

export type PostcardData = {
  pet: Pet;
  petName: string;
  userName: string;
  season: Exclude<Season, "auto">;
  night: boolean;
  paperTheme: PaperTheme;
  accessoryId?: Accessory;
  days: number;
  points: number;
  stageLabel: string;
  persona: string;
  recentInteractions: number;
  focusMinutes: number;
  focusSessions: number;
  weekWaterCups: number;
  keepsakeCount: number;
  unlockedKeepsakes: number[];
  stamp: { title: string; date: string; seasonLabel: string };
  quote: string;
};

// Each line can stand alone, even on an empty page of the journal.
const greetings = {
  puppy: {
    play: ["你一招手，我就跑来啦！", "飞盘给你，下一趟我去捡！", "你往哪儿走，我都跟得上！"],
    focus: ["你忙你的，门口交给我！", "我把尾巴调成静音啦。", "等你合上本子，咱们就出发！"],
    water: ["我去叼杯垫，你慢慢喝！", "喝口水，再一起跑一圈吧！", "你喝一口，我摇一下尾巴！"],
  },
  cat: {
    play: ["沙发还空着，准你坐近点。", "我才没等你，垫子刚好是暖的。", "尾巴借你碰一下，就一下。"],
    focus: ["键盘还你，我趴旁边就好。", "哼，今天就不压你的书了。", "写累了？手借我枕一会儿。"],
    water: ["水杯我看着呢，快喝一口。", "才没催你，水要凉了而已。", "杯子我没推倒，快夸我。"],
  },
  bunny: {
    play: ["嘘，来听听草叶的声音吧。", "我把最软的那片草留给你。", "我可以轻轻挨着你坐吗？"],
    focus: ["我把耳朵放低一点，陪你读。", "慢慢写，我会轻轻翻页。", "这一页读完，看看云好吗？"],
    water: ["小口小口喝，像花瓣接露水。", "歇一下，喝口温水好吗？", "听，杯子里有小小的雨声。"],
  },
  panda: {
    play: ["竹影挪了一点，咱们也挪一点。", "树荫够大，分你一半。", "今天适合慢悠悠地滚一圈。"],
    focus: ["一节一节来，竹子也这样长。", "忙完这一小段，来靠一靠吧。", "慢慢来，竹林又不会跑。"],
    water: ["喝口水，顺便看竹叶晃一晃。", "杯子捧暖了，手也暖了。", "咕嘟一口，发会儿呆吧。"],
  },
  chick: {
    play: ["啾！窗台上有一颗小太阳！", "猜猜看，羽毛能飞多远？", "啾，带我去找新的脚印吧！"],
    focus: ["笔尖沙沙响，是在画什么呀？", "啾，我来给这一页当书签！", "写好了吗？想看第一眼！"],
    water: ["啾！水里的小泡泡去哪儿了？", "咕嘟咕嘟，这首歌我也会！", "杯子里的云也能喝掉吗？"],
  },
};

function name(value: string, fallback: string) {
  const chars = Array.from(value.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, "").trim() || fallback);
  return chars.length > 12 ? chars.slice(0, 11).join("") + "…" : chars.join("");
}

export function postcardFilename(pet: Pet, now: Date) {
  return `aeri-postcard-${petId(pet)}-${todayKey(now.getTime()).replace(/-/g, "")}.png`;
}

export function buildPostcard(input: PostcardInput): PostcardData {
  const { pet, growth, diary, waterDays, now } = input;
  const day = localDay(now.getTime());
  const date = todayKey(now.getTime());
  const season = resolveSeason(input.season, now);
  const { rank, title, seed, trait } = personality(pet, growth);
  const recent = growth.recent.filter(({ at }) => {
    const age = day - localDay(at);
    return age >= 0 && age < 7;
  });
  const weekWaterCups = week(date).reduce((sum, key) => sum + (waterDays?.[key] ?? 0), 0);
  const unlockedKeepsakes = [0, 1, 2].filter((i) => growth.wish?.counts[i]);
  const focusSessions = diary?.sessions ?? 0;
  const plays = recent.filter(({ kind }) => kind === "play").length;
  const topic = weekWaterCups > Math.max(plays, focusSessions) ? "water" : focusSessions > plays ? "focus" : "play";
  const lines = greetings[pet][topic];
  const baseIndex = ((day % lines.length) + lines.length + rank) % lines.length;
  const others = (["play", "focus", "water"] as const)
    .filter((key) => key !== topic)
    .flatMap((key) => greetings[pet][key]);
  const pool = [...lines.slice(baseIndex), ...lines.slice(0, baseIndex), ...others];
  const offset = Number.isSafeInteger(input.quoteOffset) && (input.quoteOffset ?? 0) > 0 ? input.quoteOffset! : 0;

  // Only project printable values. Never forward the profile, journal or individual events.
  return {
    pet,
    petName: name(input.petName, species[pet]),
    userName: name(input.userName, "你"),
    season,
    night: input.night,
    paperTheme: resolvePostcardTheme(input.theme ?? "auto", input.night),
    accessoryId: input.accessoryId,
    days: growth.days,
    points: growth.points,
    stageLabel: stages[rank],
    persona: `${rank ? title : seed} · ${trait}`,
    recentInteractions: recent.length,
    focusMinutes: diary?.minutes ?? 0,
    focusSessions,
    weekWaterCups,
    keepsakeCount: unlockedKeepsakes.length,
    unlockedKeepsakes,
    stamp: { title: "AERI POST", date: date.replace(/-/g, "."), seasonLabel: seasons[season] },
    quote: sanitizePostcardQuote(input.customQuote ?? "") || pool[offset % pool.length],
  };
}

export function formatPostcardText(data: PostcardData): string {
  return [
    `Aeri 陪伴明信片 · ${data.stamp.date}（${data.stamp.seasonLabel}）`,
    `${species[data.pet]} · ${data.stageLabel}（相伴 ${data.days} 天 · 专注 ${data.focusMinutes} 分钟 · 纪念物 ${data.keepsakeCount}/3）`,
    `“${data.quote}”`,
  ].join("\n");
}
