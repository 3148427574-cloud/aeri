import { pets, type Action, type Pet } from "../animation/animations.ts";
import { accessories, accessoryIds, type Accessory } from "./accessories.ts";
import type { Trip } from "./room";
import { needsRest } from "../emotion/engine.ts";
import { pastBonus, type Diary } from "./presence.ts";
import { species, type Growth } from "./growth.ts";

export const seasons = { auto: "自动", spring: "春", summer: "夏", autumn: "秋", winter: "冬" };
export type Season = keyof typeof seasons;
export const festivals = { lantern: "新春灯笼", herbs: "端午艾草", moon: "中秋圆月", wreath: "冬日花环" };
export type Festival = keyof typeof festivals;
export function resolveSeason(setting: Season, date: Date) {
  return setting === "auto"
    ? (["winter", "spring", "summer", "autumn"] as const)[Math.floor(((date.getMonth() + 1) % 12) / 3)]
    : setting;
}
export function festival(date: Date): Festival | undefined {
  const m = date.getMonth() + 1,
    d = date.getDate();
  if ((m === 12 && d >= 20) || (m === 1 && d <= 5)) return "wreath";
  if (m <= 2) return "lantern";
  if (m === 5 || m === 6) return "herbs";
  if (m === 9 || m === 10) return "moon";
}
export const holidayDates = {
  lantern: "1 月 6 日至 2 月末",
  herbs: "5 至 6 月",
  moon: "9 至 10 月",
  wreath: "12 月 20 日至 1 月 5 日",
};
type Piece = {
  name: string;
  price: number;
  zone: "wall" | "floor" | "rug";
  action: Action;
  width: number;
  height: number;
};
function floor(name: string, price: number, width: number, height: number, action: Action): Piece {
  return { name, price, width, height, action, zone: "floor" };
}
function wall(name: string, price: number): Piece {
  return { name, price, width: 22, height: 22, action: "curious_look", zone: "wall" };
}
export const catalog = {
  frame: wall("暮色小画", 12),
  books: floor("床边读物", 14, 26, 17, "thinking"),
  vine: wall("垂叶吊兰", 16),
  tea: floor("暖茶矮桌", 18, 28, 24, "stretch"),
  music: floor("迷你留声机", 20, 28, 28, "happy"),
  rug: { name: "暖米编织毯", price: 24, width: 134, height: 42, zone: "rug", action: "stretch" } as Piece,
  puppy: floor("原木软垫窝", 26, 34, 23, "wag_tail"),
  cat: floor("双层猫爬架", 28, 32, 32, "stretch"),
  bunny: floor("草编兔窝", 26, 32, 25, "happy"),
  panda: floor("青竹小榻", 28, 34, 24, "stretch"),
  chick: floor("暖绒稻草巢", 26, 32, 21, "excited"),
  lantern: wall(festivals.lantern, 15),
  herbs: wall(festivals.herbs, 15),
  moon: wall("中秋玉兔", 15),
  wreath: wall(festivals.wreath, 15),
};
export type PieceId = keyof typeof catalog;
export const basics: PieceId[] = ["frame", "books", "vine", "tea", "music", "rug"];
export const holidays = Object.keys(festivals) as Festival[];
export const items = Object.keys(catalog) as PieceId[];
export type Point = { x: number; y: number };
export type Layout = Partial<Record<PieceId, Point>>;
export type Decor = {
  owned: PieceId[];
  accessories?: Accessory[];
  wearing?: Partial<Record<Pet, Accessory>>;
  layouts: Partial<Record<Pet, Layout>>;
  season: Season;
  festive: boolean;
};
export const freshDecor = (): Decor => ({ owned: [], layouts: {}, season: "auto", festive: true });
export const fitsPet = (id: PieceId, pet: Pet) =>
  basics.includes(id) || Object.prototype.hasOwnProperty.call(festivals, id) || id === pet;
