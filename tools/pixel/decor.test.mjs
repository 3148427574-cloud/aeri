import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { pets } from "../../src/systems/animation/animations.ts";
import { accessories, accessoryIds } from "../../src/systems/companion/accessories.ts";
import { newGrowth } from "../../src/systems/companion/growth.ts";
import { emptyDiary, recordEntry, pastBonus } from "../../src/systems/companion/presence.ts";
import {
  arrange,
  autoArrange,
  balance,
  buy,
  catalog,
  cozyLayout,
  earned,
  familyEarnings,
  festival,
  filterShopAccessories,
  filterShopPieces,
  formatRoomSummary,
  formatRoomSummaryText,
  formatStarLedgerText,
  freshDecor,
  furnitureTrip,
  items,
  layer,
  nearest,
  resolveSeason,
  safePlacement,
  starLedger,
  validDecor,
} from "../../src/systems/companion/decor.ts";
const date = (month, day = 1) => new Date(2028, month - 1, day);
test("warm stars are derived without changing growth and survive diary truncation", () => {
  const g = Object.freeze({ ...newGrowth("puppy"), points: 3, wish: { counts: [1, 2, 0] } });
  const old = {
    ...emptyDiary(),
    entries: [
      { kind: "focus", complete: true, minutes: 15, at: 1 },
      { kind: "return", days: 3, at: 2 },
    ],
  };
  assert.equal(earned(g, old), 52);
  let d = recordEntry(old, { kind: "focus", complete: false, at: 3, minutes: 4 });
  d = recordEntry(d, { kind: "return", days: 1, at: 4 });
  d = recordEntry(d, { kind: "focus", complete: true, minutes: 25, at: 5 });
  for (let i = 6; i < 23; i++) d = recordEntry(d, { kind: "invite", item: 1, at: i });
  assert.equal(pastBonus(d), 32);
  assert.equal(earned(g, d), 62);
  assert.equal(old.entries.length, 2);
});
function journals() {
  return {
    growths: Object.fromEntries(pets.map((pet) => [pet, newGrowth(pet)])),
    diaries: Object.fromEntries(pets.map((pet) => [pet, emptyDiary()])),
    waterBonus: 0,
  };
}

function checkLedger(data, family) {
  const ledger = starLedger(data, family);
  const total = familyEarnings(family);
  assert.equal(ledger.totalEarned, 20 + total);
  assert.equal(ledger.totalEarned, ledger.welcome + ledger.growth + ledger.wishes + ledger.presence + ledger.water);
  assert.equal(ledger.totalSpent, ledger.furnitureSpent + ledger.accessorySpent);
  assert.equal(ledger.available, balance(data, total));
  return ledger;
}

test("star ledger reconciles shared purchases, raw journals and live snapshots", () => {
  const family = journals();
  family.growths.puppy.points = 7;
  family.growths.cat = { data: { ...newGrowth("cat"), points: 4, wish: { counts: [1, 0, 2] } }, error: false };
  family.diaries.puppy = { data: { ...emptyDiary(), bonus: 30 }, error: false };
  family.diaries.cat.entries = [{ kind: "return", days: 3, at: 1 }];
  family.waterBonus = 6;
  const data = { ...freshDecor(), owned: ["frame", "books"], accessories: ["red_scarf", "clover"] };
  const before = structuredClone({ data, family });
  assert.deepEqual(checkLedger(data, family), {
    welcome: 20, growth: 22, wishes: 24, presence: 42, water: 6, totalEarned: 114,
    furnitureSpent: 26, accessorySpent: 30, totalSpent: 56, available: 58,
    furnitureOwned: 2, furnitureTotal: 15, accessoryOwned: 2, accessoryTotal: 5,
  });
  assert.deepEqual({ data, family }, before);
});

test("either failed journal excludes all of that pet's stars but keeps other pets and water", () => {
  const family = journals();
  for (const pet of ["puppy", "cat", "bunny"]) {
    family.growths[pet].points = 5;
    family.growths[pet].wish = { counts: [0, 1, 1] };
    family.diaries[pet].bonus = 12;
  }
  family.growths.puppy = { data: family.growths.puppy, error: true };
  family.diaries.cat = { data: family.diaries.cat, error: true };
  family.waterBonus = 6;
  const ledger = checkLedger(freshDecor(), family);
  assert.deepEqual([ledger.growth, ledger.wishes, ledger.presence, ledger.available], [10, 16, 12, 64]);
});

