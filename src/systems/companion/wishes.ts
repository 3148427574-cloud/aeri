import { pets, type Pet } from "../animation/animations.ts";
import type { Growth, Kind } from "./growth";

const activities = ["pat", "play", "sleep", "chat"] as const;
type Activity = (typeof activities)[number];

export type Wish = {
  day: number;
  activity: Activity;
  reward: number;
  counts: [number, number, number];
  completedAt?: number;
};

export const keepsakes = {
  puppy: ["飞盘", "骨头", "铃铛"],
  cat: ["毛线球", "小鱼干", "暖垫"],
  bunny: ["胡萝卜", "蒲公英", "蝴蝶结"],
  panda: ["竹笋", "饭团", "竹枕"],
  chick: ["瓜子", "羽毛", "蛋壳帽"],
} as const;

const requests: Record<Pet, Record<Activity, string>> = {
  puppy: {
    pat: "摸摸我，看看尾巴摇多快！",
    play: "陪我蹦两下，看看谁跳得高！",
    sleep: "我守了半天门，哄我睡会儿吧。",
    chat: "想听你说说今天的事。",
  },
  cat: {
    pat: "下巴借你摸一下，就一下。",
    play: "陪我扑一回毛线球？",
    sleep: "窗台晒暖了，哄我睡会儿。",
    chat: "喵，今天有什么新鲜事？",
  },
  bunny: {
    pat: "可以轻轻摸摸我的耳朵吗？",
    play: "要不要和我比比谁跳得高？",
    sleep: "耳朵困得垂下来啦，哄哄我吧。",
    chat: "想听个小秘密，我会竖起耳朵。",
  },
  panda: {
    pat: "想让你挠挠我的肚皮。",
    play: "陪我在竹林里蹦两下吧。",
    sleep: "竹叶沙沙响，哄我打个盹吧。",
    chat: "陪我聊聊你最爱的零食吧。",
  },
  chick: {
    pat: "啾，帮我理理头顶的小绒毛？",
    play: "快看我扑腾！陪我跳一下吧。",
    sleep: "翅膀拍累了，哄我睡一会儿吧。",
    chat: "啾啾，你今天过得怎么样？",
  },
};

export function wishText(pet: Pet, wish: Wish) {
  return requests[pet][wish.activity];
}

// Use the local calendar date, even on days with a daylight saving transition.
export function localDay(at = Date.now()) {
  const d = new Date(at);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}

export function dailyWish(pet: Pet, g: Growth, day: number): Wish {
  const previous = g.wish;
  if (previous && previous.day >= day) return previous;
  const lead = g.scores.indexOf(Math.max(...g.scores));
  const favorite = activities[lead];
  // Alternate the strongest preference with the three remaining activities.
  const turn = (day + pets.indexOf(pet)) % 6;
  const others = activities.filter((k) => k !== favorite);
  const activity = turn % 2 === 0 ? favorite : others[Math.floor(turn / 2)];
  const counts = previous?.counts ?? [0, 0, 0];
  const reward = counts.indexOf(Math.min(...counts));
  return { day, activity, reward, counts };
}

// Called only for accepted events, never for previews, idle naps or failed requests.
export function fulfillWish(pet: Pet, g: Growth, kind: Kind, at: number): Wish {
  const day = localDay(at);
  const wish = dailyWish(pet, g, day);
  // A delayed save or a clock change can put the interaction before the
  // recorded wish. Keep the collection, but wait for the correct day.
  if (
    wish.day !== day ||
    wish.completedAt !== undefined ||
    (kind !== wish.activity && !(wish.activity === "chat" && kind === "pat"))
  )
    return wish;
  const counts: Wish["counts"] = [...wish.counts];
  counts[wish.reward]++;
  return { ...wish, counts, completedAt: at };
}

export function isWish(w: Wish) {
  return (
    !!w &&
    Number.isSafeInteger(w.day) &&
    w.day >= 0 &&
    w.day <= 100000000 &&
    activities.includes(w.activity) &&
    [0, 1, 2].includes(w.reward) &&
    Array.isArray(w.counts) &&
    w.counts.length === 3 &&
    w.counts.every((n) => Number.isSafeInteger(n) && n >= 0) &&
    (w.completedAt === undefined ||
      (Number.isSafeInteger(w.completedAt) &&
        w.completedAt >= 0 &&
        w.completedAt <= 8.64e15 &&
        w.counts[w.reward] > 0))
  );
}