const welcome = 20;
function petEarnings(g: Growth, diary: Diary) {
  return {
    growth: g.points * 2,
    wishes: (g.wish?.counts.reduce((a, b) => a + b, 0) ?? 0) * 8,
    presence: pastBonus(diary),
  };
}
export function earned(g: Growth, diary: Diary) {
  const { growth, wishes, presence } = petEarnings(g, diary);
  return growth + wishes + presence;
}
// Raw journals and live store snapshots share the same wallet. A failed
// read can leave a stale snapshot on screen, but it must never fund a purchase.
type Journal<T> = T | { data: T; error: boolean };
export type FamilyJournals = {
  growths: Record<Pet, Journal<Growth>>;
  diaries: Record<Pet, Journal<Diary>>;
  waterBonus: number;
};
export function journalData<T extends Growth | Diary>(journal: Journal<T>): T {
  return "data" in journal ? journal.data : journal;
}
function income({ growths, diaries, waterBonus }: FamilyJournals) {
  let growth = 0, wishes = 0, presence = 0;
  for (const pet of pets) {
    const g = growths[pet], d = diaries[pet];
    if (("error" in g && g.error) || ("error" in d && d.error)) continue;
    const part = petEarnings(journalData(g), journalData(d));
    growth += part.growth;
    wishes += part.wishes;
    presence += part.presence;
  }
  return { growth, wishes, presence, water: waterBonus };
}
function incomeTotal({ growth, wishes, presence, water }: ReturnType<typeof income>) {
  return growth + wishes + presence + water;
}
export function familyEarnings(journals: FamilyJournals) {
  return incomeTotal(income(journals));
}

function spending(data: Decor) {
  const furnitureSpent = data.owned.reduce((sum, id) => sum + catalog[id].price, 0);
  const accessorySpent = (data.accessories ?? []).reduce((sum, id) => sum + accessories[id].price, 0);
  return { furnitureSpent, accessorySpent, totalSpent: furnitureSpent + accessorySpent };
}

export const balance = (data: Decor, total: number) =>
  Math.max(0, welcome + total - spending(data).totalSpent);

export function starLedger(data: Decor, journals: FamilyJournals) {
  const credits = income(journals);
  const totalEarned = welcome + incomeTotal(credits);
  const costs = spending(data);
  return {
    welcome, ...credits, totalEarned, ...costs,
    available: Math.max(0, totalEarned - costs.totalSpent),
    furnitureOwned: data.owned.length, furnitureTotal: items.length,
    accessoryOwned: data.accessories?.length ?? 0, accessoryTotal: accessoryIds.length,
  };
}

export function formatStarLedgerText(ledger: ReturnType<typeof starLedger>): string {
  return [
    "Aeri 暖星账本（五宠共享）",
    `可用 ${ledger.available} 暖星 · 累计获得 ${ledger.totalEarned} · 已兑换 ${ledger.totalSpent}（家具 ${ledger.furnitureOwned}/${ledger.furnitureTotal} · 配饰 ${ledger.accessoryOwned}/${ledger.accessoryTotal}）`,
    `收支明细：入住 +${ledger.welcome} · 成长 +${ledger.growth} · 心愿 +${ledger.wishes} · 专注重逢 +${ledger.presence} · 喝水 +${ledger.water}`,
  ].join("\n");
}

export function buyAccessory(data: Decor, id: Accessory, total: number): Decor {
  const owned = data.accessories ?? [];
  if (!accessoryIds.includes(id) || owned.includes(id) || balance(data, total) < accessories[id].price)
    return data;
  return { ...data, accessories: [...owned, id] };
}

export function wear(data: Decor, pet: Pet, id?: Accessory): Decor {
  if (!pets.includes(pet) || data.wearing?.[pet] === id ||
      (id !== undefined && !data.accessories?.includes(id))) return data;
  const wearing = { ...data.wearing };
  if (id) wearing[pet] = id;
  else delete wearing[pet];
  return { ...data, wearing };
}

export function buy(data: Decor, id: PieceId, total: number, pet: Pet, date: Date): Decor {
  if (
    !fitsPet(id, pet) ||
    data.owned.includes(id) ||
    balance(data, total) < catalog[id].price ||
    (Object.prototype.hasOwnProperty.call(festivals, id) && festival(date) !== id)
  )
    return data;
  return { ...data, owned: [...data.owned, id] };
}

