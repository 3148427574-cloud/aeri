import type { Pet, Action } from "../animation/animations";
import type { Growth } from "./growth";
export const reasons = ["初见", "熟稔", "默契", "重逢", "小习惯"] as const;
export type Note = { at: number; reason: (typeof reasons)[number]; lead: number; days: number };
const greetings: Record<Pet, string> = {
  puppy: "尾巴比我先跟你打招呼了！",
  cat: "这里挺暖的。我先坐一会儿。",
  bunny: "耳朵竖起来啦，我在听。",
  panda: "我往旁边挪挪，给你留个座。",
  chick: "啾！这一步刚好跳到你身边。",
};
export function noteText(pet: Pet, note: Note) {
  if (note.reason === "初见") return greetings[pet];
  if (note.reason === "重逢")
    return ["又见面啦，今天也想挨着你。", "回来啦！今天先玩什么？", "你来啦。一起晒会儿太阳吧。"][note.lead];
  if (note.reason === "熟稔")
    return ["认得你的手啦，再摸一下？", "跟你玩的时候，时间跑得真快！", "在你身边，我敢放心打盹了。"][
      note.lead
    ];
  if (note.reason === "默契")
    return ["你一伸手，我就知道往哪靠。", "我数到三，咱们一起跳！", "就这样安静地待着，我很喜欢。"][
      note.lead
    ];
  return ["今天也给你留了个抱抱。", "快看，我又练会了一个小跳！", "今天的小愿望是再眯五分钟。"][note.lead];
}
export const noteAction = (note: Note): Action => (["wag_tail", "bounce", "stretch"] as const)[note.lead];

// Always keep milestones. Ordinary notes use at most two slots per active day.
export function makeNote(old: Growth, next: Growth, rank: number, advanced: boolean): Note | undefined {
  if (next.points === old.points) return;
  const { at } = next.recent[0];
  const lead = next.scores.indexOf(Math.max(...next.scores));
  const today = next.notes?.filter((n) => n.days === next.days).length ?? 0;
  const reason = advanced
    ? rank === 2
      ? "默契"
      : "熟稔"
    : !old.points
      ? "初见"
      : next.days !== old.days
        ? "重逢"
        : today < 2 && next.points % 3 === 0
          ? "小习惯"
          : undefined;
  if (reason) return { reason, at, days: next.days, lead };
}
