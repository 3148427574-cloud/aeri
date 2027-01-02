import { pets, type Pet } from "../animation/animations.ts";
import { species } from "./growth.ts";
import { keepsakes, localDay } from "./wishes.ts";

const tiers = ["大吉", "中吉", "小吉", "暖吉"] as const;
export type FortuneTier = (typeof tiers)[number];
export type FortuneSlip = {
  day: number;
  dateLabel: string;
  tier: FortuneTier;
  subtitle: string;
  goodFor: string;
  avoid: string;
  luckyPet: Pet;
  luckyItemIndex: 0 | 1 | 2;
  petBlessing: string;
};

const subtitles = [
  "元气满满", "顺顺当当", "清风徐来", "小有收获",
  "灵感冒芽", "心有余闲", "笔下生花", "好事靠窗坐",
];
const suggestions = [
  ["先喝半杯温水、专注 25 分钟", "久坐不动、忘了添水"],
  ["写下一个小目标、做完打个勾", "把日程排得太满"],
  ["读两页书、摘一句喜欢的话", "一边读书一边刷消息"],
  ["收好桌上的零碎、给手肘腾点地", "让杯子挨着键盘"],
  ["起身伸个懒腰、看看远处的树", "盯着屏幕忘了眨眼"],
  ["给灵感画张草图、随手记两笔", "第一稿就抠细节"],
  ["给同伴道声谢、分享一个小发现", "把夸奖留到明天"],
  ["关掉闲置的页面、专心做一件事", "来回切换好几个窗口"],
  ["趁热吃午饭、饭后散散步", "端着饭碗回消息"],
  ["整理一页笔记、给重点画颗星", "熬夜赶进度"],
  ["给明天留张便签、按时收工", "临睡前又打开工作群"],
  ["放松肩膀、听完一首喜欢的歌", "把休息时间也排满"],
];
const blessings: Record<Pet, string[]> = {
  puppy: [
    "你每打一个勾，我就摇十下尾巴！",
    "第一步我陪你跑，第二步也陪！",
    "汪！我把今天的好心情叼回来啦！",
    "你安心写，我趴在桌下给你暖脚！",
  ],
  cat: [
    "窗台晒热了，勉强分你一半吧，喵。",
    "今天准你摸摸肚皮，就趁我打盹的时候。",
    "键盘归你，手腕归我。呼噜呼噜。",
    "喵，靠过来一点，给你听我的小呼噜。",
  ],
  bunny: [
    "我竖起长耳朵，听见你的好点子发芽了。",
    "悄悄送你一朵蒲公英，吹一下，许个愿吧。",
    "小小地跳一步，也能挨近喜欢的事呀。",
    "耳朵轻轻碰一下，把一点勇气传给你。",
  ],
  panda: [
    "慢慢嚼，慢慢想，竹笋最甜的地方在里头。",
    "咱们歇一歇，等竹影爬到书角再出发。",
    "今天这根竹子，一节一节啃就好。",
    "竹枕给你靠，我躺旁边看云飘。",
  ],
  chick: [
    "啾！我刚啄开一颗小太阳，送给你！",
    "猜猜我的翅膀下藏了什么？一粒好运，啾！",
    "啾啾，想试试新花样吗？我先扑腾给你看！",
    "你写一行，我踩一串小脚印，啾！",
  ],
};

export function drawDailyFortune(pet: Pet, now: number): FortuneSlip {
  const day = localDay(now);
  // Mix the calendar ordinal once. Only the voice depends on the companion.
  const mixed = Math.imul(day, 0x9e3779b1);
  const hash = (mixed ^ (mixed >>> 16)) >>> 0;
  const [goodFor, avoid] = suggestions[(hash >>> 8) % suggestions.length];
  const lines = blessings[pet];
  return {
    day,
    dateLabel: new Date(day * 86400000).toISOString().slice(0, 10).replace(/-/g, "."),
    tier: tiers[hash % tiers.length],
    subtitle: subtitles[(hash >>> 4) % subtitles.length],
    goodFor,
    avoid,
    luckyPet: pets[(hash >>> 16) % pets.length],
    luckyItemIndex: ([0, 1, 2] as const)[(hash >>> 24) % 3],
    petBlessing: lines[((day + pets.indexOf(pet)) >>> 0) % lines.length],
  };
}

export function formatFortuneText(pet: Pet, slip: FortuneSlip): string {
  return [
    `Aeri 今日小签 · ${slip.dateLabel}`,
    `【${slip.tier}】${slip.subtitle}`,
    `宜：${slip.goodFor}`,
    `忌：${slip.avoid}`,
    `幸运物：${keepsakes[slip.luckyPet][slip.luckyItemIndex]}（${species[slip.luckyPet]}）`,
    `${species[pet]}寄语：“${slip.petBlessing}”`,
  ].join("\n");
}

export function readDrawnDay(raw: string | null): number | null {
  if (raw === null || !/^(0|[1-9]\d{0,8})$/.test(raw)) return null;
  const day = Number(raw);
  return day <= 100000000 ? day : null;
}

export function isDrawnToday(drawnDay: number | null, now: number): boolean {
  return drawnDay === localDay(now);
}