test("star ledger handles empty, exactly spent and fully collected rooms with a zero floor", () => {
  const family = journals();
  const empty = checkLedger(freshDecor(), family);
  assert.deepEqual([empty.furnitureOwned, empty.accessoryOwned, empty.totalSpent, empty.available], [0, 0, 0, 20]);
  assert.equal(checkLedger({ ...freshDecor(), owned: ["music"] }, family).available, 0);
  const full = checkLedger({ ...freshDecor(), owned: items, accessories: accessoryIds }, family);
  assert.equal(full.furnitureOwned, full.furnitureTotal);
  assert.equal(full.accessoryOwned, full.accessoryTotal);
  assert.equal(full.furnitureSpent, items.reduce((n, id) => n + catalog[id].price, 0));
  assert.equal(full.accessorySpent, accessoryIds.reduce((n, id) => n + accessories[id].price, 0));
  assert.equal(full.available, 0);
  const text = formatStarLedgerText(empty);
  assert.deepEqual(text.split("\n"), [
    "Aeri 暖星账本（五宠共享）",
    `可用 20 暖星 · 累计获得 20 · 已兑换 0（家具 0/${items.length} · 配饰 0/${accessoryIds.length}）`,
    "收支明细：入住 +20 · 成长 +0 · 心愿 +0 · 专注重逢 +0 · 喝水 +0",
  ]);
});

test("single purchase, enough stars, correct species and holiday only", () => {
  const start = freshDecor(),
    pay = (id) => buy(start, id, 0, "puppy", date(3));
  assert.equal(balance(start, 0), 20);
  assert.equal(pay("puppy"), start);
  assert.equal(pay("herbs"), start);
  assert.equal(buy(start, "cat", 80, "puppy", date(2)), start);
  assert.deepEqual(buy(start, "herbs", 0, "cat", date(5)).owned, ["herbs"]);
  const music = pay("music");
  assert.equal(balance(music, 0), 0);
  assert.equal(buy(music, "music", 50, "puppy", date(3)), music);
  assert.equal(buy(music, "vine", 0, "puppy", date(3)), music);
  assert.deepEqual(start.owned, []);
});
test("independent rooms, correct assets, reactions and rest", () => {
  let d = { ...freshDecor(), owned: [...pets, "frame"] };
  for (const [i, pet] of pets.entries()) {
    d = arrange(d, pet, pet, { x: 232 + i * 8, y: 116 });
    d = arrange(d, pet, "frame", { x: 44, y: 44 });
    const point = d.layouts[pet][pet];
    assert.equal(furnitureTrip(pet, point, 1).stop.action, catalog[pet].action);
    assert.equal(furnitureTrip(pet, point, 0.1).nap, true);
  }
  d = arrange(d, "cat", "frame");
  assert.equal(d.layouts.cat.frame, undefined);
  assert.ok(d.layouts.bunny.frame);
  assert.equal(arrange(d, "cat", "puppy", { x: 256, y: 120 }), d);
  assert.ok(validDecor(JSON.parse(JSON.stringify(d))));
  for (const id of items) {
    const { width, height } = PNG.sync.read(
      readFileSync(new URL("../../src/assets/studio/decor-" + id + ".png", import.meta.url)),
    );
    assert.deepEqual([width, height], [catalog[id].width, catalog[id].height], id);
  }
});
test("native grid, depth, collision avoidance and corrupt layout rejection", () => {
  const spot = nearest("cat", { x: 900, y: 900 }, {});
  assert.deepEqual(spot, { x: 280, y: 124 });
  assert.deepEqual(nearest("books", { x: -200, y: -300 }, {}), { x: 40, y: 96 });
  assert.deepEqual(nearest("frame", { x: 51, y: 51 }, {}), { x: 52, y: 52 });
  assert.deepEqual(nearest("rug", spot, {}), { x: 164, y: 128 });
  assert.ok(layer("cat", spot) > layer("books", { x: 240, y: 96 }));
  assert.ok(layer("rug", spot) < layer("books", spot));
  const d = { ...freshDecor(), owned: ["cat", "books"], layouts: { cat: { cat: spot } } };
  const moved = arrange(d, "cat", "books", spot);
  assert.notDeepEqual(moved.layouts.cat.books, spot);
  assert.ok(validDecor(moved));
  for (const bad of [
    null,
    { ...d, owned: ["cat", "cat"] },
    { ...d, owned: [] },
    { ...d, layouts: { cat: { books: spot, cat: spot } } },
    { ...d, layouts: { cat: { books: { x: 162, y: 124 } } } },
  ])
    assert.ok(!validDecor(bad));
});
test("cozy layouts use safe, non-overlapping anchors for each pet and prioritize the current holiday", () => {
  const owned = Object.freeze([...items].reverse());
  for (const pet of pets) {
    const { layout, placed, skipped } = cozyLayout(owned, pet, date(9));
    assert.deepEqual(placed, ["rug", pet, "tea", "books", "music", "vine", "frame", "moon"]);
    assert.deepEqual(skipped, ["lantern", "herbs", "wreath"]);
    assert.deepEqual(layout, {
      rug: { x: 164, y: 128 }, [pet]: { x: 268, y: 116 }, tea: { x: 108, y: 104 },
      books: { x: 48, y: 116 }, music: { x: 232, y: 104 }, vine: { x: 296, y: 48 },
      frame: { x: 48, y: 52 }, moon: { x: 172, y: 52 },
    });
    for (const id of placed) assert.ok(safePlacement(id, layout[id]));
    const result = autoArrange({ ...freshDecor(), owned }, pet, date(9));
    assert.deepEqual(result.data.layouts[pet], layout);
    assert.deepEqual(result.placed, placed);
    assert.deepEqual(result.skipped, skipped);
    assert.ok(validDecor(result.data), pet);

    const limited = owned.filter((id) => ![pet, "books", "moon", "rug"].includes(id));
    const sparse = cozyLayout(limited, pet, date(9));
    assert.deepEqual(sparse.placed, ["tea", "music", "vine", "frame", "lantern"]);
    assert.deepEqual(sparse.skipped, ["herbs", "wreath"]);
    assert.ok(validDecor({ ...freshDecor(), owned: limited, layouts: { [pet]: sparse.layout } }));
  }
});

