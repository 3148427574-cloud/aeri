import type { Pet } from "../animation/animations";
import { kinds, labels, personality, species, stages, type Growth } from "../companion/growth.ts";
import { minute, period, type Diary } from "../companion/presence.ts";
import { keepsakes } from "../companion/wishes.ts";
import { resolveSeason, seasons, type Decor } from "../companion/decor.ts";

const boundaries = [
  "礼貌自然，保持一点好奇和分寸，先听再问，不要自来熟或假装了解主人的习惯。",
  "像熟悉的朋友一样放松亲切，话题吻合时可顺口提起一件共同经历，不必刻意回顾。",
  "少些客套，顺着主人的节奏回应，留出安静的余地，不替主人揣测心情。",
];

export function relationshipLabel(pet: Pet, growth: Growth) {
  const { rank, seed } = personality(pet, growth);
  return [species[pet], stages[rank], seed].join(" · ");
}

export function relationshipPrompt(
  pet: Pet,
  growth: Growth,
  diary: Diary | undefined,
  decor: Decor | undefined,
  now: number,
) {
  const { rank, trait } = personality(pet, growth);
  const time = period(now);
  const season = seasons[resolveSeason(decor?.season ?? "auto", new Date(now))];
  const facts = [`小屋窗外是${season}季，现在是${time}`];
  if (growth.days > 0) facts.push(`有互动的日子共${growth.days}天`);
  const favorite = kinds.reduce((a, b) => (growth.counts[b] > growth.counts[a] ? b : a));
  if (growth.counts[favorite]) facts.push("最常互动之一是" + labels[favorite]);
  const items = keepsakes[pet].filter((_, index) => growth.wish?.counts[index]);
  if (items.length) facts.push("已收藏纪念物「" + items.join("、") + "」");
  const focus = diary?.entries.find(
    (e) => e.kind === "focus" && e.complete && e.minutes > 0 && e.at <= now && now - e.at <= 7 * 86400000,
  );
  const justFinished = focus && now - focus.at <= 15 * minute;
  if (focus?.kind === "focus")
    facts.push(`${justFinished ? "刚刚" : "一周内"}完成过${focus.minutes}分钟专注陪伴`);
  const quiet = time === "深夜" || justFinished ? "此刻轻声陪伴，不催促。" : "";
  return `【${relationshipLabel(pet, growth)}】${rank ? "相处中偏" + trait + "。" : ""}${boundaries[rank]}${quiet}
以下为真实记录，只允许提及列表中已存在的内容，未列出的事件与物品不要虚构。不可把其他伙伴的经历算作自己的。
${facts.join("，")}。`;
}