// The anchor is the bottom centre in native room pixels. Leave room for the
// switch, keepsakes, avatar hit box and the narrow layout's navigation arrows.
export function layer(id: PieceId, p: Point) {
  return catalog[id].zone === "rug" ? -1 : p.y > 113 ? 2 : 0;
}
export function safePlacement(id: PieceId, { x, y }: Point) {
  const { zone } = catalog[id];
  if (zone === "rug") return x === 164 && y === 128;
  if (x % 4 || y % 4) return false;
  if (zone === "wall")
    return y >= 44 && y <= 60 && ((x >= 44 && x <= 52) || (x === 172 && y >= 52) || (x >= 292 && x <= 300));
  if (y > 124 || y < 88) return false;
  return (x >= 40 && x <= 56 && y >= 96) || (x >= 108 && x <= 112) || (x >= 228 && x <= 280 && y >= 96);
}
function overlaps(a: PieceId, p: Point, b: PieceId, q: Point) {
  return (
    catalog[a].zone === catalog[b].zone &&
    Math.abs(q.x - p.x) < (catalog[a].width + catalog[b].width) / 2 + 2 &&
    p.y > q.y - catalog[b].height - 1 &&
    q.y > p.y - catalog[a].height - 1
  );
}
export function nearest(id: PieceId, target: Point, layout: Layout): Point | undefined {
  if (catalog[id].zone === "rug") return { x: 164, y: 128 };
  const others = items.filter(
    (other) => other !== id && layout[other] && catalog[other].zone === catalog[id].zone,
  );
  let best: Point | undefined,
    distance = Infinity;
  for (let y = 44; y <= 124; y += 4)
    for (let x = 40; x <= 300; x += 4) {
      if (!safePlacement(id, { x, y })) continue;
      const score = (x - target.x) ** 2 + (y - target.y) ** 2;
      if (score >= distance) continue;
      if (others.some((other) => overlaps(id, { x, y }, other, layout[other]!))) continue;
      best = { x, y };
      distance = score;
    }
  return best;
}
export function festivalSpot(holiday: Festival | undefined, placed: Layout) {
  return holiday && !placed[holiday] ? nearest(holiday, { x: 52, y: 52 }, placed) : undefined;
}
export function arrange(data: Decor, pet: Pet, id: PieceId, target?: Point) {
  if (!data.owned.includes(id) || !fitsPet(id, pet)) return data;
  const layout = { ...data.layouts[pet] };
  if (target) {
    const point = nearest(id, target, layout);
    if (!point) return data;
    layout[id] = point;
  } else delete layout[id];
  return { ...data, layouts: { ...data.layouts, [pet]: layout } };
}

export function cozyLayout(owned: readonly PieceId[], pet: Pet, date = new Date()) {
  const layout: Layout = {};
  const placed: PieceId[] = [], skipped: PieceId[] = [];
  function place(id: PieceId, x: number, y: number) {
    if (!owned.includes(id) || !fitsPet(id, pet)) return;
    const point = nearest(id, { x, y }, layout);
    if (!point) {
      skipped.push(id);
      return;
    }
    layout[id] = point;
    placed.push(id);
  }

  place("rug", 164, 128);
  place(pet, 268, 116);
  place("tea", 108, 104);
  place("books", 48, 116);
  place("music", 232, 104);
  place("vine", 296, 48);
  place("frame", 48, 52);
  const current = festival(date);
  if (current) place(current, 172, 52);
  for (const id of holidays) {
    if (id !== current) place(id, 172, 52);
  }
  return { layout, placed, skipped };
}

export function filterShopPieces(
  ids: readonly PieceId[],
  owned: readonly PieceId[],
  stars: number,
  affordableOnly: boolean,
): PieceId[] {
  if (!affordableOnly) return [...ids];
  return ids.filter((id) => !owned.includes(id) && stars >= catalog[id].price);
}

export function filterShopAccessories(
  ids: readonly Accessory[],
  owned: readonly Accessory[],
  stars: number,
  affordableOnly: boolean,
): Accessory[] {
  if (!affordableOnly) return [...ids];
  return ids.filter((id) => !owned.includes(id) && stars >= accessories[id].price);
}

export function sameLayout(a: Layout = {}, b: Layout = {}) {
  return items.every((id) => a[id]?.x === b[id]?.x && a[id]?.y === b[id]?.y);
}

export function autoArrange(data: Decor, pet: Pet, date = new Date()) {
  const { layout, placed, skipped } = cozyLayout(data.owned, pet, date);
  const changed = !sameLayout(data.layouts[pet], layout);
  return {
    data: changed ? { ...data, layouts: { ...data.layouts, [pet]: layout } } : data,
    changed,
    placed,
    skipped,
  };
}