test("holiday decorations use spare side walls in calendar order outside a festival", () => {
  const owned = ["wreath", "moon", "herbs", "lantern"];
  const { layout, placed, skipped } = cozyLayout(owned, "cat", date(3));
  assert.deepEqual(placed, ["lantern", "herbs", "moon"]);
  assert.deepEqual(layout.lantern, { x: 172, y: 52 });
  assert.deepEqual(skipped, ["wreath"]);
  assert.ok(validDecor({ ...freshDecor(), owned, layouts: { cat: layout } }));
});

test("full floor and walls leave overflow in the collection without blocking later pieces", (t) => {
  // All four real floor pieces fit. Simulate a wider player to exhaust the last floor spot.
  const music = catalog.music;
  t.after(() => { catalog.music = music; });
  catalog.music = { ...music, width: 108 };
  const data = { ...freshDecor(), owned: [...items] };
  const result = autoArrange(data, "puppy", date(5));
  assert.deepEqual(result.placed, ["rug", "puppy", "tea", "books", "vine", "frame", "herbs"]);
  assert.deepEqual(result.skipped, ["music", "lantern", "moon", "wreath"]);
  assert.deepEqual(Object.keys(result.data.layouts.puppy), result.placed);
  assert.equal(result.data.owned, data.owned);
  assert.ok(validDecor(result.data));
});

