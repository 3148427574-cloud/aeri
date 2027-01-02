import type { Pet } from "../animation/animations";
import { dateLabel, pad, redact } from "../markdown.ts";
import { kinds, labels, personality, species, stages, traits, type Growth, type Moment } from "./growth.ts";
import { noteText } from "./notes.ts";
import type { Diary, Entry } from "./presence";
import { keepsakes } from "./wishes.ts";

export function journalFilename(pet: Pet, exportedAt = new Date()): string {
  return `aeri-journal-${pet}-${dateLabel(exportedAt)}.md`;
}

const phrases = {
  pat: "你摸了摸我的头。",
  play: "我们一起玩了一会儿。",
  sleep: "你守着我睡了个好觉。",
  wake: "你叫醒了我，我伸了个懒腰。",
  chat: "我们聊了会儿天。",
};

export function formatMomentLine(entry: Moment | Entry, pet: Pet): string {
  switch (entry.kind) {
    case "focus":
      return `${entry.complete ? "一起专注了" : "一起安静待了"} ${entry.minutes} 分钟。`;
    case "invite":
      return `你回应了我的「${keepsakes[pet][entry.item]}」邀请。`;
    case "return":
      return `隔了 ${entry.days} 天，我们又见面啦。`;
    case "water":
      return `今天喝满 ${entry.cups} 杯水啦。`;
    case "stretch":
      return "今天一起伸了个懒腰，松松肩。";
    default:
      return phrases[entry.kind];
  }
}

export type MomentFilter = "all" | "interaction" | "companion";

export function isCompanionEntry(entry: Moment | Entry): boolean {
  return (
    entry.kind === "focus" ||
    entry.kind === "invite" ||
    entry.kind === "return" ||
    entry.kind === "water" ||
    entry.kind === "stretch"
  );
}

export function filterMoments(
  entries: readonly (Moment | Entry)[],
  filter: MomentFilter,
): (Moment | Entry)[] {
  if (filter === "all") return [...entries];
  return entries.filter((entry) =>
    filter === "companion" ? isCompanionEntry(entry) : !isCompanionEntry(entry),
  );
}

export function recentMoments(growth?: Growth, diary?: Diary) {
  return [...(growth?.recent ?? []), ...(diary?.entries ?? [])].sort((a, b) => b.at - a.at);
}

function timestamp(date: Date) {
  return `${dateLabel(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function safeName(value: string, key: string) {
  // Hide paths through end of line before URL redaction can leave a filename after a space.
  const withoutPaths = value.replace(/(^|\s)\S*[\\/].*/g, "$1【已隐藏】");
  const clean = redact(withoutPaths, key)
    .replace(/(?:bearer\b|sk[-_])\s*\S*/gi, "【已隐藏】")
    .replace(/\]\([^\n)]*\)?/g, " ")
    .replace(/[\[\]`<>#*~|\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Flattening Markdown and whitespace can reassemble a literal key.
  return redact(clean, key);
}

export function formatGrowthSummaryText({
  pet, petName, growth, diary, apiKey = "",
}: {
  pet: Pet;
  petName: string;
  growth: Growth;
  diary?: Diary;
  apiKey?: string;
}): string {
  const name = safeName(petName, apiKey.trim()) || species[pet];
  const { rank, title, seed, trait } = personality(pet, growth);
  const heading = `${species[pet]} · ${stages[rank]}`;
  const keepsakeCount = growth.wish?.counts.filter(Boolean).length ?? 0;
  const [latest] = recentMoments(growth, diary);
  return [
    name === species[pet] ? heading : `${name}（${heading}）`,
    `性格：${rank ? title : seed} · ${trait}｜相伴 ${growth.days} 天 · 成长点 ${growth.points}`,
    `纪念物 ${keepsakeCount}/3 · 专注 ${diary?.minutes ?? 0} 分钟（${diary?.sessions ?? 0} 次）`,
    `最近回忆：${latest ? formatMomentLine(latest, pet) : "还没有记录，去摸摸它写下第一段回忆吧。"}`,
  ].join("\n");
}

type JournalInput = {
  pet: Pet;
  petName?: string;
  userName?: string;
  growth: Growth;
  diary?: Diary;
  apiKey?: string;
  exportedAt?: Date;
};

export function exportGrowthJournal({
  pet, petName = "", userName = "", growth, diary, apiKey = "", exportedAt = new Date(),
}: JournalInput): string {
  const key = apiKey.trim();
  const name = safeName(petName, key);
  const heading = name && name !== species[pet]
    ? `# ${name}（${species[pet]}）· 成长手账`
    : `# ${species[pet]} · 成长手账`;
  const { rank, title, seed, trait } = personality(pet, growth);
  const scores = traits.map((t, i) => `${t} ${Math.round(growth.scores[i])}`).join(" / ");
  const counts = growth.wish?.counts ?? [0, 0, 0];
  const lines = [
    heading,
    "",
    `导出时间：${timestamp(exportedAt)}`,
    "",
    `陪伴对象：${safeName(userName, key) || "主人"}`,
    "",
    `陪伴阶段：${rank ? stages[rank] : "初见"}（${growth.points} 点 · 相伴 ${growth.days} 天）`,
    "",
    `性格画像：${rank ? title : seed} · ${trait}（${scores}）`,
    "",
    "## 相处统计",
    "",
    ...kinds.map((kind) => `- ${labels[kind]}：${growth.counts[kind]} 次`),
    `- 累计专注：${diary?.sessions ?? 0} 次 · ${diary?.minutes ?? 0} 分钟`,
    "",
    `## 像素纪念物（${counts.filter(Boolean).length}/3）`,
    "",
    ...keepsakes[pet].map((item, i) => `- ${item}：${counts[i] ? "已收藏 ×" + counts[i] : "尚未遇见"}`),
  ];

  if (growth.notes?.length) {
    lines.push("", `## 成长小纸条（${growth.notes.length}）`, "");
    for (const note of growth.notes) {
      lines.push(`- [${timestamp(new Date(note.at))}] ${note.reason} · ${noteText(pet, note)}`);
    }
  }

  lines.push("", "## 最近的相处记录", "");
  const recent = recentMoments(growth, diary);
  if (!recent.length) lines.push("还没有写下第一段互动记录，摸摸它开始你们的故事吧。");
  for (const entry of recent) {
    lines.push(`- [${timestamp(new Date(entry.at))}] ${formatMomentLine(entry, pet)}`);
  }
  return lines.join("\n") + "\n";
}