export function furnitureTrip(id: PieceId, point: Point, energy: number): Trip {
  const right = point.x > 160;
  const nap = needsRest(energy) && !basics.includes(id) && catalog[id].zone === "floor";
  const action = nap ? "stretch" : catalog[id].action;
  const left =
    id === "rug"
      ? 50
      : right
        ? Math.min(69, Math.max(56, Math.round(point.x / 3.2) - 15))
        : Math.max(31, Math.round(point.x / 3.2) + 15);
  return { stop: { left, face: right || action === "curious_look" ? 1 : -1, action }, nap };
}
export function formatRoomSummary({
  placedCount,
  ownedCount,
  wearing,
  season,
  resolvedSeason,
  holiday,
}: {
  placedCount: number;
  ownedCount: number;
  wearing?: Accessory;
  season: Season;
  resolvedSeason: Exclude<Season, "auto">;
  holiday?: Festival;
}): string {
  const owned = Number.isFinite(ownedCount) ? Math.max(0, Math.floor(ownedCount)) : 0;
  const placed = Number.isFinite(placedCount) ? Math.min(owned, Math.max(0, Math.floor(placedCount))) : 0;
  const wearText = wearing && Object.prototype.hasOwnProperty.call(accessories, wearing)
    ? `佩戴${accessories[wearing].name}`
    : "未佩戴配饰";
  const seasonText = season === "auto"
    ? `窗外${seasons[resolvedSeason]}季（自动）`
    : `窗外${seasons[resolvedSeason]}季`;
  const parts = [`已摆放 ${placed}/${owned} 件`, wearText, seasonText];
  if (holiday && Object.prototype.hasOwnProperty.call(festivals, holiday)) {
    parts.push(`节日：${festivals[holiday]}`);
  }
  return parts.join(" · ");
}

export function formatRoomSummaryText({
  pet,
  placedCount,
  ownedCount,
  wearing,
  season,
  resolvedSeason,
  holiday,
}: {
  pet: Pet;
  placedCount: number;
  ownedCount: number;
  wearing?: Accessory;
  season: Season;
  resolvedSeason: Exclude<Season, "auto">;
  holiday?: Festival;
}): string {
  const owned = Number.isFinite(ownedCount) ? Math.max(0, Math.floor(ownedCount)) : 0;
  const placed = Number.isFinite(placedCount) ? Math.min(owned, Math.max(0, Math.floor(placedCount))) : 0;
  const wearText = wearing && Object.prototype.hasOwnProperty.call(accessories, wearing)
    ? accessories[wearing].name
    : "未佩戴";
  const seasonHead = `窗外${seasons[resolvedSeason]}季${season === "auto" ? " · 自动" : ""}`;
  const holidayPart = holiday && Object.prototype.hasOwnProperty.call(festivals, holiday)
    ? ` · 节日：${festivals[holiday]}`
    : "";
  return `${species[pet]}的像素小屋（${seasonHead}）\n家具已摆放 ${placed}/${owned} 件 · 配饰：${wearText}${holidayPart}`;
}

export function validDecor(value: Decor) {
  if (
    !value ||
    !Array.isArray(value.owned) ||
    !value.owned.every((id) => items.includes(id)) ||
    new Set(value.owned).size !== value.owned.length ||
    typeof value.season !== "string" ||
    !Object.prototype.hasOwnProperty.call(seasons, value.season) ||
    typeof value.festive !== "boolean" ||
    !value.layouts ||
    Array.isArray(value.layouts) ||
    typeof value.layouts !== "object"
  )
    return false;
  const owned = value.accessories === undefined ? [] : value.accessories;
  if (!Array.isArray(owned) || !owned.every((id) => accessoryIds.includes(id)) ||
      new Set(owned).size !== owned.length) return false;
  const wearing = value.wearing;
  if (wearing !== undefined && (!wearing || typeof wearing !== "object" || Array.isArray(wearing) ||
      !Object.entries(wearing).every(([pet, id]) => pets.includes(pet as Pet) && owned.includes(id))))
    return false;
  return Object.entries(value.layouts).every(
    ([pet, layout]) =>
      pets.includes(pet as Pet) &&
      layout &&
      typeof layout === "object" &&
      !Array.isArray(layout) &&
      Object.entries(layout).every(([key, p]) => {
        const id = key as PieceId;
        return (
          value.owned.includes(id) &&
          fitsPet(id, pet as Pet) &&
          p &&
          Number.isInteger(p.x) &&
          Number.isInteger(p.y) &&
          safePlacement(id, p) &&
          !items.some((other) => other !== id && layout[other] && overlaps(id, p, other, layout[other]!))
        );
      }),
  );
}