test("auto arrangement preserves other rooms and settings and is idempotent regardless of key order", () => {
  const empty = freshDecor();
  assert.equal(autoArrange(empty, "bunny", date(2)).data, empty);
  const cat = { cat: { x: 248, y: 104 } };
  const before = {
    owned: [...items], layouts: { cat, puppy: { books: { x: 52, y: 116 } } },
    wearing: { puppy: "red_scarf" }, accessories: ["red_scarf"], season: "summer", festive: false,
  };
  const original = structuredClone(before);
  const { changed, data } = autoArrange(before, "puppy", date(2));
  assert.ok(changed);
  assert.notEqual(data, before);
  assert.deepEqual(before, original);
  assert.ok(validDecor(data));
  assert.equal(data.layouts.cat, cat);
  for (const key of ["owned", "accessories", "wearing", "season", "festive"]) assert.equal(data[key], before[key]);
  const reversed = Object.fromEntries(Object.entries(data.layouts.puppy).reverse());
  for (const input of [data, { ...data, layouts: { cat, puppy: reversed } }]) {
    const again = autoArrange(input, "puppy", date(2));
    assert.equal(again.changed, false);
    assert.equal(again.data, input);
  }
  const moved = arrange(data, "puppy", "books", { x: 52, y: 116 });
  assert.deepEqual(autoArrange(moved, "puppy", date(2)).data, data);
});

test("local seasons and festival boundaries include leap day and New Year", () => {
  assert.deepEqual(
    Array.from({ length: 12 }, (_, i) => resolveSeason("auto", date(i + 1))),
    [
      "winter",
      "winter",
      "spring",
      "spring",
      "spring",
      "summer",
      "summer",
      "summer",
      "autumn",
      "autumn",
      "autumn",
      "winter",
    ],
  );
  assert.equal(resolveSeason("spring", date(12)), "spring");
  for (const [m, d, id] of [
    [1, 5, "wreath"],
    [1, 6, "lantern"],
    [2, 29, "lantern"],
    [3, 1],
    [5, 1, "herbs"],
    [6, 30, "herbs"],
    [7, 1],
    [9, 1, "moon"],
    [10, 31, "moon"],
    [11, 1],
    [12, 19],
    [12, 20, "wreath"],
  ])
    assert.equal(festival(date(m, d)), id);
});

test("shop and wardrobe affordability filters exclude owned and overpriced items", () => {
  const shop = ["puppy", "rug", "tea", "books", "music", "vine", "frame"];
  assert.deepEqual(filterShopPieces(shop, ["rug"], 12, false), shop);
  assert.deepEqual(
    filterShopPieces(shop, ["rug", "vine"], 12, true),
    shop.filter((id) => !["rug", "vine"].includes(id) && catalog[id].price <= 12),
  );
  assert.deepEqual(filterShopPieces(shop, [], 0, true), []);

  assert.deepEqual(filterShopAccessories(accessoryIds, ["red_scarf"], 12, false), accessoryIds);
  assert.deepEqual(
    filterShopAccessories(accessoryIds, ["red_scarf"], 12, true),
    accessoryIds.filter((id) => id !== "red_scarf" && accessories[id].price <= 12),
  );
  assert.deepEqual(filterShopAccessories(accessoryIds, accessoryIds, 999, true), []);
});

test("room summary formatters describe placement, accessory, season and festival cleanly", () => {
  assert.equal(
    formatRoomSummary({
      placedCount: 0,
      ownedCount: 0,
      season: "auto",
      resolvedSeason: "winter",
    }),
    "已摆放 0/0 件 · 未佩戴配饰 · 窗外冬季（自动）",
  );
  assert.equal(
    formatRoomSummary({
      placedCount: 5,
      ownedCount: 3,
      wearing: "sakura_clip",
      season: "spring",
      resolvedSeason: "spring",
      holiday: "moon",
    }),
    "已摆放 3/3 件 · 佩戴樱花小发夹 · 窗外春季 · 节日：中秋圆月",
  );
  assert.equal(
    formatRoomSummaryText({
      pet: "puppy",
      placedCount: 2,
      ownedCount: 4,
      wearing: "red_scarf",
      season: "auto",
      resolvedSeason: "autumn",
      holiday: "lantern",
    }),
    "小边牧的像素小屋（窗外秋季 · 自动）\n家具已摆放 2/4 件 · 配饰：暖红小围巾 · 节日：新春灯笼",
  );
  assert.equal(
    formatRoomSummaryText({
      pet: "cat",
      placedCount: -2,
      ownedCount: Number.NaN,
      season: "summer",
      resolvedSeason: "summer",
    }),
    "橘子猫的像素小屋（窗外夏季）\n家具已摆放 0/0 件 · 配饰：未佩戴",
  );
});
