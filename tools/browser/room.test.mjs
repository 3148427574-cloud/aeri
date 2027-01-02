import { readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import { hydrationTip, rollJournal, validJournal, week } from "../../src/systems/water/journal.ts";
import { createDefaultEmotion } from "../../src/systems/emotion/engine.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, webkit } from "playwright";
import { createServer } from "vite";
import { pets } from "../../src/systems/animation/animations.ts";
import { validDecor } from "../../src/systems/companion/decor.ts";
import { drawDailyFortune, formatFortuneText } from "../../src/systems/companion/fortune.ts";
import { grow, newGrowth, species } from "../../src/systems/companion/growth.ts";
import { dailyWish, keepsakes, localDay } from "../../src/systems/companion/wishes.ts";
import { TASKS_STORAGE_KEY, TASKS_UPDATED_EVENT, taskCheer } from "../../src/systems/companion/tasks.ts";

let server, browser, origin;
before(async () => {
  const engine = process.env.AERI_BROWSER ?? "chromium";
  assert.ok(engine === "chromium" || engine === "webkit", "AERI_BROWSER must be chromium or webkit");
  server = await createServer({
    server: { host: "127.0.0.1", port: 0, strictPort: false, open: false, hmr: false, watch: null },
    logLevel: "error",
  });
  await server.listen();
  origin = "http://127.0.0.1:" + server.httpServer.address().port;
  const headless = process.env.HEADED !== "1";
  browser = await { chromium, webkit }[engine].launch({
    headless,
    // Keep the Web Audio clock and scheduled fades running without a hardware output device.
    args: headless && engine === "chromium" ? ["--disable-audio-output"] : [],
  });
});
after(async () => {
  try {
    await browser?.close();
  } finally {
    await server?.close();
  }
});

async function studio(t) {
  const context = await browser.newContext({
    viewport: { width: 1030, height: 760 },
    serviceWorkers: "block",
  });
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  context.setDefaultTimeout(5000);
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  // Simulate upgrading preferences from before the lamp and layout controls.
  // A real reload must keep the changes, so seed once, not in an init script.
  const now = Date.now();
  const storage = { aeri_preferences: JSON.stringify({ state: { indoors: true, roam: false }, version: 0 }) };
  for (const pet of pets) {
    const g = newGrowth(pet);
    g.wish = {
      ...dailyWish(pet, g, localDay(now)),
      counts: pet === "cat" ? [1, 0, 0] : [2, 1, 1],
      completedAt: now,
    };
    storage["aeri_growth_v1_" + pet] = JSON.stringify(g);
  }
  // Storage is restricted to this temporary browser context and loopback origin.
  const p = await context.newPage();
  await p.goto(origin);
  // Let WebKit finish the lazy Studio import before the fixture reload.
  await p.getByRole("heading", { name: "外观装扮", exact: true }).waitFor();
  await p.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, storage);
  await p.reload();
  const room = p.getByRole("group", { name: "宠物的家", exact: true });
  await room.waitFor();
  return { p, room, initial: storage };
}

test("lamp follows theme, keyboard, reload, reset and undo", async (t) => {
  const { p, room } = await studio(t);
  const lamp = room.getByRole("switch", { name: "小屋台灯" });
  assert.equal(await lamp.isChecked(), false);
  await lamp.press("Space");
  assert.equal(await lamp.isChecked(), true);
  await p.getByTitle("切换到夜晚").click();
  assert.equal(await lamp.isChecked(), true);
  await lamp.click();
  await p.reload();
  assert.equal(await lamp.isChecked(), false);
  await p.getByTitle("切换到白天").click();
  assert.equal(await lamp.isChecked(), true);
  await p.getByText("恢复默认", { exact: true }).click();
  await room.waitFor({ state: "hidden" });
  await p.getByText("撤销恢复", { exact: true }).click();
  assert.equal(await lamp.isChecked(), true);
  await p.goto(origin + "/#paw");
  assert.equal(await lamp.isChecked(), true);
});

test("only unlocked items are movable, and layouts persist independently of journals", async (t) => {
  const { p, room, initial } = await studio(t);
  await p.goto(origin + "/#paw");
  const open = () => p.getByText("翻看手账", { exact: true }).click();
  const pick = (pet) => p.getByRole("button", { name: "切换到" + species[pet], exact: true }).click();
  const shelf = p.getByRole("region", { name: "像素纪念物" });
  const slot = (title) => room.getByLabel(title).getAttribute("data-slot");
  const place = (name, where) => shelf.getByLabel(name + "的摆放位置").selectOption({ label: where });
  await open();
  await place("飞盘", "垫旁");
  await place("铃铛", "收起");
  await p.reload();
  await open();
  assert.equal(await slot("飞盘 × 2"), "1");
  assert.equal(await slot("骨头 × 1"), "0");
  assert.equal(await room.getByLabel("铃铛 × 1").count(), 0);
  for (const pet of pets.slice(1)) {
    await pick(pet);
    await room.getByLabel(keepsakes[pet][0] + " × " + (pet === "cat" ? 1 : 2)).waitFor();
    assert.equal(await shelf.getByRole("combobox").count(), pet === "cat" ? 1 : 3);
    await place(keepsakes[pet][0], "矮柜");
  }
  await pick("puppy");
  assert.equal(await slot("飞盘 × 2"), "1");
  await p.getByRole("button", { name: "恢复摆放" }).click();
  assert.equal(await slot("铃铛 × 1"), "2");
  await pick("cat");
  assert.equal(await slot("毛线球 × 1"), "2");
  for (const pet of pets) {
    const key = "aeri_growth_v1_" + pet;
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), initial[key]);
  }
});

test("keepsake trips yield to manual previews and respect reduced motion", async (t) => {
  const { p, room, initial } = await studio(t);
  const sprite = (action) => p.locator('canvas[data-action="' + action + '"]');
  await room.getByLabel("骨头 × 1").click();
  await sprite("walk").waitFor();
  await sprite("wag_tail").waitFor();
  await p.getByLabel("预览动作").selectOption("stretch");
  await sprite("stretch").waitFor();
  await sprite("idle").waitFor();
  const windowView = room.locator("svg[viewBox='0 0 320 132']");
  await windowView.waitFor();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await windowView.waitFor({ state: "detached" });
  await room.getByLabel("骨头 × 1").click();
  assert.equal(await sprite("idle").count(), 1);
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aeri_growth_v1_puppy")),
    initial.aeri_growth_v1_puppy,
  );
});

test("items and lamp remain reachable in both room previews at narrow and wide sizes", async (t) => {
  const { p, room } = await studio(t);
  await p.getByRole("slider").first().press("End");
  for (const page of ["shirt", "paw"]) {
    await p.goto(origin + "/#" + page);
    await p.getByRole("heading", { level: 1, name: page === "shirt" ? "外观装扮" : "互动行为" }).waitFor();
    for (const width of [320, 390, 440, 590, 620, 621, 720, 721, 740, 900, 1030, 1040, 1041, 1240, 1700]) {
      await p.setViewportSize({ width, height: 760 });
      await room.scrollIntoViewIfNeeded();
      const scene = await room.boundingBox();
      assert.ok(
        Math.abs(scene.height - (scene.width * 132) / 320) < 1,
        page + " room art stretched at " + width + "px",
      );
      const toolbar =
        page === "paw"
          ? p.getByRole("button", { name: "樱花草地", exact: true })
          : p.getByRole("combobox", { name: "预览动作" }).locator("..");
      const box = await toolbar.boundingBox();
      // The left window frame starts at x=65 on the 320px room canvas.
      assert.ok(
        box.y + box.height <= scene.y || box.x + box.width <= scene.x + (scene.width * 65) / 320,
        page + " toolbar overlaps window at " + width + "px",
      );
      const buttons = room.locator("button");
      assert.equal(await buttons.count(), 4);
      const hidden = await buttons.evaluateAll((nodes) =>
        nodes
          .filter((node) => {
            const r = node.getBoundingClientRect();
            return !node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          })
          .map((node) => node.getAttribute("aria-label")),
      );
      assert.deepEqual(hidden, [], page + " at " + width + "px: " + hidden.join(", "));
    }
  }
});

test("quick poses replay from frame zero, follow the picker and skip idle on shuffle", async (t) => {
  const { p } = await studio(t);
  const now = Date.now();
  await p.clock.install({ time: now });
  await p.reload();
  const bar = p.getByRole("group", { name: "快速点播动作" });
  await bar.waitFor();
  await p.clock.pauseAt(now + 10000);
  const choose = p.getByLabel("预览动作");
  const sprite = p.getByTitle("点击跳跃").locator("canvas[data-action]");
  const click = (name) => bar.getByRole("button", { name, exact: true }).click();
  const check = async (id, label) => {
    assert.equal(await choose.inputValue(), id);
    assert.equal(await sprite.getAttribute("data-action"), id);
    assert.deepEqual(await bar.getByRole("button", { pressed: true }).allTextContents(), label ? [label] : []);
  };
  assert.equal(await bar.getByRole("button").count(), 9);
  assert.equal(await choose.locator("option").count(), 13);
  await check("idle", "待机");
  await click("伸懒腰");
  await check("stretch", "伸懒腰");
  await p.clock.runFor(500);
  assert.ok(Number(await sprite.getAttribute("data-frame")) > 0);
  await click("伸懒腰");
  assert.equal(await sprite.getAttribute("data-frame"), "0");
  await check("stretch", "伸懒腰");
  await click("跳跃");
  await check("bounce", "跳跃");
  await p.clock.runFor(800);
  await check("idle", "待机");
  await choose.selectOption("sleep");
  await check("sleep", "睡觉");
  await choose.selectOption("talking");
  await check("talking");
  await click("随机动作");
  const next = await choose.inputValue();
  assert.notEqual(next, "idle");
  assert.notEqual(next, "talking");
  assert.equal(await sprite.getAttribute("data-action"), next);
  await p.getByRole("button", { name: "布置小屋" }).click();
  assert.equal(await bar.count(), 0);
  await p.getByRole("button", { name: "完成布置" }).click();
  await check("idle", "待机");
});

test("quick poses fit the daytime stage and wrap within a 390px night preview", async (t) => {
  const { p } = await studio(t);
  const now = Date.now();
  await p.clock.install({ time: now });
  await p.reload();
  const bar = p.getByRole("group", { name: "快速点播动作" });
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.getByTitle("切换到樱花草地").click();
  await p.clock.pauseAt(now + 10000);
  for (const night of [false, true]) {
    if (night) {
      await p.setViewportSize({ width: 390, height: 844 });
      await p.getByTitle("切换到夜晚").click();
    }
    const name = night ? "思考" : "伸懒腰";
    await bar.getByRole("button", { name }).click();
    await p.clock.runFor(750);
    await p.mouse.move(0, 0);
    await p.getByRole("main").evaluate((el) => el.scrollTo(0, 0));
    assert.ok(await p.getByRole("main").evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.equal(await bar.getByRole("button", { name, pressed: true }).count(), 1);
    const rows = await bar.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const buttons = Array.from(el.querySelectorAll("button"), (button) => button.getBoundingClientRect());
      if (box.left < 0 || box.right > innerWidth || el.scrollWidth > el.clientWidth ||
        buttons.some((b) => b.left < box.left || b.right > box.right || b.height < 30)) {
        throw new Error("Quick pose buttons must fit the stage and be at least 30px tall");
      }
      return new Set(buttons.map((b) => b.top)).size;
    });
    assert.equal(rows, night ? 2 : 1);
    if (process.env.AERI_P23C_SHOTS === "1") await p.screenshot({
      animations: "disabled", path: night ? "tmp/p23c-pose-bar-night-390.png" : "tmp/p23c-pose-bar-day.png",
    });
  }
});

test("a custom avatar cannot inherit a built-in pet’s visit, preview or keepsakes", async (t) => {
  const { p, room, initial } = await studio(t);
  const choose = p.getByLabel("预览动作");
  await choose.selectOption("sleep");
  await p.locator('canvas[data-action="sleep"]').waitFor();
  await p.getByLabel("上传形象文件").setInputFiles("src/assets/studio/chick.png");
  await p.getByTitle("点击跳跃").locator("img").waitFor();
  const bar = p.getByRole("group", { name: "快速点播动作" });
  assert.equal(await bar.count(), 0);
  assert.equal(await room.locator("[data-slot]").count(), 0);
  await p.getByRole("button", { name: "橘子猫", exact: true }).click();
  assert.equal(await bar.getByRole("button", { name: "待机", pressed: true }).count(), 1);
  assert.equal(await choose.inputValue(), "idle");
  await room.getByLabel("毛线球 × 1").click();
  await p.locator("canvas[data-pet=cat][data-action=walk]").waitFor();
  await p.getByRole("button", { name: "自定义", exact: true }).click();
  await p.goto(origin + "/#paw");
  await p.getByText(/自定义形象不记录成长/).waitFor();
  await p.getByRole("button", { name: "摸摸", exact: true }).click();
  await p.getByRole("button", { name: "逗玩", exact: true }).click();
  assert.equal(await p.locator("[data-toy]").count(), 0);
  assert.equal(await room.locator("[data-slot]").count(), 0);
  await p.getByRole("button", { name: "切换到小边牧" }).click();
  await room.getByLabel("飞盘 × 2").waitFor();
  for (const pet of pets) {
    const key = "aeri_growth_v1_" + pet;
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), initial[key]);
  }
});

test("desktop sleep interrupts a room trip and switching pets cannot credit the old nap", async (t) => {
  const { p, room, initial } = await studio(t);
  await p.goto(origin + "/#paw");
  await p.getByLabel("自主动作频率").selectOption("off");
  const main = await p.context().newPage();
  await main.goto(origin + "/?window=main");
  await main.locator("canvas[data-pet=puppy]").waitFor();
  await p.bringToFront();
  await room.getByLabel("骨头 × 1").click();
  await p.locator("canvas[data-action=walk]").waitFor();
  assert.equal(await main.locator("canvas").getAttribute("data-action"), "idle");
  await p.getByRole("button", { name: "哄睡", exact: true }).click();
  for (const page of [main, p]) await page.locator("canvas[data-action=sleep]").waitFor();
  await room.getByLabel("飞盘 × 2").click();
  assert.equal(await p.locator("canvas").getAttribute("data-action"), "sleep");
  await p.getByRole("button", { name: "切换到橘子猫" }).click();
  for (const page of [main, p]) await page.locator("canvas[data-pet=cat][data-action=idle]").waitFor();
  await room.getByLabel("毛线球 × 1").waitFor();
  await p.getByRole("button", { name: "摸摸", exact: true }).click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("aeri_growth_v1_cat")).counts.pat === 1);
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aeri_growth_v1_puppy")),
    initial.aeri_growth_v1_puppy,
  );
});

test("a tired companion interrupts a visit without crediting play until it has rested", async (t) => {
  const { p, room, initial } = await studio(t);
  await p.clock.install();
  const record = JSON.parse(initial.aeri_growth_v1_puppy);
  record.mood = { value: { ...createDefaultEmotion(), energy: 0.11 }, at: Date.now() };
  record.wish = { ...record.wish, activity: "play", counts: [1, 0, 0], reward: 1 };
  delete record.wish.completedAt;
  await p.evaluate((g) => localStorage.setItem("aeri_growth_v1_puppy", JSON.stringify(g)), record);
  await p.goto(origin + "/#paw");
  await p.reload();
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")));
  const wish = p.getByRole("group", { name: "今日小心愿" });
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.getByText("累啦，先哄睡").waitFor();
  await room.getByLabel("飞盘 × 1").click();
  await p.locator("canvas[data-action=walk]").waitFor();
  await button("逗玩").click();
  assert.equal(await p.locator("[data-toy]").count(), 0);
  await p.locator("canvas[data-action=stretch]").waitFor();
  assert.deepEqual(await read(), record);
  await wish.getByText("先哄睡").click();
  await p.locator("canvas[data-action=sleep]").waitFor();
  await p.clock.runFor(10500);
  await wish.getByText("陪它玩").waitFor();
  assert.equal((await read()).counts.sleep, 1);
  assert.equal((await read()).counts.play, 0);
  assert.equal((await read()).wish.completedAt, undefined);
  await wish.getByText("陪它玩").click();
  await room.getByLabel("骨头 × 1").waitFor();
  assert.equal((await read()).counts.play, 1);
  assert.deepEqual((await read()).wish.counts, [1, 1, 0]);
});

test("the completed wish reveals the actual gift or its storage control without changing ownership", async (t) => {
  const { p, room, initial } = await studio(t);
  await p.setViewportSize({ width: 390, height: 610 });
  await p.goto(origin + "/#paw");
  await p.getByTitle("切换到樱花草地").click();
  const wish = p.getByRole("group", { name: "今日小心愿" });
  const focused = async (locator) => {
    await locator.evaluate((e) => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    assert.ok(
      await locator.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return document.activeElement === el && r.y >= 0 && r.bottom <= innerHeight;
      }),
    );
  };
  await wish.getByRole("button", { name: "去小屋" }).click();
  const gift = room.getByLabel("飞盘 × 2");
  await focused(gift);
  await p.getByText("翻看手账", { exact: true }).click();
  const place = p.getByLabel("飞盘的摆放位置");
  await place.selectOption({ label: "收起" });
  await p.getByRole("button", { name: /收起/, expanded: true }).click();
  await place.waitFor({ state: "detached" });
  await wish.getByRole("button", { name: "摆放礼物" }).click();
  await focused(place);
  assert.equal(await gift.count(), 0);
  await place.selectOption({ label: "矮柜" });
  await wish.getByRole("button", { name: "找礼物" }).press("Enter");
  await focused(gift);
  assert.equal(await gift.getAttribute("data-slot"), "2");
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aeri_growth_v1_puppy")),
    initial.aeri_growth_v1_puppy,
  );
});

test("repeated calls keep a walk in progress and a new target uses the visible position", async (t) => {
  const { p, room, initial } = await studio(t);
  const button = p.getByTitle("点击跳跃");
  const item = (title) => room.getByLabel(title);
  await item("铃铛 × 1").click();
  await p.locator('canvas[data-action="walk"]').waitFor();
  // Hold the dog one fifth of the way from 50% to 61%. Both gifts on
  // the right are still ahead of it, even though the shelf is nearer.
  await button.evaluate(async (el) => {
    const move = el.getAnimations().find((a) => a.transitionProperty === "left");
    if (!move) throw Error("missing walk transition");
    move.pause();
    await move.ready;
    move.currentTime = move.effect.getTiming().duration * 0.2;
  });
  await item("铃铛 × 1").click();
  await button.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  assert.equal(await p.locator("canvas").getAttribute("data-action"), "walk");
  await item("飞盘 × 2").click();
  await p.waitForFunction(() => document.querySelector("canvas").closest("button").style.left === "56%");
  assert.equal(await button.evaluate((el) => el.style.scale.split(" ")[0]), "1");
  await p.locator('canvas[data-action="bounce"]').waitFor();
  await p.locator('canvas[data-action="idle"]').waitFor();
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aeri_growth_v1_puppy")),
    initial.aeri_growth_v1_puppy,
  );
});

test("hiding settings cancels visits and pauses the manual preview without losing its place", async (t) => {
  const { p, room, initial } = await studio(t);
  await p.clock.install();
  // Simulate a visibilitychange in either engine without relying on OS focus.
  const hide = (hidden) =>
    p.evaluate((value) => {
      Object.defineProperty(document, "hidden", { configurable: true, value });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  const sky = room.locator("svg[viewBox='0 0 320 132']");
  const preview = p.locator("canvas");
  await room.getByLabel("骨头 × 1").click();
  await p.locator("canvas[data-action=walk]").waitFor();
  await hide(true);
  await p.locator("canvas[data-action=idle]").waitFor();
  await hide(false);
  await sky.waitFor();
  await p.getByLabel("预览动作").selectOption("sleep");
  await p.clock.runFor(950);
  await hide(true);
  const frame = await preview.getAttribute("data-frame");
  assert.ok(Number(frame) > 0);
  await p.clock.runFor(6000);
  assert.equal(await preview.getAttribute("data-action"), "sleep");
  assert.equal(await preview.getAttribute("data-frame"), frame);
  assert.equal(await sky.count(), 0);
  await hide(false);
  await sky.waitFor();
  await p.clock.runFor(3500);
  assert.equal(await preview.getAttribute("data-action"), "idle");
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aeri_growth_v1_puppy")),
    initial.aeri_growth_v1_puppy,
  );
});

test("entering the room by keyboard puts its controls next in the tab order", async (t) => {
  const { p, room, initial } = await studio(t);
  // macOS WebKit uses Option+Tab to include buttons in keyboard navigation.
  const tab = process.platform === "darwin" && browser.browserType() === webkit ? "Alt+Tab" : "Tab";
  await p.emulateMedia({ reducedMotion: "reduce" });
  for (const page of ["shirt", "paw"]) {
    await p.goto(origin + "/#" + page);
    await p.getByRole("heading", { level: 1, name: page === "shirt" ? "外观装扮" : "互动行为" }).waitFor();
    await p.getByTitle("切换到樱花草地").press("Enter");
    await p.getByTitle("切换到宠物的家").press("Enter");
    const lamp = room.getByRole("switch", { name: "小屋台灯" });
    await p.keyboard.press(tab);
    assert.ok(await lamp.evaluate((el) => document.activeElement === el), page + " skipped the lamp");
    const lit = await lamp.isChecked();
    await p.keyboard.press("Space");
    assert.equal(await lamp.isChecked(), !lit);
    await p.keyboard.press(tab);
    const gift = room.getByLabel("飞盘 × 2");
    assert.ok(await gift.evaluate((el) => document.activeElement === el));
    await p.keyboard.press("Enter");
    assert.equal(await gift.locator("svg").evaluate((el) => el.getAnimations().length), 0);
    assert.equal(await p.locator("canvas").getAttribute("data-action"), "idle");
    if (page === "shirt") {
      await p.getByRole("button", { name: /预览.*跳跃/ }).press("Enter");
      await p.locator("canvas[data-action=bounce]").waitFor();
    }
  }
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aeri_growth_v1_puppy")),
    initial.aeri_growth_v1_puppy,
  );
});

test("a low-energy room nap keeps the care hint and never counts as real sleep", async (t) => {
  const { p, room, initial } = await studio(t);
  await p.clock.install();
  const record = JSON.parse(initial.aeri_growth_v1_puppy);
  record.mood = { value: { ...createDefaultEmotion(), energy: 0.11 }, at: Date.now() };
  await p.evaluate((g) => localStorage.setItem("aeri_growth_v1_puppy", JSON.stringify(g)), record);
  await p.goto(origin + "/#paw");
  await p.reload();
  const panel = p.getByRole("region", { name: "和桌宠互动" });
  const frequency = p.getByLabel("自主动作频率");
  const sprite = (action) => panel.locator("canvas[data-action=" + action + "]");
  await frequency.selectOption("often");
  await p.getByRole("switch", { name: "自主漫游" }).click();
  // The preference controls can be a full page below the room.
  await room.scrollIntoViewIfNeeded();
  await room.locator("svg[viewBox='0 0 320 132']").waitFor();
  // All delay jitter puts the tired puppy in its nap by this point.
  await p.clock.runFor(7000);
  await sprite("sleep").waitFor();
  assert.equal(await panel.getByRole("status").innerText(), "累啦，先哄睡");
  assert.ok(await panel.getByRole("button", { name: "哄睡" }).isEnabled());
  await frequency.selectOption("off");
  await sprite("idle").waitFor();
  await room.getByLabel("骨头 × 1").click();
  await sprite("walk").waitFor();
  await p.clock.runFor(7000);
  await sprite("idle").waitFor();
  assert.equal(await p.evaluate(() => localStorage.getItem("aeri_growth_v1_puppy")), JSON.stringify(record));
});

test("appearance reset and undo preserve individual layouts across open studio tabs", async (t) => {
  const { p, room, initial } = await studio(t);
  const journal = await p.context().newPage();
  await journal.goto(origin + "/#paw");
  await journal.getByText("翻看手账", { exact: true }).click();
  await journal.getByLabel("飞盘的摆放位置").selectOption({ label: "垫旁" });
  await room.locator('[data-slot="1"][aria-label="飞盘 × 2"]').waitFor();
  await p.getByRole("button", { name: "橘子猫", exact: true }).click();
  await journal.getByLabel("毛线球的摆放位置").selectOption({ label: "矮柜" });
  await room.locator('[data-slot="2"][aria-label="毛线球 × 1"]').waitFor();

  const readLayouts = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem("aeri_preferences")).state.layouts);
  const saved = await readLayouts();
  const remote = journal.getByRole("group", { name: "宠物的家", exact: true });
  await p.getByTitle("切换到夜晚").click();
  await remote.getByRole("switch", { checked: true }).click();
  await room.getByRole("switch", { checked: false }).waitFor();
  await p.getByText("恢复默认", { exact: true }).click();
  await remote.waitFor({ state: "hidden" });
  await journal.locator("canvas[data-pet=puppy]").waitFor();
  assert.deepEqual(await readLayouts(), saved);
  await p.getByText("撤销恢复", { exact: true }).click();
  await remote.locator('[data-slot="2"][aria-label="毛线球 × 1"]').waitFor();
  assert.equal(await remote.getByRole("switch").isChecked(), false);
  await p.getByTitle("切换到白天").waitFor();

  await journal.reload();
  await remote.locator('[data-slot="2"][aria-label="毛线球 × 1"]').waitFor();
  await journal.getByRole("button", { name: "切换到小边牧" }).click();
  await room.locator('[data-slot="1"][aria-label="飞盘 × 2"]').waitFor();
  for (const pet of ["puppy", "cat"]) {
    const key = "aeri_growth_v1_" + pet;
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), initial[key]);
  }
});

test("all fifteen unlocked keepsakes sit on the same baseline in their room tiles", async (t) => {
  const { p, room } = await studio(t);
  // Start with the partially collected cat so locked items are never shown early.
  await p.getByRole("button", { name: species.cat, exact: true }).click();
  assert.equal(await room.locator("[data-slot]").count(), 1);
  await p.evaluate(() => {
    const cat = JSON.parse(localStorage.getItem("aeri_growth_v1_cat"));
    cat.wish.counts = [1, 1, 1];
    localStorage.setItem("aeri_growth_v1_cat", JSON.stringify(cat));
  });
  await p.reload();
  for (const pet of pets) {
    await p.getByRole("button", { name: species[pet], exact: true }).click();
    for (const [slot, name] of keepsakes[pet].entries()) {
      const gift = room.locator('[data-slot="' + slot + '"]');
      assert.ok((await gift.getAttribute("aria-label")).startsWith(name + " × "));
      const baseline = await gift.locator("svg").evaluate((svg) => {
        const box = svg.getBBox();
        return box.y + box.height;
      });
      assert.equal(baseline, 15, name + " should rest above the contact shadow");
    }
  }
});

test("room hints fit a small scene and follow hover, keyboard focus and lamp state", async (t) => {
  const { p, room } = await studio(t);
  await p.setViewportSize({ width: 320, height: 610 });
  await p.goto(origin + "/#paw");
  await p.getByRole("heading", { name: "互动行为" }).waitFor();
  const lamp = room.getByRole("switch", { name: "小屋台灯" });
  const hint = room.locator("span[aria-hidden=true]");
  const expectHint = async (label) => {
    await hint.waitFor();
    assert.equal(await hint.innerText(), label);
    const box = await hint.boundingBox();
    const scene = await room.boundingBox();
    assert.ok(box.x >= scene.x && box.y >= scene.y);
    assert.ok(box.x + box.width <= scene.x + scene.width && box.y + box.height <= scene.y + scene.height);
  };
  for (const name of ["飞盘 × 2", "骨头 × 1", "铃铛 × 1"]) {
    const gift = room.getByRole("button", { name });
    await gift.hover();
    assert.equal(await gift.getAttribute("title"), null);
    await expectHint(name);
    await p.keyboard.press("Escape");
    await hint.waitFor({ state: "hidden" });
  }
  await p.mouse.move(0, 0);
  await lamp.focus();
  await expectHint("点亮台灯");
  await lamp.press("Space");
  await expectHint("关掉台灯");
  await lamp.press("Escape");
  await hint.waitFor({ state: "hidden" });
  assert.ok(await lamp.evaluate((el) => el === document.activeElement));
});

test("scrolling past the room pauses the preview and returning re-enables gift visits", async (t) => {
  const { p, room, initial } = await studio(t);
  await p.setViewportSize({ width: 590, height: 460 });
  await p.clock.install();
  await p.goto(origin + "/#paw");
  await p.reload();
  const sky = room.locator("svg[viewBox='0 0 320 132']");
  const preview = p.locator("canvas");
  const main = p.getByRole("main");
  await room.scrollIntoViewIfNeeded();
  await sky.waitFor();
  await room.getByLabel("骨头 × 1").click();
  await p.locator("canvas[data-action=walk]").waitFor();
  await main.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await sky.waitFor({ state: "detached", timeout: 2000 });
  assert.equal(await preview.getAttribute("data-action"), "idle");
  const frame = await preview.getAttribute("data-frame");
  await p.clock.runFor(1800);
  assert.equal(await preview.getAttribute("data-frame"), frame);
  await room.scrollIntoViewIfNeeded();
  await sky.waitFor();
  await room.getByLabel("飞盘 × 2").press("Enter");
  await p.locator("canvas[data-action=walk]").waitFor();
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aeri_growth_v1_puppy")),
    initial.aeri_growth_v1_puppy,
  );
});

test("choosing the action already playing in a room visit starts a full manual preview", async (t) => {
  const { p, room } = await studio(t);
  await p.clock.install();
  await p.reload();
  await room.getByLabel("骨头 × 1").click();
  await p.locator("canvas[data-action=walk]").waitFor();
  await p.clock.runFor(1900);
  const preview = p.getByLabel("预览动作");
  const sprite = p.locator("canvas");
  assert.equal(await sprite.getAttribute("data-action"), "wag_tail");
  assert.equal(await preview.inputValue(), "idle");

  // The visit has less than a second left. A deliberate replay lasts 1920 ms.
  await preview.selectOption("wag_tail");
  await p.clock.runFor(1000);
  assert.equal(await sprite.getAttribute("data-action"), "wag_tail");
  assert.equal(await preview.inputValue(), "wag_tail");
  await p.clock.runFor(1100);
  await p.locator("canvas[data-action=idle]").waitFor();
  assert.equal(await preview.inputValue(), "idle");
});

test("a temporary journal read failure cannot replace the pet's existing collection on recovery", async (t) => {
  const { p, room, initial } = await studio(t);
  // Restrict the failure to one pet in this isolated context. The saved bytes
  // still exist, but neither the initial read nor the first pat can see them.
  await p.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (key === "aeri_growth_v1_puppy") throw new Error("temporarily unavailable");
      return read.call(this, key);
    };
    window.restoreJournal = () => (Storage.prototype.getItem = read);
  });
  await p.goto(origin + "/#paw");
  await p.reload();
  const warning = p.getByText(/本机存档无法读写/);
  await warning.waitFor();
  const pat = p.getByRole("button", { name: "摸摸", exact: true });
  await pat.click();
  await p
    .getByText(/你摸了摸我的头/)
    .first()
    .waitFor();
  const original = await p.evaluate(() => {
    window.restoreJournal();
    return localStorage.getItem("aeri_growth_v1_puppy");
  });
  assert.equal(original, initial.aeri_growth_v1_puppy);
  await pat.click();
  await warning.waitFor({ state: "hidden" });
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")));
  assert.deepEqual(saved.wish, JSON.parse(original).wish);
  assert.equal(saved.counts.pat, 2);
  assert.equal(saved.points, 1);
  await room.getByLabel("飞盘 × 2").waitFor();
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aeri_growth_v1_cat")),
    initial.aeri_growth_v1_cat,
  );
});

test("an unsaved pat survives another tab saving the same pet without bypassing its cooldown", async (t) => {
  const { p, initial } = await studio(t);
  const other = await p.context().newPage();
  await other.goto(origin + "/#paw");
  await p.goto(origin + "/#paw");
  const pat = (page) => page.getByRole("button", { name: "摸摸", exact: true }).click();
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")));
  await p.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "aeri_growth_v1_puppy") {
        Storage.prototype.setItem = write;
        throw new Error("one failed write");
      }
      return write.call(this, key, value);
    };
  });
  await pat(p);
  const warning = p.getByText(/本机存档无法读写/);
  await warning.waitFor();
  assert.deepEqual(await read(), JSON.parse(initial.aeri_growth_v1_puppy));
  await pat(other);
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")).counts.pat === 1);
  await pat(p);
  await warning.waitFor({ state: "hidden" });
  const saved = await read();
  assert.equal(saved.counts.pat, 3);
  assert.equal(saved.points, 1);
  assert.deepEqual(saved.wish, JSON.parse(initial.aeri_growth_v1_puppy).wish);
});

test("an earlier local date keeps the collection visible and waits for the wish day", async (t) => {
  const { p, room, initial } = await studio(t);
  // Change the isolated page's clock only. No system clock or real journal is touched.
  const day = new Date(2026, 11, 30, 12);
  await p.clock.install({ time: day });
  const record = JSON.parse(initial.aeri_growth_v1_puppy);
  record.wish = { day: localDay(+day) + 1, activity: "pat", reward: 1, counts: [1, 0, 0] };
  await p.evaluate((g) => localStorage.setItem("aeri_growth_v1_puppy", JSON.stringify(g)), record);
  await p.goto(origin + "/#paw");
  await p.reload();
  const wish = p.getByRole("group", { name: "今日小心愿" });
  await wish.getByText(/本机日期早于手账/).waitFor();
  assert.equal(await wish.getByRole("button").count(), 0);
  await room.getByLabel("飞盘 × 1").waitFor();
  await p.getByRole("button", { name: "摸摸", exact: true }).click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")).counts.pat === 1);
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")).wish);
  assert.deepEqual(await read(), record.wish);
  await p.clock.setSystemTime(new Date(2026, 11, 31, 12));
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await wish.getByRole("button", { name: "摸摸它" }).click();
  await room.getByLabel("骨头 × 1").waitFor();
  assert.deepEqual((await read()).counts, [1, 1, 0]);
});

async function desktopPet(p, daysAway = 0) {
  const at = +new Date(2026, 11, 30, 14);
  await p.evaluate(
    ({ at, daysAway }) => {
      const prefs = JSON.parse(localStorage.getItem("aeri_preferences"));
      prefs.state.size = 150;
      localStorage.setItem("aeri_preferences", JSON.stringify(prefs));
      const puppy = JSON.parse(localStorage.getItem("aeri_growth_v1_puppy"));
      puppy.wish = {
        day: Math.floor(Date.UTC(2026, 11, 30) / 86400000),
        activity: "play",
        counts: [1, 0, 0],
        reward: 1,
      };
      localStorage.setItem("aeri_growth_v1_puppy", JSON.stringify(puppy));
      if (daysAway)
        localStorage.setItem(
          "aeri_presence_v1_puppy",
          JSON.stringify({
            seen: at - daysAway * 86400000,
            sessions: 0,
            minutes: 0,
            entries: [],
            signals: [],
          }),
        );
    },
    { at, daysAway },
  );
  const main = await p.context().newPage();
  await main.setViewportSize({ width: 260, height: 280 });
  await main.emulateMedia({ reducedMotion: "reduce" });
  await main.clock.install({ time: new Date(at) });
  await main.goto(origin + "/?window=main");
  await main.locator("canvas[data-pet=puppy]").waitFor();
  await main.waitForFunction(() => !!JSON.parse(localStorage.getItem("aeri_presence_v1_puppy"))?.seen);
  return { main, at };
}

test("the desktop offers a real gift, only answering grants growth and fulfills a matching wish", async (t) => {
  const { p } = await studio(t);
  const { main } = await desktopPet(p);
  await main.clock.fastForward(21000);
  const note = main.locator('[data-signal="gift"]');
  await note.waitFor();
  const box = await note.boundingBox();
  assert.ok(box.y >= 0 && box.width <= 212 && box.height <= 76 && box.x >= 24, JSON.stringify(box));
  const read = () => main.evaluate(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")));
  assert.equal((await read()).points, 0);
  await note.getByRole("button", { name: "陪它玩" }).click();
  assert.equal(await main.locator('[data-desktop-toy="飞盘"]').count(), 1);
  await main.getByText(/心愿达成！送你「骨头」/).waitFor();
  assert.deepEqual((await read()).wish.counts, [1, 1, 0]);
  assert.equal((await read()).counts.play, 1);
  await main.reload();
  await main.clock.fastForward(24000);
  assert.equal(await note.count(), 0);
});

test("a week apart is remembered once, then greeting and growth reunion do not double up", async (t) => {
  const { p } = await studio(t);
  const { main } = await desktopPet(p, 8);
  const greeting = main.locator('[data-signal="return"]');
  await greeting.waitFor();
  await main.getByRole("button", { name: "摸摸", exact: true }).evaluate((b) => b.click());
  await main.waitForFunction(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")).counts.pat === 1);
  await main.reload();
  await main.clock.fastForward(9000);
  assert.equal(await main.locator(".bubble-area button").count(), 0);
  const entries = await main.evaluate(
    () => JSON.parse(localStorage.getItem("aeri_presence_v1_puppy")).entries,
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].days, 8);
});

test("focus is owned by the live pet, suppresses invites and saves only elapsed minutes once", async (t) => {
  const { p, initial } = await studio(t);
  await p.goto(origin + "/#paw");
  const { main } = await desktopPet(p);
  const begin = p.getByRole("button", { name: "开始陪伴" });
  await p.getByRole("button", { name: "15 分钟", exact: true }).click();
  await begin.click();
  const clock = main.getByRole("timer");
  await clock.waitFor();
  await main.clock.fastForward(30000);
  assert.equal(await main.locator("[data-signal]").count(), 0);
  await main.getByRole("button", { name: "结束专注" }).click();
  await begin.waitFor();
  const diary = () => main.evaluate(() => JSON.parse(localStorage.getItem("aeri_presence_v1_puppy")));
  assert.equal((await diary()).sessions, 0);
  await begin.click();
  await clock.waitFor();
  await main.clock.fastForward(901000);
  await main.getByText(/陪你专注了15分钟/).waitFor();
  await begin.waitFor();
  assert.equal((await diary()).minutes, 15);
  await begin.click();
  await clock.waitFor();
  await main.clock.fastForward(185000);
  await p.getByRole("button", { name: "切换到橘子猫" }).click();
  await main.locator("canvas[data-pet=cat]").waitFor();
  await clock.waitFor({ state: "detached" });
  await begin.waitFor();
  const d = await diary();
  assert.deepEqual([d.sessions, d.minutes], [2, 18]);
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aeri_growth_v1_cat")),
    initial.aeri_growth_v1_cat,
  );
  await p.getByRole("button", { name: "切换到小边牧" }).click();
  await p.getByText("翻看手账", { exact: true }).click();
  await p
    .getByText(/一起专注了 15 分钟/)
    .last()
    .waitFor();
});

test("focus tags survive a desktop reload, personalize the break and refresh today's summary", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const { main } = await desktopPet(p);
  const tags = p.getByRole("group", { name: "专注主题" });
  const study = tags.getByRole("button", { name: "学习" });
  const pressed = tags.locator('[aria-pressed="true"]');
  const empty = p.getByText("今日还没开始专注，选个时长一起静静吧");
  await empty.waitFor();
  assert.deepEqual(await tags.getByRole("button").allTextContents(), ["学习", "写作", "编码", "阅读"]);
  assert.equal(await pressed.count(), 0);
  await tags.getByText("编码").click();
  await study.click();
  assert.deepEqual(await pressed.allTextContents(), ["学习"]);
  await study.click();
  assert.equal(await pressed.count(), 0);
  await study.click();
  await p.getByRole("button", { name: "25 分钟", exact: true }).click();
  await p.getByRole("button", { name: "开始陪伴" }).click();
  const timer = main.getByRole("timer");
  await timer.waitFor();
  await p.getByText("小边牧正在安静陪你学习，切换伙伴会结束本次专注。").waitFor();
  await main.clock.fastForward(2000);
  assert.match(await timer.innerText(), /^学习 · 24:\d\d$/);
  const badge = main.getByRole("button", { name: "结束专注" });
  const box = await badge.boundingBox();
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 260 && box.y + box.height <= 280);
  assert.ok(await badge.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
  if (process.env.AERI_P9A_SHOTS)
    await main.screenshot({ animations: "disabled", path: "tmp/p9a-desktop-focus-tag.png" });
  await main.clock.fastForward(65000);
  const saved = await main.evaluate(() => JSON.parse(localStorage.aeri_focus_v1));
  assert.equal(saved.tag, "study");
  assert.ok(saved.elapsed >= 60000);
  await main.reload();
  await timer.waitFor();
  assert.match(await timer.innerText(), /^学习 · 23:\d\d$/);
  await main.clock.fastForward(25 * 60000 - saved.elapsed + 1000);
  const note = main.locator('[data-signal="focus-done"]');
  await note.getByText(/陪你学习了25分钟，松松肩吧。/).waitFor();
  for (const name of ["一起伸懒腰", "喝口水"]) await note.getByRole("button", { name }).waitFor();
  assert.equal(await main.evaluate(() => localStorage.getItem("aeri_focus_v1")), null);
  const summary = p.getByText("今日已专注 25 分钟 · 1 次");
  await summary.waitFor();
  await tags.waitFor();
  assert.equal(await pressed.count(), 0);
  await study.click();
  await tags.evaluate(el => el.closest("section").scrollIntoView({ block: "center" }));
  if (process.env.AERI_P9A_SHOTS)
    await p.screenshot({ animations: "disabled", path: "tmp/p9a-presence-tags.png" });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(origin + "/#gear");
  await p.getByRole("switch", { name: "深色模式" }).click();
  await p.locator('html[data-night="true"]').waitFor();
  await p.goto(origin + "/#paw");
  await study.click();
  assert.ok(await tags.evaluate(el => {
    const buttons = Array.from(el.children);
    const section = el.closest("section");
    return section.scrollWidth <= section.clientWidth && buttons.every(button =>
      button.offsetTop === buttons[0].offsetTop && button.scrollWidth <= button.clientWidth &&
      button.scrollHeight <= button.clientHeight);
  }));
  assert.ok(await summary.evaluate(el => el.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight))));
  await p.getByRole("button", { name: "开始陪伴" }).click();
  await p.getByRole("timer").waitFor();
  assert.ok(await p.getByRole("timer").evaluate(el => {
    const section = el.closest("section");
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set(Array.from(range.getClientRects(), rect => rect.top));
    return section.scrollWidth <= section.clientWidth && lines.size === 1;
  }));
  await badge.click();
  await tags.waitFor();
  await main.clock.fastForward(10 * 3600000);
  await empty.waitFor();
});

test("focus week shows all five diaries, aligned bars and readable day and narrow night layouts", async (t) => {
  const { p } = await studio(t);
  await p.clock.install({ time: new Date(2027, 0, 1, 23, 59) });
  const focus = (daysAgo, minutes) => ({
    kind: "focus", at: +new Date(2027, 0, 1 - daysAgo, 12), minutes, complete: minutes >= 15,
  });
  await p.evaluate((diaries) => {
    for (const [pet, entries] of Object.entries(diaries)) {
      localStorage.setItem("aeri_presence_v1_" + pet, JSON.stringify({
        entries, signals: [], sessions: entries.length, minutes: entries.reduce((sum, e) => sum + e.minutes, 0),
      }));
    }
  }, {
    puppy: [focus(1, 15), focus(6, 25)], cat: [focus(0, 25), focus(4, 45)],
    bunny: [focus(3, 5)], panda: [focus(2, 25)], chick: [focus(0, 15)],
  });
  await p.goto(origin + "/#paw");
  await p.reload();
  const week = p.getByRole("region", { name: "近 7 天专注" });
  const days = week.getByRole("listitem");
  await week.getByText("共 155 分钟 · 7 次 · 6 天").waitFor();
  await week.getByText("连伴 5 天").waitFor();
  await week.getByText("最常相伴：橘子猫（70 分钟）").waitFor();
  assert.deepEqual(await days.locator("b").allTextContents(), ["25m", "", "45m", "5m", "25m", "15m", "40m"]);
  assert.deepEqual(await days.locator("span:last-child").allTextContents(), [..."六日一二三四今"]);
  const labels = await days.evaluateAll(items => items.map(el => el.title === el.ariaLabel && el.title));
  assert.ok(labels.every(Boolean));
  assert.match(labels[1], /12月27日.*周日.*未专注/);
  assert.match(labels[6], /今天.*1月1日.*专注 40 分钟，2 次/);
  for (const task of ["读完手边的两章书", "整理本周的笔记", "给薄荷浇水"]) await addDeskTask(p, task);
  await deskTasks(p).getByRole("checkbox").first().check();
  await p.mouse.move(0, 0);

  async function layout(width, height, file) {
    await p.setViewportSize({ width, height });
    await p.getByRole("heading", { name: "陪伴时光" }).evaluate(el => {
      el.scrollIntoView({ block: "start" });
      el.closest("main").scrollBy(0, -14);
    });
    assert.ok(await week.evaluate(el => {
      const group = el.parentElement;
      return [el.closest("main"), group, ...group.querySelectorAll("*")].every(node =>
        !node.clientWidth || node.scrollWidth <= node.clientWidth + 1);
    }));
    const columns = await days.evaluateAll(items => items.map(el => {
      const track = el.querySelector("span");
      const bar = track.querySelector("i");
      return {
        width: el.offsetWidth, bottom: track.getBoundingClientRect().bottom,
        height: bar ? bar.offsetHeight : parseFloat(getComputedStyle(track, "::after").height),
      };
    }));
    assert.deepEqual(columns.map(col => col.height), [21, 3, 38, 6, 21, 13, 34]);
    assert.ok(columns.every(col => col.bottom === columns[0].bottom && Math.abs(col.width - columns[0].width) <= 1));
    const contrast = await week.evaluate(el => {
      // Resolve theme color-mix() values to sRGB against the actual card background.
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      function luminance(color) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, c => c / 255)
          .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      function ratio(node) {
        let surface = node.matches("i") ? node.parentElement : node;
        while (getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)") surface = surface.parentElement;
        const bg = luminance(getComputedStyle(surface).backgroundColor);
        const fg = luminance(getComputedStyle(node)[node.matches("i") ? "backgroundColor" : "color"]);
        return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      }
      const minimum = selector => Math.min(...Array.from(el.querySelectorAll(selector), ratio));
      return { text: minimum("header > *, [role=group] button, li b, li span:last-child"), bars: minimum("li i") };
    });
    assert.ok(contrast.text >= 4.5 && contrast.bars >= 3, JSON.stringify(contrast));
    if (process.env.AERI_P15B_SHOTS)
      await p.screenshot({ animations: "disabled", path: "tmp/p15b-focus-" + file + ".png" });
  }
  await layout(1120, 680, "day");
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await layout(390, 800, "night-390");

  await p.clock.fastForward(61000);
  await week.getByText("共 130 分钟 · 6 次 · 5 天").waitFor();
  await week.getByText("连伴 5 天").waitFor();
  assert.match(await days.last().getAttribute("aria-label"), /今天.*1月2日.*未专注/);
  await p.getByRole("button", { name: "开始陪伴" }).click();
  await p.getByRole("timer").waitFor();
  await p.clock.fastForward(181000);
  await p.getByRole("button", { name: "结束专注" }).click();
  await week.getByText("共 133 分钟 · 7 次 · 6 天").waitFor();
  await week.getByText("连伴 6 天").waitFor();
  assert.equal(await days.last().locator("b").innerText(), "3m");
});

test("focus week filters by partner, copies the selected report and resets an expired scope", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.clock.install({ time: new Date(2027, 0, 1, 23, 59) });
  await p.evaluate(() => {
    const diaries = {
      puppy: [[2, 15], [0, 25]], cat: [[4, 15], [2, 15], [1, 25], [0, 15]],
      bunny: [[3, 45]], panda: [[5, 30]], chick: [[6, 10]],
    };
    for (const [pet, sessions] of Object.entries(diaries)) {
      const entries = sessions.map(([age, minutes]) => ({
        kind: "focus", at: +new Date(2027, 0, 1 - age, 12), minutes, complete: minutes >= 15,
      }));
      localStorage.setItem("aeri_presence_v1_" + pet, JSON.stringify({
        entries, signals: [], sessions: entries.length, minutes: entries.reduce((sum, e) => sum + e.minutes, 0),
      }));
    }
  });
  await p.goto(origin + "/#paw");
  await p.reload();
  await p.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: async text => { window.__copiedFocus = text; } },
    });
  });
  const week = p.getByRole("region", { name: "近 7 天专注" });
  const filters = week.getByRole("group", { name: "按伙伴筛选近 7 天专注" });
  const selected = filters.getByRole("button", { pressed: true });
  const days = week.getByRole("listitem");
  const heights = () => days.evaluateAll(items => items.map(el => el.querySelector("i")?.offsetHeight ?? 0));
  const copy = week.getByRole("button", { name: "复制近 7 天专注周报" });
  await filters.waitFor();
  assert.deepEqual(await filters.getByRole("button").allTextContents(),
    ["全部", "橘子猫 70m", "雪团兔 45m", "小边牧 40m", "小熊猫 30m", "小黄鸡 10m"]);
  assert.equal(await selected.innerText(), "全部");
  await week.getByText("共 195 分钟 · 9 次 · 7 天").waitFor();
  await filters.getByRole("button", { name: /橘子猫/ }).click();
  assert.equal(await selected.innerText(), "橘子猫 70m");
  await week.getByText("共 70 分钟 · 4 次 · 4 天").waitFor();
  await week.getByText("连伴 3 天").waitFor();
  assert.doesNotMatch(await week.innerText(), /最常相伴/);
  assert.deepEqual(await days.locator("b").allTextContents(), ["", "", "15m", "", "15m", "25m", "15m"]);
  assert.deepEqual(await heights(), [0, 0, 23, 0, 23, 38, 23]);
  assert.match(await days.nth(3).getAttribute("title"), /未专注/);
  assert.match(await days.last().getAttribute("title"), /今天.*专注 15 分钟，1 次/);

  async function layout(file) {
    await p.mouse.move(0, 0);
    await week.evaluate(el => el.scrollIntoView({ block: "center" }));
    assert.ok(await week.evaluate(el => {
      const nodes = [document.documentElement, el.closest("main"), el, ...el.querySelectorAll("*")];
      return nodes.every(node => !node.clientWidth || node.scrollWidth <= node.clientWidth);
    }), file + " horizontal overflow");
    if (process.env.AERI_P45A_SHOTS === "1")
      await p.screenshot({ animations: "disabled", path: "tmp/p45a-focus-scope-" + file + ".png" });
  }
  await layout("day");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await layout("night-390");
  await copy.click();
  await copy.getByText("已复制").waitFor();
  assert.equal(await p.evaluate(() => window.__copiedFocus),
    "Aeri 近 7 天专注周报（橘子猫）\n共 70 分钟 · 4 次 · 活跃 4 天 · 连伴 3 天\n今日 15 分钟");
  await filters.getByRole("button", { name: "全部" }).click();
  assert.equal(await selected.innerText(), "全部");
  await week.getByText("共 195 分钟 · 9 次 · 7 天").waitFor();
  await week.getByText("连伴 7 天").waitFor();
  await week.getByText("最常相伴：橘子猫（70 分钟）").waitFor();
  assert.deepEqual(await heights(), [8, 25, 13, 38, 25, 21, 34]);
  await copy.getByText("复制周报").waitFor();
  await copy.click();
  await copy.getByText("已复制").waitFor();
  assert.equal(await p.evaluate(() => window.__copiedFocus),
    "Aeri 近 7 天专注陪伴\n共 195 分钟 · 9 次 · 活跃 7 天 · 连伴 7 天\n最常相伴：橘子猫（70 分钟） · 今日 40 分钟");

  await filters.getByRole("button", { name: /小黄鸡/ }).click();
  await week.getByText("共 10 分钟 · 1 次 · 1 天").waitFor();
  await p.clock.fastForward(61000);
  await week.getByText("共 185 分钟 · 8 次 · 6 天").waitFor();
  assert.equal(await selected.innerText(), "全部");
  assert.equal(await filters.getByRole("button", { name: /小黄鸡/ }).count(), 0);
});

test("empty focus week offers a gentle hint without zero labels, streak or owner", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const week = p.getByRole("region", { name: "近 7 天专注" });
  await week.getByText("近 7 天还没有记录，满 3 分钟即会点亮").waitFor();
  assert.equal(await week.getByRole("group").count(), 0);
  assert.equal(await week.getByRole("listitem", { name: /未专注/ }).count(), 7);
  assert.doesNotMatch(await week.innerText(), /连伴|最常相伴|0m/);
  assert.equal(await week.locator("li i").count(), 0);
});

test("legacy and invalid stored tags resume as plain focus without losing elapsed time", async (t) => {
  const { p } = await studio(t);
  const { main } = await desktopPet(p);
  for (const tag of [undefined, "constructor"]) {
    await main.evaluate(tag => {
      localStorage.aeri_focus_v1 = JSON.stringify({ pet: "puppy", minutes: 15, elapsed: 70000, archive: null, tag });
    }, tag);
    await main.reload();
    const timer = main.getByRole("timer");
    await timer.waitFor();
    assert.match(await timer.innerText(), /^13:\d\d$/);
    assert.equal(await main.evaluate(() => "tag" in JSON.parse(localStorage.aeri_focus_v1)), false);
    await main.getByRole("button", { name: "结束专注" }).click();
    await timer.waitFor({ state: "detached" });
  }
});

test("focus break fits the desktop and only explicit stretch or drink earns credit", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  await p.getByRole("button", { name: "15 分钟", exact: true }).click();
  const { main } = await desktopPet(p);
  assert.equal((await main.locator(".pet-body").boundingBox()).width, 108);
  const note = main.locator('[data-signal="focus-done"]');
  const stretch = note.getByRole("button", { name: "一起伸懒腰" });
  const drink = note.getByRole("button", { name: "喝口水" });
  const counts = () => main.evaluate(() => {
    const j = JSON.parse(localStorage.aeri_water_v1);
    return [j.stretchToday, j.history[j.day] ?? 0];
  });
  async function finish() {
    await main.mouse.move(1, 1);
    await p.getByRole("button", { name: "开始陪伴" }).click();
    await main.getByRole("timer").waitFor();
    await main.clock.fastForward(901000);
    await note.waitFor();
  }
  const closed = () => note.waitFor({ state: "detached" });
  await finish();
  const box = await note.boundingBox();
  assert.ok(box.x >= 0 && box.y >= 0 && box.width <= 212 && box.x + box.width <= 260 && box.y + box.height <= 280);
  const a = await stretch.boundingBox(), b = await drink.boundingBox();
  assert.ok(a.y === b.y && a.x + a.width < b.x && b.x + b.width <= box.x + box.width);
  if (process.env.AERI_P8A_SHOTS)
    await main.screenshot({ path: "tmp/p8a-focus-done-desktop.png", animations: "disabled" });
  await note.getByRole("button", { name: "关闭纸条" }).click();
  await closed();
  assert.deepEqual(await counts(), [0, 0]);
  await finish();
  await main.clock.fastForward(8500);
  await closed();
  assert.deepEqual(await counts(), [0, 0]);
  await finish();
  await stretch.click();
  await closed();
  await main.locator('canvas[data-action="stretch"]').waitFor();
  assert.deepEqual(await counts(), [1, 0]);
  assert.equal(await main.evaluate(() => JSON.parse(localStorage.aeri_presence_v1_puppy).entries[0].kind), "stretch");
  await finish();
  await drink.click();
  await closed();
  assert.deepEqual(await counts(), [1, 1]);
});

const archiveVersions = ["2.0.0", "2.1.0", "2.2.0", "2.3.0", "2.4.0", "2.5.0", "2.6.0", "2.7.0", "2.8.0", "2.9.0", "2.10.0", "2.11.0", "2.12.0", "2.13.0", "2.14.0", "2.15.0", "2.16.0", "2.17.0", "2.18.0", "2.19.0", "2.20.0", "2.21.0", "2.22.0", "2.23.0", "2.24.0", "2.25.0"];

async function checkArchiveDefaults(p) {
  const title = p.getByText(/^Aeri v2\.25\.0\b/);
  const hint = p.getByText("兼容 2.0.0–2.25.0 共 26 版 · JSON ≤ 10 MB", { exact: true });
  const target = p.getByLabel("导出版本");
  const highlights = p.getByText(/一键清空已完成小事（支持撤销）、快捷切换自动昼夜，并按进度筛选陪伴里程碑/);
  for (const item of [title, hint, target, highlights]) {
    await item.waitFor();
    assert.ok(await item.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && el.scrollWidth <= el.clientWidth;
    }));
  }
  assert.equal(await target.inputValue(), "current");
  assert.deepEqual(await target.locator("option").allTextContents(), [
    "当前版本 2.25.0", ...archiveVersions.slice(0, -1).reverse().map(version => "兼容 " + version),
  ]);
  return target;
}

test("General follows local daylight across both boundaries, reload and manual overrides", async (t) => {
  const { p, room } = await studio(t);
  await p.clock.install({ time: new Date(2026, 11, 30, 18, 59) });
  await p.goto(origin + "/#gear");
  await p.reload();
  const auto = p.getByRole("switch", { name: "按时间自动切换昼夜" });
  const night = p.getByRole("switch", { name: "深色模式" });
  assert.equal(await auto.isChecked(), false);
  await night.click();
  await auto.click();
  async function check(dark) {
    await p.locator(`html[data-night="${dark}"]`).waitFor();
    assert.equal(await night.isChecked(), dark);
    assert.equal(await auto.isChecked(), true);
    await p.setViewportSize(dark ? { width: 390, height: 1360 } : { width: 940, height: 1480 });
    await p.locator("main").evaluate(el => el.scrollTop = 0);
    if (process.env.AERI_P10A_SHOTS) await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p10a-general-v23-night-390.png" : "tmp/p10a-general-v23-day.png",
    });
    if (process.env.AERI_P12A_SHOTS) await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p12a-general-v24-night-390.png" : "tmp/p12a-general-v24-day.png",
    });
    if (process.env.AERI_P14A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p14a-general-night-390.png" : "tmp/p14a-general-day.png",
    });
    if (process.env.AERI_P16A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p16a-general-night-390.png" : "tmp/p16a-general-day.png",
    });
    if (process.env.AERI_P18A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p18a-general-night-390.png" : "tmp/p18a-general-day.png",
    });
    if (process.env.AERI_P20A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p20a-general-night-390.png" : "tmp/p20a-general-day.png",
    });
    await p.setViewportSize(dark ? { width: 390, height: 844 } : { width: 1080, height: 860 });
    await p.evaluate(() => document.fonts.ready);
    const target = await checkArchiveDefaults(p);
    assert.ok(await p.locator("main").evaluate(el =>
      [document.documentElement, el, ...el.querySelectorAll("section, section *")].every(node =>
        !node.clientWidth || node.scrollWidth <= node.clientWidth)));
    if (process.env.AERI_P22A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p22a-general-night-390.png" : "tmp/p22a-general-day.png",
    });
    if (process.env.AERI_P24A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p24a-general-night-390.png" : "tmp/p24a-general-day.png",
    });
    if (process.env.AERI_P26A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p26a-general-night-390.png" : "tmp/p26a-general-day.png",
    });
    if (process.env.AERI_P28A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p28a-general-night-390.png" : "tmp/p28a-general-day.png",
    });
    if (process.env.AERI_P30A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p30a-general-night-390.png" : "tmp/p30a-general-day.png",
    });
    if (process.env.AERI_P32A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p32a-general-night-390.png" : "tmp/p32a-general-day.png",
    });
    if (process.env.AERI_P34A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p34a-general-night-390.png" : "tmp/p34a-general-day.png",
    });
    if (process.env.AERI_P36A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p36a-general-night-390.png" : "tmp/p36a-general-day.png",
    });
    if (process.env.AERI_P38A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p38a-general-night-390.png" : "tmp/p38a-general-day.png",
    });
    if (process.env.AERI_P40A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p40a-general-night-390.png" : "tmp/p40a-general-day.png",
    });
    if (process.env.AERI_P42A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p42a-general-night-390.png" : "tmp/p42a-general-day.png",
    });
    if (process.env.AERI_P44A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p44a-general-night-390.png" : "tmp/p44a-general-day.png",
    });
    if (process.env.AERI_P46A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p46a-general-night-390.png" : "tmp/p46a-general-day.png",
    });
    if (process.env.AERI_P48A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p48a-release-night-390.png" : "tmp/p48a-release-day.png",
    });
    if (process.env.AERI_P50A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p50a-release-night-390.png" : "tmp/p50a-release-day.png",
    });
    if (process.env.AERI_P52A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p52a-release-night-390.png" : "tmp/p52a-release-day.png",
    });
    if (process.env.AERI_P54A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: dark ? "tmp/p54a-release-night-390.png" : "tmp/p54a-release-day.png",
    });
    for (const help of [p.getByText(/抛玩具.*轻音/), p.getByText("⌘ / Ctrl + 1–9 快速切换设置页")]) {
      await help.scrollIntoViewIfNeeded();
      assert.ok(await help.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el.lastChild);
        const rects = range.getClientRects();
        return rects.length === 1 && rects[0].left >= 0 && rects[0].right <= innerWidth;
      }));
    }
    // 2.0.0 through 2.3.0 have individual hints, and the last entry is the current release.
    for (const version of archiveVersions.slice(4, -1).reverse()) {
      await target.selectOption(version);
      await p.getByText("保留全部 v1 备份字段，与 2.25.0 完全互通", { exact: true }).waitFor();
      assert.ok(await p.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth));
      await target.selectOption("current");
    }
  }
  await check(false);
  await p.clock.fastForward(61000);
  await check(true);
  await p.goto(origin + "/#shirt");
  await p.locator('[data-indoors="true"][data-night="true"]').waitFor();
  assert.equal(await room.getAttribute("data-lit"), "true");
  await p.clock.fastForward(11 * 3600000);
  await p.locator('[data-indoors="true"][data-night="false"]').waitFor();
  assert.equal(await room.getAttribute("data-lit"), "false");
  await p.goto(origin + "/#gear");
  await p.clock.setSystemTime(new Date(2026, 11, 31, 22));
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await p.locator("html[data-night=true]").waitFor();
  await night.click();
  assert.equal(await auto.isChecked(), false);
  await p.reload();
  assert.equal(await auto.isChecked(), false);
  assert.equal(await night.isChecked(), false);
  await auto.click();
  assert.equal(await night.isChecked(), true);
  await p.clock.setSystemTime(new Date(2027, 0, 1, 12));
  await p.reload();
  await p.locator("html[data-night=false]").waitFor();
  assert.equal(await auto.isChecked(), true);
  await p.goto(origin + "/#shirt");
  await p.getByTitle("切换到夜晚").click();
  await p.goto(origin + "/#gear");
  assert.equal(await auto.isChecked(), false);
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  assert.equal(await night.isChecked(), true);
});

test("settings shortcuts navigate and close the drawer without stealing editing or IME keys", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 390, height: 844 });
  const menu = p.getByRole("button", { name: "打开菜单" });
  for (const [keys, hash, name] of [
    ["Meta+5", "#memory", "记忆管理"],
    ["Control+9", "#user", "个人资料"],
    ["Control+9", "#user", "个人资料"],
  ]) {
    await menu.click();
    assert.equal(await menu.getAttribute("aria-expanded"), "true");
    await p.keyboard.press(keys);
    await p.getByRole("heading", { level: 1, name }).waitFor();
    await p.getByRole("button", { name: "关闭菜单" }).waitFor({ state: "hidden" });
    assert.equal(await menu.getAttribute("aria-expanded"), "false");
    assert.equal(new URL(p.url()).hash, hash);
  }
  await p.getByLabel("聊天昵称").press("Meta+5");
  await p.getByLabel("生日月份").press("Control+8");
  assert.equal(new URL(p.url()).hash, "#user");
  await menu.focus();
  const prevented = await p.evaluate(() => {
    const press = (target, isComposing = false) => !target.dispatchEvent(new KeyboardEvent("keydown", {
      bubbles: true, cancelable: true, key: "8", ctrlKey: true, isComposing,
    }));
    const results = [press(window, true)];
    for (const tag of ["textarea", "div"]) {
      const el = document.createElement(tag);
      if (tag === "div") el.contentEditable = "true";
      document.body.append(el);
      el.focus();
      results.push(press(el));
      el.remove();
    }
    return [...results, press(window)];
  });
  assert.deepEqual(prevented, [false, false, false, true]);
  await p.getByRole("heading", { level: 1, name: "通用设置" }).waitFor();
});

test("quick jump filters settings, wraps selection and protects IME and background shortcuts", async (t) => {
  const { p } = await studio(t);
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  const input = dialog.getByLabel("搜索设置项");
  const options = dialog.getByRole("option");
  const selected = dialog.getByRole("option", { selected: true });
  await p.keyboard.press("Meta+k");
  await input.waitFor();
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  assert.deepEqual(await options.locator("span").allTextContents(),
    ["外观装扮", "互动行为", "对话与 AI", "语音设置", "记忆管理", "喝水提醒", "硬件连接", "通用设置", "个人资料"]);
  assert.deepEqual(await options.locator("kbd").allTextContents(), Array.from("123456789", n => "⌘" + n));
  await p.keyboard.press("ArrowUp");
  assert.equal(await selected.locator("span").innerText(), "个人资料");
  await p.keyboard.press("ArrowDown");
  assert.equal(await selected.locator("span").innerText(), "外观装扮");
  for (const [term, title] of [
    ["暖星", "暖星账本与商店"], ["全家福", "五宠全家福护照与生日"],
    ["纪念物图鉴", "五宠全家福护照与生日"], ["keepsake album collection", "五宠全家福护照与生日"],
    ["里程碑 倒计时 徽章", "五宠全家福护照与生日"], ["milestone countdown badge", "五宠全家福护照与生日"],
  ]) {
    await input.fill(term);
    assert.deepEqual(await options.locator("span").allTextContents(), [title]);
  }
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await dialog.getByRole("button", { name: "关闭快速跳转" }).focus();
  await p.keyboard.press("Control+8");
  assert.equal(new URL(p.url()).hash, "");
  await input.fill("声音");
  assert.equal(await selected.locator("span").innerText(), "一键声音情景");
  await p.keyboard.press("ArrowDown");
  assert.equal(await selected.locator("span").innerText(), "语音设置");
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await p.getByRole("heading", { level: 1, name: "语音设置" }).waitFor();
  assert.equal(new URL(p.url()).hash, "#sound");

  await p.keyboard.press("Control+k");
  await input.fill("火星漫游");
  await dialog.getByText("没有找到「火星漫游」相关设置").waitFor();
  assert.equal(await options.count(), 0);
  await dialog.getByRole("button", { name: "清空搜索" }).click();
  assert.equal(await input.inputValue(), "");
  assert.equal(await options.count(), 9);
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  await p.keyboard.press("Control+k");
  await dialog.waitFor({ state: "hidden" });
  await p.keyboard.press("Meta+k");
  await dialog.waitFor();
  await p.mouse.click(3, 3);
  await dialog.waitFor({ state: "hidden" });
});

test("quick jump handles Escape before the drawer and closes both on navigation", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 390, height: 560 });
  const menu = p.getByRole("button", { name: "打开菜单" });
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  await menu.click();
  await p.keyboard.press("Control+k");
  await dialog.getByLabel("搜索设置项").fill("备份");
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await menu.getAttribute("aria-expanded"), "true");
  await p.keyboard.press("Control+k");
  await dialog.waitFor();
  await p.keyboard.press("ArrowUp");
  const last = dialog.getByRole("option", { selected: true });
  assert.equal(await last.evaluate(el =>
    el.getBoundingClientRect().bottom <= el.parentElement.getBoundingClientRect().bottom + 1), true);
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await p.getByRole("heading", { level: 1, name: "个人资料" }).waitFor();
  assert.equal(await menu.getAttribute("aria-expanded"), "false");
  assert.equal(new URL(p.url()).hash, "#user");
});

test("quick jump fits the desktop sidebar by day and the 390px header by night", async (t) => {
  const { p } = await studio(t);
  const trigger = p.getByRole("button", { name: "快速跳转", exact: true });
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  for (const width of [1200, 761, 760, 390]) {
    const night = width === 390;
    await p.setViewportSize({ width, height: night ? 844 : 900 });
    if (night) await p.getByTitle("切换到夜晚").click();
    await p.locator("html[data-night=" + night + "]").waitFor();
    assert.equal(await trigger.evaluate(el => !!el.closest("header")), width <= 760);
    await p.getByRole("button", { name: "恢复默认", exact: true }).waitFor();
    await trigger.click();
    await dialog.waitFor();
    assert.equal(await dialog.getByRole("option").count(), 9);
    if (width === 1200) {
      await dialog.getByLabel("搜索设置项").fill("小屋");
      assert.equal(await dialog.getByRole("option").count(), 4);
    }
    const overflow = await dialog.evaluate(panel => {
      const nodes = [document.documentElement, document.querySelector("main"), panel,
        ...document.querySelectorAll("header, header > *, aside > button"), ...panel.querySelectorAll("*")];
      return nodes.filter(el => {
        if (!el.clientWidth) return false;
        const box = el.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth || el.scrollWidth > el.clientWidth ||
          (el.matches("h1") && box.height > parseFloat(getComputedStyle(el).lineHeight));
      }).map(el => el.outerHTML.slice(0, 100));
    });
    assert.deepEqual(overflow, [], String(width) + "px");
    if (process.env.AERI_P21A_SHOTS === "1" && (width === 1200 || night)) {
      await p.mouse.move(0, 0);
      await p.screenshot({ animations: "disabled",
        path: night ? "tmp/p21a-quickjump-night-390.png" : "tmp/p21a-quickjump-day.png" });
    }
    if (night) {
      await dialog.getByRole("option", { name: /互动行为/ }).click();
      await p.getByRole("heading", { level: 1, name: "互动行为" }).waitFor();
    } else await p.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  }
});

test("General defaults to v2.25.0, shows shortcut help and previews and restores all twenty-six v1 exports", async (t) => {
  const { p } = await studio(t);
  await p.clock.setFixedTime(new Date(2026, 11, 31, 21));
  await p.goto(origin + "/#gear");
  await p.getByText("页面快捷键", { exact: true }).waitFor();
  const target = await checkArchiveDefaults(p);
  const night = p.getByRole("switch", { name: "深色模式" });
  const auto = p.getByRole("switch", { name: "按时间自动切换昼夜" });
  const picker = p.getByLabel("选择备份文件");
  for (const version of [...archiveVersions].reverse()) {
    const current = version === "2.25.0";
    const supportsAuto = !["2.0.0", "2.1.0", "2.2.0"].includes(version);
    if (!(await auto.isChecked())) await auto.click();
    if (!current) await target.selectOption(version);
    const download = p.waitForEvent("download");
    await p.getByRole("button", { name: current ? "导出全部存档" : "导出兼容存档" }).click();
    const buffer = readFileSync(await (await download).path());
    const backup = JSON.parse(buffer);
    assert.equal(backup.version, 1);
    assert.equal(backup.appVersion, version);
    assert.equal(backup.data.aeri_preferences.state.autoDayNight, supportsAuto ? true : undefined);
    await night.click();
    await picker.setInputFiles({ name: "backup.json", mimeType: "application/json", buffer });
    await p.getByText("备份预览 · v" + version).waitFor();
    await p.getByText(/5 只宠物档案/).waitFor();
    assert.equal(await night.isChecked(), false);
    await p.getByRole("button", { name: "恢复此备份" }).click();
    await p.getByRole("button", { name: "确认替换" }).click();
    await p.getByText(/存档已恢复/).waitFor();
    assert.equal(await night.isChecked(), true);
    assert.equal(await auto.isChecked(), supportsAuto);
  }
});

test("General compares a backup before restore and saves the full current archive at 390px", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#gear");
  const target = await checkArchiveDefaults(p);
  await target.selectOption("2.0.0");
  const incoming = await p.evaluate(async () => {
    const { exportBackup } = await import("/src/systems/release/backup.ts");
    const { useConnectionStore } = await import("/src/stores/useSettingsStore.ts");
    const { freshDecor } = await import("/src/systems/companion/decor.ts");
    await useConnectionStore.getState().save({
      config: { baseUrl: "https://original.example/v1", apiKey: "private-test-key", model: "test" },
    });
    const save = (key, state) => localStorage.setItem(key, JSON.stringify({ version: 0, state }));
    save("aeri_user_profile", { petAvatar: "puppy", birthday: "05-12" });
    save("aeri_chat_store", { messages: Array.from({ length: 8 }, () => ({ role: "user", content: "私聊内容" })) });
    save("aeri_memory_palace", { memories: ["1", "2"].map((id) => ({
      id, content: "记忆内容", category: "profile", importance: 3, source: "manual",
      createdAt: 1, updatedAt: 1, lastAccessedAt: 1, accessCount: 0,
    })) });
    localStorage.setItem("aeri_decor_v1", JSON.stringify({ ...freshDecor(), owned: ["books"] }));
    for (const [pet, points] of Object.entries({ puppy: 78, cat: 24, bunny: 12, panda: 18, chick: 8 })) {
      const key = "aeri_growth_v1_" + pet;
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), points }));
    }
    const backup = JSON.parse(exportBackup(localStorage));
    backup.exportedAt = "2026-12-30T10:30:00.000Z";
    const data = backup.data;
    data.aeri_user_profile.state.petAvatar = "cat";
    data.aeri_growth_v1_puppy.points += 12;
    data.aeri_growth_v1_cat.points += 6;
    data.aeri_growth_v1_bunny.wish.counts = [1, 0, 0];
    data.aeri_chat_store.state.messages.length = 5;
    data.aeri_decor_v1.owned.push("frame", "tea");
    data.aeri_connection.state.provider = "local";
    data.aeri_connection.state.config.baseUrl = "https://other.example/v1";
    return backup;
  });
  const picker = p.getByLabel("选择备份文件");
  const load = (backup) => picker.setInputFiles({
    name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
  });
  await load(incoming);
  const card = p.getByRole("status").filter({ hasText: "备份预览" });
  await card.getByText("5 只宠物档案 · 2 条记忆 · 3 件家具").waitFor();
  const grid = card.getByLabel("本机与备份对比");
  assert.deepEqual(await grid.locator("dd").allTextContents(), [
    "小边牧 → 小橘猫", "140 → 158", "13/15 → 11/15", "2 → 2", "8 → 5", "1 → 3",
  ]);
  assert.deepEqual(await grid.locator("dt span").allTextContents(), ["+18", "-2", "不变", "-3", "+2"]);
  assert.doesNotMatch(await card.textContent(), /private-test-key|私聊内容|记忆内容|\.example/);
  await card.getByText("AI 连接：云端 → 本地").waitFor();
  await card.getByText(/本机 API 密钥将保留，备份中的不同云端地址不会覆盖当前接口/).waitFor();
  await card.getByText(/此备份的「纪念物、聊天记录」少于当前本机/).waitFor();
  const save = card.getByRole("button", { name: "先备份当前存档" });
  assert.ok(await save.isEnabled());
  const rows = card.locator("details > div");
  assert.equal(await rows.first().isVisible(), false);
  await card.locator("summary").filter({ hasText: /五宠明细对比.*3 只变化/ }).click();
  assert.equal(await rows.count(), 5);
  assert.ok(await rows.last().isVisible());
  assert.match(await rows.nth(2).innerText(), /纪念物 3\/3 → 1\/3/);
  for (const night of [false, true]) {
    await p.setViewportSize(night ? { width: 390, height: 844 } : { width: 1080, height: 860 });
    if (night) await p.getByRole("switch", { name: "深色模式" }).click();
    await p.locator(`html[data-night=${night}]`).waitFor();
    const layout = await card.evaluate(async (el) => {
      await document.fonts.ready;
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const main = el.closest("main");
      return {
        columns: getComputedStyle(el.querySelector("dl")).gridTemplateColumns.split(" ").length,
        overflow: [main, el, ...el.querySelectorAll("*")].filter((node) =>
          node.clientWidth && node.scrollWidth > node.clientWidth + 1).map((node) => node.tagName),
        wrapped: [...el.querySelectorAll("details > div span")].some((node) =>
          node.clientHeight > parseFloat(getComputedStyle(node).lineHeight) + 1),
      };
    });
    assert.deepEqual(layout, { columns: night ? 2 : 3, overflow: [], wrapped: false });
    if (process.env.AERI_P21C_SHOTS === "1") await p.screenshot({
      animations: "disabled", path: night ? "tmp/p21c-backup-diff-night-390.png" : "tmp/p21c-backup-diff-day.png",
    });
  }
  const download = p.waitForEvent("download");
  await save.click();
  const current = JSON.parse(readFileSync(await (await download).path()));
  assert.equal(current.appVersion, "2.25.0");
  assert.equal(current.data.aeri_user_profile.state.birthday, "05-12");
  assert.equal(current.data.aeri_growth_v1_puppy.points, 78);
  assert.equal(current.data.aeri_chat_store.state.messages.length, 8);
  assert.equal(current.data.aeri_connection.state.config.apiKey, "");
  assert.equal(await target.inputValue(), "2.0.0");
  await card.getByRole("button", { name: "取消" }).click();
  await load(current);
  await card.getByText("五宠进度一致").waitFor();
  await card.getByText("本机 API 密钥安全保留").waitFor();
  assert.equal(await save.count(), 0);
});

test("turning off proactive companionship cancels a pending invitation, while manual focus still works", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const { main } = await desktopPet(p);
  const enabled = p.getByRole("switch", { name: "主动陪伴", exact: true });
  await enabled.click();
  await main.waitForFunction(
    () => JSON.parse(localStorage.getItem("aeri_preferences")).state.proactive === false,
  );
  await main.clock.fastForward(45000);
  assert.equal(await main.locator(".bubble-area button").count(), 0);
  await main.locator(".pet-interactive-cluster").hover();
  const gear = main.getByRole("button", { name: "打开设置" });
  await gear.click({ button: "right" });
  await main.getByRole("timer").waitFor();
  await p.getByRole("button", { name: "结束专注" }).waitFor();
  await main.getByRole("button", { name: "结束专注" }).click();
  await enabled.click();
  await main.waitForFunction(
    () => JSON.parse(localStorage.getItem("aeri_preferences")).state.proactive === true,
  );
  await main.clock.fastForward(21500);
  const invite = main.locator('[data-signal="gift"]');
  await invite.waitFor();
  await enabled.click();
  await invite.waitFor({ state: "detached" });
  assert.equal(await main.evaluate(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")).points), 0);
});

test("the desktop never replaces unreadable presence history or speaks from it", async (t) => {
  const { p } = await studio(t);
  await p.evaluate(() => localStorage.setItem("aeri_presence_v1_puppy", "broken"));
  await p.reload();
  const main = await p.context().newPage();
  await main.clock.install();
  await main.goto(origin + "/?window=main");
  await main.locator("canvas").waitFor();
  await main.clock.fastForward(125000);
  assert.equal(await main.locator("[data-signal]").count(), 0);
  assert.equal(await main.evaluate(() => localStorage.getItem("aeri_presence_v1_puppy")), "broken");
  await p.goto(origin + "/#paw");
  await p.getByText(/陪伴记录暂时无法保存/).waitFor();
});

test("earn, redeem, drag, store and revisit furniture across pets without changing growth", async (t) => {
  const { p, room, initial } = await studio(t);
  const btn = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => btn(name).click();
  const read = () => p.evaluate(() => JSON.parse(localStorage.aeri_decor_v1));
  await click("布置小屋");
  await p.getByText("156 暖星", { exact: true }).waitFor();
  await click(/兑换原木软垫窝/);
  await p.getByText("130 暖星", { exact: true }).waitFor();
  const bed = room.locator("[data-piece=puppy]");
  await bed.locator("img").evaluate((img) => img.decode());
  const box = await room.boundingBox();
  const drag = async (from, x, y) => {
    const b = await from.boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + (box.width * x) / 320, box.y + (box.height * y) / 132, { steps: 12 });
    await p.mouse.up();
  };
  await drag(bed, 48, 104);
  assert.equal((await read()).layouts.puppy.puppy.x, 48);
  await bed.press("ArrowRight");
  assert.equal((await read()).layouts.puppy.puppy.x, 52);
  await click("收起原木软垫窝");
  assert.deepEqual((await read()).layouts.puppy, {});
  await drag(btn("布置原木软垫窝"), 260, 120);
  assert.equal((await read()).layouts.puppy.puppy.x, 260);
  await click("恢复默认布局");
  assert.deepEqual((await read()).layouts.puppy, {});
  await click("撤销收起");
  await click("商店");
  await click(/兑换暮色小画/);
  await click("完成布置");
  await p.reload();
  await click("拜访原木软垫窝");
  await p.locator("canvas[data-action=walk]").waitFor();
  await p.locator("canvas[data-action=wag_tail]").waitFor();
  await click("橘子猫");
  await click("布置小屋");
  await click("布置暮色小画");
  await click("商店");
  assert.equal(await btn(/原木软垫窝/).count(), 0);
  await click(/兑换双层猫爬架/);
  await click("完成布置");
  await click("拜访双层猫爬架");
  await p.locator("canvas[data-action=stretch]").waitFor();
  const data = await read();
  assert.deepEqual(data.owned, ["puppy", "frame", "cat"]);
  assert.ok(data.layouts.cat.frame);
  assert.equal(data.layouts.puppy.puppy.x, 260);
  assert.equal(data.layouts.cat.puppy, undefined);
  for (const pet of pets) {
    const key = "aeri_growth_v1_" + pet;
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), initial[key]);
  }
});

test("warm star ledger reconciles shared collections live and fits day and narrow lamp light", async (t) => {
  const { p, room } = await studio(t);
  const now = new Date(2027, 0, 1, 12).getTime();
  await p.clock.install({ time: now });
  await p.setViewportSize({ width: 1080, height: 900 });
  const storage = {
    aeri_decor_v1: {
      owned: ["rug", "puppy", "books", "tea", "vine", "cat", "music"],
      accessories: ["red_scarf", "sakura_clip"],
      layouts: { puppy: {
        rug: { x: 164, y: 128 }, puppy: { x: 268, y: 116 }, books: { x: 48, y: 116 },
        tea: { x: 108, y: 104 }, vine: { x: 296, y: 48 }, music: { x: 232, y: 104 },
      } },
      season: "auto", festive: true,
    },
    aeri_water_v1: { ...rollJournal(undefined, now), bonus: 12 },
    aeri_presence_v1_puppy: {
      sessions: 1, minutes: 25, signals: [],
      entries: [{ kind: "focus", complete: true, minutes: 25, at: now }],
    },
    aeri_presence_v1_cat: {
      sessions: 0, minutes: 0, signals: [], entries: [{ kind: "return", days: 3, at: now }],
    },
  };
  for (const [i, pet] of pets.entries()) {
    const g = newGrowth(pet);
    g.points = [12, 8, 5, 4, 2][i];
    g.wish = { ...dailyWish(pet, g, localDay(now)), counts: [1, 1, 0] };
    storage["aeri_growth_v1_" + pet] = g;
  }
  await p.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
  }, storage);
  await p.reload();
  const button = (name) => p.getByRole("button", { name, exact: true });
  const trigger = button("暖星账本明细");
  const workshop = p.getByRole("region", { name: "小屋装修" });
  const card = workshop.getByRole("region", { name: "暖星账本" });
  async function checkLedger(owned, spent, available) {
    assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    assert.equal(await trigger.textContent(), available + " 暖星");
    assert.deepEqual(await card.locator("dt").allTextContents(),
      ["初次入住", "成长互动", "达成心愿", "专注重逢", "喝水达标", "已兑换"]);
    assert.deepEqual(await card.locator("dd").allTextContents(), ["+20", "+62", "+80", "+22", "+12", "-" + spent]);
    assert.equal(await card.locator("p").first().textContent(),
      "累计获得 196 · 已兑换 " + spent + " · 可用 " + available);
    assert.equal(await card.getByText(/再攒 8 颗暖星/).count(), Number(available < 12));
    for (const [name, count, total] of [["家具收藏", owned, 15], ["配饰收藏", 2, 5]]) {
      const bar = card.getByRole("progressbar", { name });
      assert.equal(await bar.getAttribute("aria-valuenow"), String(count));
      assert.equal(await bar.getAttribute("aria-valuemax"), String(total));
      assert.equal(await bar.locator("..").locator("b").textContent(), count + " / " + total);
      const fraction = await bar.evaluate((el) => el.firstElementChild.offsetWidth / el.offsetWidth);
      assert.ok(Math.abs(fraction - count / total) < 0.01, name);
    }
  }
  async function checkLayout(shot, columns) {
    await p.mouse.move(0, 0);
    await p.getByRole("heading", { name: "外观装扮" }).evaluate((el) => el.closest("main").scrollTop = 0);
    await p.locator("img").evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
    const rows = await card.locator("dl > div").evaluateAll((nodes) => new Set(nodes.map((el) => el.offsetTop)).size);
    assert.equal(rows, 6 / columns);
    const overflow = await workshop.evaluate((el) => [el, ...el.querySelectorAll("*")]
      .filter((node) => {
        const box = node.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth || (node.clientWidth && node.scrollWidth > node.clientWidth);
      }).map((node) => node.outerHTML.slice(0, 100)));
    assert.deepEqual(overflow, []);
    assert.ok((await room.boundingBox()).y >= 0);
    const box = await card.boundingBox();
    assert.ok(box.y + box.height <= p.viewportSize().height);
    if (process.env.AERI_P19B_SHOTS === "1") {
      await p.screenshot({ animations: "disabled", path: "tmp/p19b-ledger-" + shot + ".png" });
    }
  }

  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  await trigger.click();
  await checkLedger(7, 174, 22);
  await checkLayout("day", 3);
  await button("橘子猫").click();
  await checkLedger(7, 174, 22);
  await button("小边牧").click();
  await button("布置小屋").click();
  await p.keyboard.press("Escape");
  await card.waitFor({ state: "hidden" });
  await button("商店").click();
  await trigger.click();
  await button("兑换暮色小画，12暖星").click();
  await checkLedger(8, 186, 10);
  await button("完成布置").click();
  await p.setViewportSize({ width: 390, height: 856 });
  await p.getByTitle("切换到夜晚").click();
  assert.equal(await room.getAttribute("data-lit"), "true");
  await checkLedger(8, 186, 10);
  await checkLayout("night-390", 2);
  await trigger.click();
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  assert.equal(await card.count(), 0);
});

async function cozyWorkshop(t) {
  const { p, room } = await studio(t);
  await p.clock.install({ time: new Date(2027, 0, 1, 12) });
  await p.setViewportSize({ width: 960, height: 1050 });
  const before = {
    owned: ["rug", "puppy", "cat", "tea", "books", "music", "vine", "frame", "wreath", "moon"],
    layouts: { puppy: { books: { x: 248, y: 112 }, frame: { x: 292, y: 44 } } },
    season: "auto", festive: true,
  };
  await p.evaluate((data) => localStorage.setItem("aeri_decor_v1", JSON.stringify(data)), before);
  await p.reload();
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const read = () => p.evaluate(() => JSON.parse(localStorage.aeri_decor_v1));
  await click("布置小屋");
  return { p, room, before, button, click, read };
}

test("cozy rooms persist, undo exactly and fit both desktop day and narrow lamp light", async (t) => {
  const { p, room, before, button, click, read } = await cozyWorkshop(t);
  const panel = p.getByRole("region", { name: "小屋装修" });
  const status = panel.getByRole("status");
  async function checkWidth() {
    const line = button("恢复默认布局").locator("..");
    const grid = button("布置暖米编织毯").locator("..");
    for (const part of [panel, line, grid]) {
      assert.ok(await part.evaluate((el) => el.scrollWidth <= el.clientWidth &&
        [...el.children].every((child) => child.scrollWidth <= child.clientWidth)));
    }
  }
  async function arrangeAndCheck(pet, shot) {
    await click("布置床边读物");
    await button("收起床边读物").waitFor();
    await checkWidth();
    await click("一键温馨布置");
    await button("撤销布置").waitFor();
    assert.equal(await button("收起床边读物").count(), 0);
    assert.equal(await status.innerText(), "已按推荐位置摆好 8 件家具，另有 1 件留在收藏");
    const saved = await read();
    assert.ok(validDecor(saved));
    const layout = saved.layouts[pet];
    assert.deepEqual(layout, {
      rug: { x: 164, y: 128 }, [pet]: { x: 268, y: 116 }, tea: { x: 108, y: 104 },
      books: { x: 48, y: 116 }, music: { x: 232, y: 104 }, vine: { x: 296, y: 48 },
      frame: { x: 48, y: 52 }, wreath: { x: 172, y: 52 },
    });
    assert.equal(await room.locator("[data-piece]").count(), 8);
    await checkWidth();
    if (process.env.AERI_P15A_SHOTS === "1") {
      await p.mouse.move(0, 0);
      await room.scrollIntoViewIfNeeded();
      await p.locator("img").evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
      await p.screenshot({ animations: "disabled", path: "tmp/p15a-cozy-" + shot + ".png" });
    }
    return saved;
  }

  await arrangeAndCheck("puppy", "day");
  await click("撤销布置");
  assert.equal(await status.innerText(), "已撤销一键布置");
  assert.deepEqual(await read(), before);
  await click("一键温馨布置");
  const saved = await read();
  await p.reload();
  await room.locator("[data-piece=puppy]").waitFor();
  await click("布置小屋");
  await click("一键温馨布置");
  assert.equal(await status.innerText(), "当前已是推荐的温馨布置啦。");
  assert.equal(await button("撤销布置").count(), 0);
  assert.deepEqual(await read(), saved);

  await click("完成布置");
  await click("橘子猫");
  await p.setViewportSize({ width: 390, height: 856 });
  await p.getByTitle("切换到夜晚").click();
  assert.equal(await room.getAttribute("data-lit"), "true");
  await click("布置小屋");
  const cat = await arrangeAndCheck("cat", "night-390");
  assert.deepEqual(cat.layouts.puppy, saved.layouts.puppy);
  await click("撤销布置");
  assert.deepEqual((await read()).layouts.cat, { books: { x: 244, y: 116 } });
});

test("cozy undo expires on edits, reset, navigation, timeout and newer local saves", async (t) => {
  const { p, room, button, click, read } = await cozyWorkshop(t);
  const arrange = async () => {
    await click("一键温馨布置");
    await button("撤销布置").waitFor();
  };
  const cleared = () => button("一键温馨布置").waitFor();
  const books = room.locator("[data-piece=books]");
  await arrange();
  const box = await books.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 20, { steps: 4 });
  await cleared();
  await p.mouse.up();
  assert.ok((await read()).layouts.puppy.books.y < 116);
  await arrange();
  await books.press("ArrowRight");
  await cleared();
  assert.equal((await read()).layouts.puppy.books.x, 52);
  await arrange();
  await books.press("Delete");
  await cleared();
  await arrange();
  await click("恢复默认布局");
  await cleared();
  await click("撤销收起");
  assert.equal((await read()).layouts.puppy.books.x, 48);
  await books.press("Delete");
  await arrange();
  await click("商店");
  await click("布置");
  await cleared();
  await books.press("Delete");
  await arrange();
  await p.keyboard.press("Escape");
  await click("布置小屋");
  await cleared();
  await books.press("Delete");
  await arrange();
  await p.clock.fastForward(8100);
  await cleared();
  await books.press("Delete");
  await arrange();
  await p.evaluate(() => {
    const newer = JSON.parse(localStorage.aeri_decor_v1);
    newer.layouts.puppy.books.x = 44;
    localStorage.aeri_decor_v1 = JSON.stringify(newer);
  });
  await click("撤销布置");
  assert.equal((await read()).layouts.puppy.books.x, 44);
  await arrange();
  await click("橘子猫");
  await click("布置小屋");
  await cleared();
  await arrange();
  await click("撤销布置");
  assert.equal((await read()).layouts.cat, undefined);
});

test("narrow workshop, persistent season and temporary holiday, locked storage fails safely", async (t) => {
  const { p, room } = await studio(t);
  await p.setViewportSize({ width: 390, height: 844 });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("布置小屋");
  await click("布置");
  assert.ok(await p.getByRole("button", { name: "一键温馨布置" }).isDisabled());
  await click("四季与节日");
  await p.getByRole("switch", { name: "自动节日装饰" }).click();
  for (const [label, season] of [
    ["春", "spring"],
    ["夏", "summer"],
    ["秋", "autumn"],
    ["冬", "winter"],
  ]) {
    await click(label);
    assert.equal(await room.getAttribute("data-season"), season);
  }
  await click("中秋圆月");
  assert.equal(await room.getAttribute("data-holiday"), "moon");
  await p.getByTitle("切换到夜晚").click();
  await click("商店");
  assert.equal(await room.getAttribute("data-holiday"), null);
  const panel = p.getByRole("region", { name: "小屋装修" });
  assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await click(/兑换床边读物/);
  const box = await room.boundingBox();
  await p.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.85);
  await p.keyboard.press("Escape");
  await p.reload();
  await room.waitFor();
  assert.equal(await room.getAttribute("data-season"), "winter");
  assert.equal(await room.getAttribute("data-holiday"), null);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.aeri_decor_v1).layouts.puppy.books.x), 48);
  await p.evaluate(() => localStorage.setItem("aeri_decor_v1", "invalid"));
  await p.reload();
  await panel.getByRole("alert").waitFor();
  await click("布置小屋");
  await click(/兑换床边读物/);
  assert.equal(await p.evaluate(() => localStorage.aeri_decor_v1), "invalid");
});

test("furnished rooms keep controls reachable in both previews", async (t) => {
  const { p, room } = await studio(t);
  await p.evaluate(() => {
    localStorage.setItem(
      "aeri_decor_v1",
      JSON.stringify({
        owned: ["vine", "frame", "puppy", "books", "tea", "music", "rug"],
        layouts: {
          puppy: {
            vine: { x: 52, y: 44 },
            frame: { x: 292, y: 44 },
            puppy: { x: 228, y: 96 },
            books: { x: 56, y: 96 },
            tea: { x: 112, y: 100 },
            music: { x: 280, y: 96 },
            rug: { x: 164, y: 128 },
          },
        },
        season: "auto",
        festive: true,
      }),
    );
  });
  await p.reload();
  await p.getByRole("slider").first().press("End");
  for (const page of ["shirt", "paw"]) {
    await p.goto(origin + "/#" + page);
    for (const width of [320, 390, 440, 590, 620, 621, 720, 721, 740, 900, 1030, 1040, 1041, 1240, 1700]) {
      await p.setViewportSize({ width, height: 760 });
      await room.scrollIntoViewIfNeeded();
      const hidden = await room.locator("button:not([data-zone=rug])").evaluateAll((ns) =>
        ns
          .filter((n) => {
            let r = n.getBoundingClientRect();
            return !n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          })
          .map((n) => n.getAttribute("aria-label")),
      );
      assert.deepEqual(hidden, [], page + width);
    }
  }
});

test("each pet walks to its own furnishing and plays its reaction", async (t) => {
  const { p, room } = await studio(t);
  await p.evaluate((pets) => {
    const layouts = Object.fromEntries(pets.map((pet) => [pet, { [pet]: { x: 244, y: 116 } }]));
    localStorage.setItem(
      "aeri_decor_v1",
      JSON.stringify({ owned: pets, layouts, season: "spring", festive: false }),
    );
  }, pets);
  await p.reload();
  const actions = { puppy: "wag_tail", cat: "stretch", bunny: "happy", panda: "stretch", chick: "excited" };
  for (const pet of pets) {
    await p.getByRole("button", { name: species[pet], exact: true }).click();
    await room.locator("[data-piece=" + pet + "]").click();
    await p.locator("canvas[data-pet=" + pet + "][data-action=walk]").waitFor();
    await p.locator("canvas[data-pet=" + pet + "][data-action=" + actions[pet] + "]").waitFor();
  }
});

test("wardrobe previews stay local, purchases follow each pet across windows and reload", async (t) => {
  const { p } = await studio(t);
  const main = await p.context().newPage();
  const guest = await p.context().newPage();
  await main.goto(origin + "/?window=main");
  await guest.goto(origin + "/?window=companion&pet=puppy");
  await p.bringToFront();
  await p.setViewportSize({ width: 390, height: 844 });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const accessory = (page, id) => page.locator("canvas[data-accessory=" + id + "]");
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem("aeri_decor_v1")));
  await click("布置小屋");
  await click("配饰");
  await click("试戴迷你小皇冠");
  await accessory(p, "crown").waitFor();
  assert.equal(await read(), null);
  assert.equal(await accessory(main, "crown").count(), 0);
  await click("结束试戴");
  await click(/兑换像素小墨镜/);
  for (const page of [main, guest, p]) await accessory(page, "shades").waitFor();
  await click("橘子猫");
  await click("佩戴像素小墨镜");
  await click(/兑换暖红小围巾/);
  for (const page of [main, p]) await accessory(page, "red_scarf").waitFor();
  await accessory(guest, "shades").waitFor();
  assert.deepEqual((await read()).wearing, { puppy: "shades", cat: "red_scarf" });
  await click("卸下暖红小围巾");
  await accessory(main, "red_scarf").waitFor({ state: "detached" });
  await click("小边牧");
  await click("完成布置");
  await p.goto(origin + "/#paw");
  await p.reload();
  await accessory(p, "shades").waitFor();
  await click("哄睡");
  for (const page of [p, main]) {
    await page.locator("canvas[data-action=sleep]").waitFor();
    assert.equal(await accessory(page, "shades").count(), 0);
  }
  await click("叫醒");
  await accessory(p, "shades").waitFor();
  assert.deepEqual((await read()).accessories, ["shades", "red_scarf"]);
});

test("voice settings control real Web Audio independently of TTS, focus and sleep mute interactions", async (t) => {
  const { p, room } = await studio(t);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(origin + "/#sound");
  const observe = () => p.evaluate(() => {
    window.tones = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.tones.push(this.frequency.value);
      return start.apply(this, args);
    };
  });
  await observe();
  const tones = () => p.evaluate(() => window.tones);
  const preview = p.getByRole("button", { name: "试听交互音效" });
  const volume = p.getByRole("slider", { name: "音效音量" });
  assert.equal(await volume.inputValue(), "35");
  await preview.evaluate((button) => button.click());
  assert.deepEqual(await tones(), []);
  await p.getByRole("switch", { name: "朗读回复" }).click();
  await preview.click();
  assert.deepEqual(await tones(), [523, 659, 784]);
  await volume.press("End");
  await p.getByRole("switch", { name: "开启交互音效" }).click();
  assert.ok(await preview.isDisabled());
  await p.goto(origin + "/#paw");
  const lamp = room.getByRole("switch", { name: "小屋台灯" });
  await lamp.click();
  assert.equal((await tones()).length, 3);
  await p.goto(origin + "/#sound");
  const toggle = p.getByRole("switch", { name: "开启交互音效" });
  await p.reload();
  assert.equal(await volume.inputValue(), "100");
  assert.ok(!(await toggle.isChecked()));
  await toggle.click();
  assert.ok(!(await p.getByRole("switch", { name: "朗读回复" }).isChecked()));
  await p.goto(origin + "/#paw");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await observe();
  await click("开始陪伴");
  await lamp.click();
  await click("结束专注");
  await click("哄睡");
  await lamp.click();
  assert.deepEqual(await tones(), []);
  await click("叫醒");
  // Waking also earns the first growth note. Wait for its separate chime.
  await p.waitForFunction(() => window.tones.length >= 5);
  assert.deepEqual(await tones(), [587, 740, 523, 659, 784]);
  await lamp.click();
  assert.deepEqual((await tones()).slice(-2), [830, 494]);
});

async function checkPresetLayout(group, night) {
  const metrics = await group.evaluate(async el => {
    const main = el.closest("main");
    await Promise.all(main.getAnimations({ subtree: true }).map(a => a.finished.catch(() => {})));
    const overflow = [document.documentElement, main, ...main.querySelectorAll("*")].filter(node =>
      node.clientWidth && node.scrollWidth > node.clientWidth + 1).map(node => node.outerHTML.slice(0, 90));
    const cards = [...el.querySelectorAll("button")];
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    function luminance(color) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, c => c / 255)
        .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    }
    function contrast(node) {
      const bg = luminance(getComputedStyle(node.closest("button")).backgroundColor);
      const fg = luminance(getComputedStyle(node)[node.matches("i") ? "backgroundColor" : "color"]);
      return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
    }
    return {
      overflow, rows: new Set(cards.map(card => card.offsetTop)).size,
      widths: cards.map(card => card.offsetWidth),
      text: Math.min(...Array.from(el.querySelectorAll("strong, small"), contrast)),
      badge: contrast(el.querySelector("[aria-pressed=true] i")),
    };
  });
  assert.deepEqual(metrics.overflow, []);
  assert.equal(metrics.rows, night ? 3 : 1);
  assert.equal(metrics.widths.length, 3);
  assert.ok(Math.max(...metrics.widths) - Math.min(...metrics.widths) <= 1);
  assert.ok(metrics.text >= 4.5 && metrics.badge >= 3, JSON.stringify(metrics));
}

async function checkSummaryLayout(t, copy, night, copied, fromTop = false) {
  const metrics = await copy.evaluate(async (button, fromTop) => {
    await document.fonts.ready;
    const section = button.closest("section");
    const main = section.closest("main");
    if (fromTop) main.scrollTop = 0;
    else main.scrollTop += section.getBoundingClientRect().top - main.getBoundingClientRect().top - 16;
    const overflow = [document.documentElement, main, section, ...section.querySelectorAll("*")]
      .filter(node => node.clientWidth && node.scrollWidth > node.clientWidth)
      .map(node => node.outerHTML.slice(0, 90));
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    function luminance(color) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, c => c / 255)
        .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    }
    function contrast(node) {
      let surface = node;
      while (getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)") surface = surface.parentElement;
      const bg = luminance(getComputedStyle(surface).backgroundColor);
      const fg = luminance(getComputedStyle(node).color);
      return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
    }
    return { overflow, text: contrast(button.previousElementSibling), button: contrast(button),
      transition: getComputedStyle(button).transitionProperty };
  }, fromTop);
  assert.deepEqual(metrics.overflow, []);
  assert.equal(metrics.transition, "none");
  assert.ok(metrics.text >= 4.5 && metrics.button >= 4.5, JSON.stringify(metrics));
  t.diagnostic(`${night ? "night" : "day"} copied=${copied} ${JSON.stringify(metrics)}`);
}

test("water presets sync five controls, keep calibration and history, and restore custom settings", async (t) => {
  const { p } = await studio(t);
  const custom = { enabled: false, intervalSeconds: 900, stretchEnabled: true, stretchIntervalSeconds: 5400,
    baselineDistance: 19, distanceThreshold: 7 };
  const care = { ...custom, enabled: true, intervalSeconds: 1800, stretchIntervalSeconds: 2700 };
  const work = { ...custom, enabled: true, intervalSeconds: 3600, stretchIntervalSeconds: 3600 };
  const now = +new Date(2026, 11, 30, 14);
  await p.clock.setFixedTime(now);
  const journal = rollJournal(undefined, now);
  const yesterday = week(journal.day)[5];
  Object.assign(journal, { dailyGoal: 10, stretchToday: 2, bonus: 14,
    lastDrinkCredit: yesterday, lastStretchCredit: journal.day, reached: { [yesterday]: 8 },
    history: { [yesterday]: 8, [journal.day]: 7 } });
  await p.evaluate(({ custom, journal }) => {
    const prefs = JSON.parse(localStorage.aeri_preferences);
    prefs.state.water = custom;
    localStorage.aeri_preferences = JSON.stringify(prefs);
    localStorage.aeri_water_v1 = JSON.stringify(journal);
  }, { custom, journal });
  await p.goto(origin + "/#water");
  await p.reload();
  const group = p.getByRole("group", { name: "健康节律情景" });
  const select = name => group.getByRole("button", { name }).click();
  const undo = p.getByRole("button", { name: "撤销情景" });
  async function check(name, water, dailyGoal) {
    await group.waitFor();
    assert.deepEqual(await group.locator("[aria-pressed=true] strong").allTextContents(), name ? [name] : []);
    assert.equal(await p.getByRole("switch", { name: "提醒我喝水" }).isChecked(), water.enabled);
    assert.equal(await p.getByRole("switch", { name: "提醒我伸懒腰" }).isChecked(), water.stretchEnabled);
    assert.equal(+await p.getByLabel("饮水提醒间隔").inputValue(), water.intervalSeconds);
    assert.equal(+await p.getByLabel("久坐提醒间隔").inputValue(), water.stretchIntervalSeconds);
    assert.equal(+await p.getByLabel("每日目标").inputValue(), dailyGoal);
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.aeri_preferences).state.water), water);
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.aeri_water_v1)), { ...journal, dailyGoal });
  }
  await p.getByText("自定义节律").waitFor();
  await select("专注办公");
  await check("专注办公", work, 6);
  await select("专注办公");
  await undo.click();
  await check(null, custom, 10);
  await select("轻松护眼");
  await check("轻松护眼", care, 8);
  await select("静默免扰");
  await check("静默免扰", { ...care, enabled: false, stretchEnabled: false }, 8);
  await undo.click();
  await check("轻松护眼", care, 8);
  assert.equal(await undo.count(), 0);
});

test("water preset undo expires at six seconds, on any manual edit or leaving Water", async (t) => {
  const { p } = await studio(t);
  const now = Date.now();
  await p.clock.install({ time: now });
  await p.goto(origin + "/#water");
  await p.reload();
  await p.clock.pauseAt(now + 10000);
  const care = p.getByRole("button", { name: "轻松护眼" });
  const undo = p.getByRole("button", { name: "撤销情景" });
  await care.click();
  await p.clock.fastForward(3000);
  const quiet = p.getByRole("button", { name: "静默免扰" });
  await quiet.click();
  await p.clock.fastForward(5999);
  await quiet.click();
  assert.ok(await undo.isVisible());
  await p.clock.fastForward(1);
  await undo.waitFor({ state: "detached" });
  for (const edit of [
    () => p.getByRole("switch", { name: "提醒我喝水" }).click(),
    () => p.getByLabel("饮水提醒间隔").selectOption("900"),
    () => p.getByRole("switch", { name: "提醒我伸懒腰" }).click(),
    () => p.getByLabel("久坐提醒间隔").selectOption("5400"),
    () => p.getByLabel("每日目标").selectOption("10"),
  ]) {
    await care.click();
    await undo.waitFor();
    await edit();
    await undo.waitFor({ state: "detached" });
    await p.getByText("自定义节律").waitFor();
  }
  await care.click();
  await undo.waitFor();
  await p.goto(origin + "/#gear");
  await p.getByRole("heading", { name: "通用设置" }).waitFor();
  await p.goto(origin + "/#water");
  await care.waitFor();
  assert.equal(await undo.count(), 0);
});

test("water preset undo survives desktop acknowledgement, check-ins and calibration but rejects external edits", async (t) => {
  const { p } = await studio(t);
  const { main, at } = await desktopPet(p);
  await p.clock.setFixedTime(at);
  await p.goto(origin + "/#water");
  await p.reload();
  const button = name => p.getByRole("button", { name, exact: true });
  const undo = button("撤销情景");
  const work = button("专注办公");
  // Hold the desktop write until the setting window has rendered with the old journal.
  await main.evaluate(async () => {
    const { useWaterStore } = await import("/src/stores/useWaterStore.ts");
    const { record } = useWaterStore.getState();
    useWaterStore.setState({ record: (...args) => {
      window.finishGoal = () => record(...args);
      useWaterStore.setState({ record });
    } });
  });
  await work.click();
  await main.waitForFunction(() => !!window.finishGoal);
  await undo.waitFor();
  assert.equal(await p.getByLabel("每日目标").inputValue(), "8");
  assert.ok(await p.getByText("当前：专注办公 · 喝水每 60 分钟 · 舒展每 60 分钟 · 目标 6 杯 · 手动打卡").isVisible());
  await main.evaluate(() => window.finishGoal());
  await p.getByText("今日饮水 0 / 6 杯").waitFor();
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.aeri_water_v1).history), {});
  await button("喝了一杯").click();
  await p.getByText("今日饮水 1 / 6 杯").waitFor();
  await button("伸个懒腰").click();
  await p.getByText("已舒展 1 次").waitFor();
  await main.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    const { update, water } = useSettingsStore.getState();
    update({ water: { ...water, baselineDistance: 23, distanceThreshold: 5 } });
  });
  await p.getByText("23 cm").waitFor();
  await undo.click();
  await p.getByText("今日饮水 1 / 8 杯").waitFor();
  const saved = await p.evaluate(() => JSON.parse(localStorage.aeri_preferences).state.water);
  assert.equal(saved.baselineDistance, 23);
  assert.equal(saved.distanceThreshold, 5);
  assert.ok(await p.getByText("已舒展 1 次").isVisible());
  await work.click();
  await p.getByText("今日饮水 1 / 6 杯").waitFor();
  await undo.waitFor();
  await main.evaluate(async () => {
    const { useWaterStore } = await import("/src/stores/useWaterStore.ts");
    useWaterStore.getState().record(8);
  });
  await p.getByText("今日饮水 1 / 8 杯").waitFor();
  await undo.waitFor({ state: "detached" });
  await button("静默免扰").click();
  await undo.waitFor();
  await main.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    const { update, water } = useSettingsStore.getState();
    update({ water: { ...water, intervalSeconds: 900 } });
  });
  await undo.waitFor({ state: "detached" });
  assert.equal(await button("静默免扰").getAttribute("aria-pressed"), "true");
});

test("water summary follows presets, undo, edits and sensor changes and copies a two-line profile", async (t) => {
  const { p } = await studio(t);
  await p.clock.install();
  await p.goto(origin + "/#water");
  await p.reload();
  const group = p.getByRole("group", { name: "健康节律情景" });
  await group.waitFor();
  await p.clock.pauseAt(await p.evaluate(() => Date.now() + 10000));
  await p.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.__waterProfile = text; } },
    });
  });
  const select = name => group.getByRole("button", { name }).click();
  const summary = () => group.evaluate(el => el.nextElementSibling.querySelector("span").textContent);
  const copy = p.getByRole("button", { name: "复制当前健康节律" });
  const work = "当前：专注办公 · 喝水每 60 分钟 · 舒展每 60 分钟 · 目标 6 杯 · 手动打卡";
  assert.equal(await group.evaluate(el => el.closest("section").querySelectorAll('[role="status"]').length), 0);
  await select("轻松护眼");
  assert.equal(await summary(), "当前：轻松护眼 · 喝水每 30 分钟 · 舒展每 45 分钟 · 目标 8 杯 · 手动打卡");
  assert.equal(await copy.textContent(), "复制节律");
  await copy.click();
  assert.equal(await p.evaluate(() => window.__waterProfile), "Aeri 健康节律（轻松护眼）\n" +
    "饮水提醒 每 30 分钟 · 久坐舒展 每 45 分钟 · 每日目标 8 杯 · 记录方式 手动打卡");
  assert.equal(await copy.textContent(), "已复制");
  await p.clock.fastForward(1999);
  assert.equal(await copy.getAttribute("data-copied"), "true");
  await p.clock.fastForward(1);
  assert.equal(await copy.textContent(), "复制节律");
  assert.equal(await copy.getAttribute("data-copied"), "false");

  await copy.click();
  await select("专注办公");
  assert.equal(await copy.textContent(), "复制节律");
  assert.equal(await summary(), work);
  await select("静默免扰");
  assert.equal(await summary(), "当前：静默免扰 · 喝水提醒关 · 舒展提醒关 · 目标 6 杯 · 手动打卡");
  await p.getByRole("button", { name: "撤销情景" }).click();
  assert.equal(await summary(), work);
  await copy.click();
  await p.getByLabel("每日目标").selectOption("10");
  assert.equal(await copy.textContent(), "复制节律");
  assert.equal(await summary(), "当前：自定义 · 喝水每 60 分钟 · 舒展每 60 分钟 · 目标 10 杯 · 手动打卡");
  await p.getByLabel("饮水提醒间隔").selectOption("900");
  await p.getByRole("switch", { name: "提醒我伸懒腰" }).click();
  assert.equal(await summary(), "当前：自定义 · 喝水每 15 分钟 · 舒展提醒关 · 目标 10 杯 · 手动打卡");
  await p.evaluate(async () => {
    const { useHardwareStore } = await import("/src/stores/useHardwareStore.ts");
    const { useWaterStore } = await import("/src/stores/useWaterStore.ts");
    useHardwareStore.setState(({ sensorData }) => ({ connected: true, sensorData: { ...sensorData, distance: 18 } }));
    useWaterStore.setState({ filteredDistance: 18 });
  });
  assert.equal(await summary(), "当前：自定义 · 喝水每 15 分钟 · 舒展提醒关 · 目标 10 杯 · STC-B 感应开");
  await copy.click();
  assert.equal(await p.evaluate(() => window.__waterProfile), "Aeri 健康节律（自定义）\n" +
    "饮水提醒 每 15 分钟 · 久坐舒展 关 · 每日目标 10 杯 · 记录方式 STC-B 感应开");
  await p.getByRole("switch", { name: "提醒我喝水" }).click();
  assert.equal(await summary(), "当前：静默免扰 · 喝水提醒关 · 舒展提醒关 · 目标 10 杯 · 手动打卡");
  await p.evaluate(() => { navigator.clipboard.writeText = async () => { throw Error("denied"); }; });
  await copy.click();
  assert.equal(await copy.getAttribute("data-copied"), "false");
  await p.clock.fastForward(1999);
  assert.equal(await copy.textContent(), "无法复制");
  await p.clock.fastForward(1);
  assert.equal(await copy.textContent(), "复制节律");
});

async function waterWithHistory(t) {
  const { p } = await studio(t);
  const now = +new Date(2026, 11, 30, 14);
  await p.clock.setFixedTime(now);
  const journal = rollJournal(undefined, now);
  const days = week(journal.day);
  journal.history = Object.fromEntries(days.map((day, i) => [day, [5, 8, 6, 7, 9, 8, 4][i]]));
  journal.reached = Object.fromEntries(days.filter(day => journal.history[day] >= 8).map(day => [day, 8]));
  journal.stretchToday = 2;
  await p.evaluate(j => localStorage.aeri_water_v1 = JSON.stringify(j), journal);
  await p.goto(origin + "/#water");
  await p.reload();
  return p;
}

test("water presets fit desktop day and 390px night with readable text and selection", async (t) => {
  const p = await waterWithHistory(t);
  const group = p.getByRole("group", { name: "健康节律情景" });
  for (const night of [false, true]) {
    await p.setViewportSize(night ? { width: 390, height: 844 } : { width: 1080, height: 860 });
    if (night) {
      await p.evaluate(async () => {
        const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
        useSettingsStore.getState().update({ night: true });
      });
      await p.locator("html[data-night=true]").waitFor();
    }
    await group.getByRole("button", { name: night ? "专注办公" : "轻松护眼" }).click();
    await p.getByRole("button", { name: "撤销情景" }).waitFor();
    await p.mouse.move(0, 0);
    await checkPresetLayout(group, night);
    await group.evaluate((el, night) => {
      const main = el.closest("main");
      const head = el.closest("section").getBoundingClientRect();
      main.scrollTop = night ? main.scrollTop + head.top - main.getBoundingClientRect().top - 14 : 0;
      if (main.scrollWidth > main.clientWidth || document.documentElement.scrollWidth > innerWidth)
        throw Error("Horizontal overflow");
    }, night);
    if (process.env.AERI_P25A_SHOTS === "1") await p.screenshot({
      animations: "disabled", path: night ? "tmp/p25a-water-presets-night-390.png" : "tmp/p25a-water-presets-day.png",
    });
  }
});

test("water summary and copy button fit 1080px day and 390px night with readable contrast", async (t) => {
  const p = await waterWithHistory(t);
  await p.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} } });
  });
  const copy = p.getByRole("button", { name: "复制当前健康节律" });
  for (const night of [false, true]) {
    await p.setViewportSize(night ? { width: 390, height: 844 } : { width: 1080, height: 860 });
    if (night) {
      await p.evaluate(async () => {
        const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
        useSettingsStore.getState().update({ night: true });
      });
    }
    await p.locator(`html[data-night=${night}]`).waitFor();
    await p.getByRole("button", { name: night ? "专注办公" : "轻松护眼" }).click();
    for (const copied of [false, true]) {
      if (copied) await copy.click();
      await p.mouse.move(0, 0);
      assert.equal(await copy.getAttribute("data-copied"), String(copied));
      await checkSummaryLayout(t, copy, night, copied, !night);
      if (process.env.AERI_P47C_SHOTS === "1" && copied === night) await p.screenshot({
        animations: "disabled", path: `tmp/p47c-water-summary-${night ? "night-390" : "day"}.png`,
      });
    }
  }
});

test("water goal progress follows each cup and fits desktop day and 390px night", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#water");
  await p.locator("html[data-night=false]").waitFor();
  const bar = p.getByRole("progressbar", { name: "今日饮水目标进度" });
  const add = p.getByRole("button", { name: "喝了一杯" });
  assert.equal(await bar.getAttribute("aria-valuemin"), "0");

  async function check(cups, percent, goal = 8) {
    await p.getByText(`今日饮水 ${cups} / ${goal} 杯`, { exact: true }).waitFor();
    assert.equal(await bar.getAttribute("aria-valuemax"), String(goal));
    assert.equal(await bar.getAttribute("aria-valuenow"), String(Math.min(cups, goal)));
    assert.equal(await bar.getAttribute("data-reached"), String(cups >= goal));
    const label = cups >= goal ? "今日已达标 · +6 暖星" : `还差 ${goal - cups} 杯达标 · +6 暖星`;
    await p.getByText(label, { exact: true }).waitFor();
    await p.getByText(percent + "%", { exact: true }).waitFor();
    const fill = await bar.evaluate(el =>
      el.firstElementChild.getBoundingClientRect().width / el.getBoundingClientRect().width);
    assert.ok(Math.abs(100 * fill - percent) < 0.1);
  }

  async function layout(file) {
    await p.mouse.move(0, 0);
    const overflow = await p.getByRole("main").evaluate(main => {
      main.scrollTop = 0;
      return [document.documentElement, main, ...main.querySelectorAll("*")]
        .filter(node => node.clientWidth && node.scrollWidth > node.clientWidth)
        .map(node => node.outerHTML.slice(0, 100));
    });
    assert.deepEqual(overflow, [], file + " horizontal overflow");
    if (process.env.AERI_P45B_SHOTS === "1")
      await p.screenshot({ animations: "disabled", path: "tmp/p45b-water-progress-" + file + ".png" });
  }

  await check(0, 0);
  const percentages = [13, 25, 38, 50, 63, 75, 88, 100];
  for (const [index, percent] of percentages.entries()) {
    await add.click();
    await check(index + 1, percent);
    if (percent === 50) await layout("day");
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await check(8, 100);
  await layout("night-390");
  await add.click();
  await check(9, 100);
  await p.getByLabel("每日目标").selectOption("10");
  await check(9, 90, 10);
});

test("water undo removes only the last cup and expires at six seconds, midnight or reload", async (t) => {
  const { p } = await studio(t);
  await p.clock.install({ time: new Date(2026, 11, 31, 23, 59) });
  await p.goto(origin + "/#water");
  await p.reload();
  await p.clock.pauseAt(new Date(2026, 11, 31, 23, 59, 48));
  const add = p.getByRole("button", { name: "喝了一杯" });
  const undo = p.getByRole("button", { name: "误点了？撤销 +1" });
  await add.click();
  await p.getByText(/今日饮水 1/).waitFor();
  await undo.click();
  await p.getByText(/今日饮水 0/).waitFor();
  assert.equal(await undo.count(), 0);
  await add.click();
  await p.clock.fastForward(3000);
  await add.click();
  await p.getByText(/今日饮水 2/).waitFor();
  await p.clock.fastForward(5999);
  assert.ok(await undo.isVisible());
  await p.clock.fastForward(1);
  await undo.waitFor({ state: "detached" });
  await add.click();
  await undo.waitFor();
  await p.clock.fastForward(3100);
  await p.getByText(/今日饮水 0/).waitFor();
  assert.equal(await undo.count(), 0);
  await add.click();
  await undo.waitFor();
  const history = await p.evaluate(() => JSON.parse(localStorage.aeri_water_v1).history);
  assert.deepEqual(history, { "2026-12-31": 3, "2027-01-01": 1 });
  await p.clock.resume();
  await p.reload();
  await add.waitFor();
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.aeri_water_v1).history), history);
  assert.ok(await p.getByText(/今日饮水 1/).isVisible());
  assert.equal(await undo.count(), 0);
});

test("water undo mirrors the desktop and reaching the goal again earns no extra stars or diary entry", async (t) => {
  const { p } = await studio(t);
  const { main } = await desktopPet(p);
  await p.goto(origin + "/#water");
  await p.reload();
  const add = p.getByRole("button", { name: "喝了一杯" });
  const undo = p.getByRole("button", { name: /撤销 \+1/ });
  const read = () => main.evaluate(async () => {
    const { useWaterStore } = await import("/src/stores/useWaterStore.ts");
    return useWaterStore.getState().journal;
  });
  await p.getByLabel("每日目标").selectOption("4");
  for (let n = 1; n <= 4; n++) {
    await add.click();
    await p.getByText("今日饮水 " + n + " / 4 杯").waitFor();
  }
  const paid = await read();
  assert.equal(paid.bonus, 6);
  assert.equal(paid.reached[paid.day], 4);
  await undo.click();
  await p.getByText(/今日饮水 3/).waitFor();
  assert.equal(await undo.count(), 0);
  const undone = await read();
  assert.ok(validJournal(undone));
  assert.equal(undone.history[paid.day], 3);
  assert.equal(undone.reached[paid.day], undefined);
  assert.equal(undone.lastDrinkCredit, paid.day);
  assert.equal(undone.bonus, 6);
  await add.click();
  await p.getByText(/今日饮水 4/).waitFor();
  assert.deepEqual(await read(), paid);
  const diary = await main.evaluate(() => JSON.parse(localStorage.aeri_presence_v1_puppy));
  assert.equal(diary.entries.filter(e => e.kind === "water").length, 1);
});

test("water insights show a gentle streak and all five companions fit in narrow night mode", async (t) => {
  const { p } = await studio(t);
  const now = new Date(2027, 0, 1, 14);
  await p.clock.setFixedTime(now);
  const journal = rollJournal(undefined, +now);
  const days = week(journal.day);
  const cups = [5, 8, 6, 8, 9, 8, 3];
  journal.history = Object.fromEntries(days.map((day, i) => [day, cups[i]]));
  journal.reached = Object.fromEntries(days.filter(day => journal.history[day] >= 8).map(day => [day, 8]));
  journal.lastDrinkCredit = days[5];
  journal.bonus = 32;
  journal.stretchToday = 1;
  journal.lastStretchCredit = journal.day;
  await p.evaluate(j => localStorage.setItem("aeri_water_v1", JSON.stringify(j)), journal);
  await p.setViewportSize({ width: 1120, height: 950 });
  await p.goto(origin + "/#water");
  await p.reload();
  const chart = p.getByRole("region", { name: "近 7 天饮水打卡" });
  const care = p.locator("main p[role=status]");
  await chart.getByText("本周 47 杯 · 日均 6.7 · 达标 4 天").waitFor();
  await p.getByRole("button", { name: "喝了一杯" }).click();
  await chart.getByText("本周 48 杯 · 日均 6.9 · 达标 4 天").waitFor();
  await chart.getByText("连击 3 天").waitFor();
  async function check(pet, file) {
    await care.getByText(hydrationTip(pet, 4, 8, 1)).waitFor();
    assert.ok((await care.locator("img").getAttribute("src")).includes(pet + ".png"));
    await care.locator("img").evaluate(img => img.decode());
    assert.ok(await p.getByRole("button", { name: /撤销 \+1/ }).isVisible());
    assert.ok(await p.locator("main").evaluate(el => [el, ...el.querySelectorAll("*")].every(
      node => !node.clientWidth || node.scrollWidth <= node.clientWidth + 1)));
    if (process.env.AERI_P13B_SHOTS && file) {
      await p.locator("main").evaluate(el => el.scrollTo(0, 0));
      await p.screenshot({ animations: "disabled", path: "tmp/p13b-water-" + file + ".png" });
    }
  }
  await check("puppy", "day");
  await p.setViewportSize({ width: 390, height: 1120 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  for (const pet of pets) {
    await p.evaluate(async pet => {
      const { useProfileStore } = await import("/src/stores/useProfileStore.ts");
      useProfileStore.getState().updateProfile({ petAvatar: pet });
    }, pet);
    await check(pet, pet === "cat" ? "night-390" : undefined);
  }
});

test("health notes share a single slot, pause on hover and focus, and rearm without credit on timeout", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#water");
  await p.getByRole("switch", { name: "提醒我伸懒腰" }).click();
  await p.getByLabel("久坐提醒间隔").selectOption("1800");
  await p.evaluate(() => {
    const prefs = JSON.parse(localStorage.getItem("aeri_preferences"));
    prefs.state.proactive = false;
    localStorage.setItem("aeri_preferences", JSON.stringify(prefs));
  });
  const { main } = await desktopPet(p);
  const drink = main.locator('[data-signal="drink"]');
  const stretch = main.locator('[data-signal="stretch"]');
  const journal = () => main.evaluate(() => JSON.parse(localStorage.getItem("aeri_water_v1")));
  await main.clock.fastForward(1801000);
  await drink.waitFor();
  assert.equal(await main.locator("[data-signal]").count(), 1);
  const box = await drink.boundingBox();
  assert.ok(box.y >= 0 && box.width <= 212 && box.x + box.width <= 260);
  await drink.hover();
  await main.clock.fastForward(9000);
  await drink.getByRole("button", { name: "喝了一杯" }).focus();
  await main.mouse.move(2, 2);
  await main.clock.fastForward(9000);
  await drink.getByRole("button", { name: "喝了一杯" }).press("Enter");
  await drink.waitFor({ state: "detached" });
  assert.equal(await stretch.count(), 0);
  await p.getByText(/今日饮水 1/).waitFor();
  await main.clock.fastForward(62000);
  await stretch.waitFor();
  await main.clock.fastForward(6500);
  assert.equal(await stretch.count(), 1);
  await main.clock.fastForward(2000);
  await stretch.waitFor({ state: "detached" });
  assert.equal((await journal()).stretchToday, 0);
  await p.getByRole("button", { name: "伸个懒腰" }).click();
  await main.locator('canvas[data-action="stretch"]').waitFor();
  await p.getByText("已舒展 1 次").waitFor();
  assert.equal((await journal()).bonus, 2);
});

test("STC-B calibration, vibration and drink credit survive reload and roll over at midnight with timers off", async (t) => {
  const { p } = await studio(t);
  await p.clock.install({ time: new Date(2026, 11, 31, 23, 59) });
  await p.goto(origin + "/#water");
  await p.getByLabel("每日目标").selectOption("4");
  await p.evaluate(async () => {
    const { useHardwareStore: hw } = await import("/src/stores/useHardwareStore.ts");
    const { handleIncomingHardwareEvent } = await import("/src/systems/hardware/adapter.ts");
    const { HW_CMD } = await import("/src/systems/hardware/types.ts");
    hw.setState({ connected: true, sendCommand: async () => {} });
    window.sampleCup = (cm) => handleIncomingHardwareEvent(
      { cmd: cm ? HW_CMD.EVT_DISTANCE : HW_CMD.EVT_TOUCH, data_h: cm, data_l: 0 },
      (update) => {
        const sensorData = { ...hw.getState().sensorData };
        update(sensorData);
        hw.setState({ sensorData });
      },
      hw.getState().sendCommand,
    );
    window.sampleCup(19);
  });
  await p.getByRole("button", { name: "使用当前距离" }).click();
  await p.getByText("19 cm", { exact: true }).last().waitFor();
  await p.evaluate(() => [19, 19, 41, 41, 0, 19, 19, 41, 41, 19, 19].forEach(window.sampleCup));
  await p.getByText(/今日饮水 2/).waitFor();
  assert.equal(await p.getByRole("button", { name: /撤销 \+1/ }).count(), 0);
  await p.getByText(hydrationTip("puppy", 2, 4, 0)).waitFor();
  const add = p.getByRole("button", { name: "喝了一杯" });
  await add.click();
  await p.evaluate(() => [41, 41, 19, 19].forEach(window.sampleCup));
  await p.getByText(/今日饮水 4/).waitFor();
  await p.getByRole("switch", { name: "提醒我喝水" }).click();
  await p.getByRole("button", { name: "伸个懒腰" }).click();
  await p.reload();
  await p.getByText("已舒展 1 次").waitFor();
  await p.getByText("19 cm", { exact: true }).waitFor();
  await add.click();
  await p.getByText(/今日饮水 5/).waitFor();
  await p.clock.fastForward(61000);
  await p.getByText(/今日饮水 0/).waitFor();
  const j = await p.evaluate(() => JSON.parse(localStorage.getItem("aeri_water_v1")));
  assert.equal(j.history["2026-12-31"], 5);
  assert.equal(j.day, "2027-01-01");
  assert.equal(j.stretchToday, 0);
  assert.equal(j.bonus, 8);
  const diary = await p.evaluate(() => JSON.parse(localStorage.getItem("aeri_presence_v1_puppy")));
  assert.equal(diary.entries.filter((e) => e.kind === "water").length, 1);
});

// Retrying a locator click during the hover transition can scroll the button
// to the top and hide the entire stage. Click its visible centre like a pointer.
async function clickPlay(p) {
  const panel = p.getByRole("region", { name: "和桌宠互动" });
  await panel.scrollIntoViewIfNeeded();
  const box = await panel.getByRole("button", { name: "逗玩", exact: true }).boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test("toy play catches once, leaves room controls reachable and preserves the growth cooldown", async (t) => {
  const { p, room } = await studio(t);
  await p.goto(origin + "/#paw");
  const toy = p.locator('[data-toy="飞盘"]');
  const lamp = room.getByRole("switch", { name: "小屋台灯" });
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")));
  await lamp.click();
  await room.getByLabel("骨头 × 1").click();
  assert.equal((await read()).counts.play, 0);
  await clickPlay(p);
  await toy.waitFor();
  assert.equal(await toy.evaluate(el => getComputedStyle(el).pointerEvents), "none");
  assert.equal(await toy.locator("svg").getAttribute("width"), "24");
  await p.locator("canvas[data-action=bounce]").waitFor();
  await lamp.click();
  assert.equal(await lamp.isChecked(), false);
  await p.waitForFunction(() => document.querySelectorAll(".toy-spark").length === 3);
  assert.equal(await toy.count(), 0);
  await p.locator("canvas[data-action=wag_tail]").waitFor();
  await p.locator(".toy-layer").waitFor({ state: "detached" });
  const first = await read();
  assert.equal(first.counts.play, 1);
  await room.click({ position: { x: 14, y: 100 } });
  await toy.waitFor();
  const box = await room.boundingBox();
  assert.ok((await toy.boundingBox()).x < box.x + box.width / 2);
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")).counts.play === 2);
  const second = await read();
  assert.equal(second.counts.play, 2);
  assert.equal(second.points, first.points);
  assert.ok(second.mood.value.energy < first.mood.value.energy);
  await p.getByRole("button", { name: "摸摸", exact: true }).click();
  assert.equal(await p.locator(".toy-layer").count(), 0);
});

test("toy flights are cancelled by sleep, switching, focus and page hiding", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const click = name => p.getByRole("button", { name, exact: true }).click();
  const layer = p.locator(".toy-layer");
  const toss = async name => {
    await clickPlay(p);
    await p.locator('[data-toy="' + name + '"]').waitFor();
  };
  await toss("飞盘");
  await click("哄睡");
  assert.equal(await layer.count(), 0);
  await click("叫醒");
  await toss("飞盘");
  await click("切换到橘子猫");
  assert.equal(await layer.count(), 0);
  await toss("毛线球");
  await click("开始陪伴");
  assert.equal(await layer.count(), 0);
  await click("逗玩");
  assert.equal(await layer.count(), 0);
  await click("结束专注");
  await click("樱花草地");
  assert.equal(await layer.count(), 0);
  await toss("毛线球");
  const hide = hidden => p.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await hide(true);
  assert.equal(await layer.count(), 0);
  await hide(false);
  assert.equal(await layer.count(), 0);
});

test("reduced motion shows a static toy beside the pet and skips sparks", async (t) => {
  const { p } = await studio(t);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.goto(origin + "/#paw");
  const play = p.getByRole("button", { name: "逗玩", exact: true });
  await play.waitFor();
  const time = Date.now();
  await p.clock.install({ time });
  await p.clock.pauseAt(time + 1000);
  await play.evaluate(b => b.click());
  const toy = p.locator("[data-toy]");
  const start = await toy.boundingBox();
  assert.ok(start);
  await p.clock.runFor(256);
  assert.deepEqual(await toy.boundingBox(), start);
  await p.clock.runFor(64);
  assert.equal(await p.locator(".toy-layer").count(), 0);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")).counts.play), 1);
});

test("desktop toy stays within 260x280 and mirrors accepted plays in both directions", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const main = await p.context().newPage();
  await main.setViewportSize({ width: 260, height: 280 });
  await main.goto(origin + "/?window=main");
  await main.locator(".pet-area").hover();
  const heart = main.getByRole("button", { name: "摸摸", exact: true });
  assert.equal(await heart.getAttribute("title"), "摸摸 · 右键抛玩具逗玩");
  const toy = main.locator('.pet-area [data-desktop-toy="飞盘"]');
  await heart.click({ button: "right" });
  await toy.waitFor();
  await p.locator('[data-toy="飞盘"]').waitFor();
  const samples = await main.evaluate(async () => {
    const boxes = [];
    const deadline = performance.now() + 2500;
    while (document.querySelector(".toy-layer") && performance.now() < deadline) {
      for (const el of document.querySelectorAll(".toy-layer > *")) {
        const { left, top, right, bottom } = el.getBoundingClientRect();
        boxes.push({ left, top, right, bottom, spark: el.matches(".toy-spark") });
      }
      await new Promise(requestAnimationFrame);
    }
    return boxes;
  });
  assert.equal(await main.locator(".toy-layer").count(), 0);
  assert.ok(samples.some(s => s.spark) && samples.some(s => !s.spark));
  for (const box of samples)
    assert.ok(box.left >= 0 && box.top >= 0 && box.right <= 260 && box.bottom <= 280, JSON.stringify(box));
  await clickPlay(p);
  await toy.waitFor();
  await p.getByRole("button", { name: "哄睡", exact: true }).click();
  await main.locator("canvas[data-action=sleep]").waitFor();
  assert.equal(await main.locator(".toy-layer").count(), 0);
  assert.equal(await main.evaluate(() => JSON.parse(localStorage.getItem("aeri_growth_v1_puppy")).counts.play), 2);
});

test("all five toy catches use the matching action, then celebrate and chime once", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const play = p.getByRole("button", { name: "逗玩", exact: true });
  await play.waitFor();
  await p.evaluate(() => {
    window.playChimes = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      if (this.frequency.value === 440) window.playChimes++;
      return start.apply(this, args);
    };
  });
  const chimes = () => p.evaluate(() => window.playChimes);
  const stages = [
    ["飞盘", "bounce", "wag_tail"],
    ["毛线球", "excited", "happy"],
    ["胡萝卜", "bounce", "happy"],
    ["竹笋", "walk", "happy"],
    ["羽毛", "curious_look", "excited"],
  ];
  for (const [index, pet] of pets.entries()) {
    const [name, action, celebration] = stages[index];
    if (index) await p.getByRole("button", { name: "切换到" + species[pet], exact: true }).click();
    await clickPlay(p);
    await p.locator('[data-toy="' + name + '"]').waitFor();
    assert.equal(await p.locator("canvas").getAttribute("data-action"), action);
    assert.equal(await chimes(), index);
    await p.waitForFunction(() => document.querySelectorAll(".toy-spark").length === 3);
    assert.equal(await p.locator("canvas").getAttribute("data-action"), celebration);
    await p.locator(".toy-layer").waitFor({ state: "detached" });
    assert.equal(await chimes(), index + 1);
  }
});

// Observe the real Web Audio graph, including the end of scheduled fades.
async function observeAmbient(page) {
  await page.evaluate(() => {
    window.beds = [];
    window.chimes = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && this.buffer.duration === 5) window.beds.push(this);
      return start.apply(this, args);
    };
    const disconnect = AudioNode.prototype.disconnect;
    AudioNode.prototype.disconnect = function (...args) {
      window.beds = window.beds.filter((source) => source !== this);
      return disconnect.apply(this, args);
    };
    const tone = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      if (this.frequency.value > 1) window.chimes.push(this.frequency.value);
      return tone.apply(this, args);
    };
  });
}
const beds = (p, count) => p.waitForFunction((n) => window.beds.length === n, count);

async function checkAmbientLayout(control) {
  assert.ok(await control.evaluate((el) => {
    const section = el.closest("section");
    return section.scrollWidth <= section.clientWidth + 1 &&
      [...section.querySelectorAll("button, input, select, time")].every((node) => {
        const box = node.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
      });
  }));
}

test("desktop presets sync six controls, persist, and undo to the previous custom settings", async (t) => {
  const { p } = await studio(t);
  const custom = { roam: false, windowPerch: true, cursorReaction: false, multiPet: false, frequency: "rare", growthNotes: true };
  const lively = { roam: true, windowPerch: true, cursorReaction: true, multiPet: true, frequency: "often", growthNotes: true };
  const quiet = { roam: false, windowPerch: false, cursorReaction: false, multiPet: false, frequency: "off", growthNotes: false };
  const gentle = { ...lively, multiPet: false, frequency: "normal" };
  await p.evaluate(async state => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ ...state, doubleTap: false, petsAtHome: ["cat"] });
  }, custom);
  await p.getByRole("link", { name: "互动行为" }).click();
  const group = p.getByRole("group", { name: "桌面陪伴模式" });
  const select = name => group.getByRole("button", { name, exact: true }).click();
  const undo = p.getByRole("button", { name: "撤销模式" });
  const checked = name => p.getByRole("switch", { name, exact: true }).isChecked();
  const saved = () => p.evaluate(() => JSON.parse(localStorage.aeri_preferences).state);
  const initial = await saved();
  async function check(name, expected) {
    await group.waitFor();
    assert.deepEqual(await group.locator("[aria-pressed=true] strong").allTextContents(), name ? [name] : []);
    assert.deepEqual({
      roam: await checked("自主漫游"),
      windowPerch: await checked("爬上应用窗口"),
      cursorReaction: await checked("鼠标靠近反应"),
      multiPet: await checked("多宠同屏"),
      frequency: await p.getByLabel("自主动作频率").inputValue(),
      growthNotes: await checked("桌面成长小纸条"),
    }, expected);
    assert.deepEqual(await saved(), { ...initial, ...expected });
  }
  await check(null, custom);
  await select("元气满屋");
  await check("元气满屋", lively);
  await p.getByText("已出场 4 / 5").waitFor();
  await select("元气满屋");
  await undo.click();
  await p.getByText("已恢复原互动设置").waitFor();
  await check(null, custom);
  await select("元气满屋");
  await select("安静勿扰");
  await check("安静勿扰", quiet);
  await select("轻量相伴");
  await check("轻量相伴", gentle);
  await undo.click();
  await check("安静勿扰", quiet);
  await p.reload();
  await check("安静勿扰", quiet);
  assert.equal(await undo.count(), 0);
});

test("desktop preset undo expires after six seconds and clears on any of the six manual edits", async (t) => {
  const { p } = await studio(t);
  const now = Date.now();
  await p.clock.install({ time: now });
  await p.goto(origin + "/#paw");
  await p.reload();
  await p.clock.pauseAt(now + 10000);
  const lively = p.getByRole("button", { name: "元气满屋" });
  const undo = p.getByRole("button", { name: "撤销模式" });
  await lively.click();
  await p.clock.fastForward(5999);
  await lively.click();
  assert.ok(await undo.isVisible());
  await p.clock.fastForward(1);
  await undo.waitFor({ state: "detached" });
  await p.getByRole("button", { name: "安静勿扰" }).click();
  for (const name of ["自主漫游", "爬上应用窗口", "鼠标靠近反应", "多宠同屏", "桌面成长小纸条", "自主动作频率"]) {
    await lively.click();
    await undo.waitFor();
    if (name === "自主动作频率") await p.getByLabel(name).selectOption("rare");
    else await p.getByRole("switch", { name }).click();
    await undo.waitFor({ state: "detached" });
    assert.equal(await lively.getAttribute("aria-pressed"), "false");
  }
});

test("desktop preset undo survives unrelated edits and clears on a change in another window", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const other = await p.context().newPage();
  await other.goto(origin + "/#paw");
  const roam = other.getByRole("switch", { name: "自主漫游" });
  await roam.waitFor();
  const undo = p.getByRole("button", { name: "撤销模式" });
  await p.getByRole("button", { name: "元气满屋" }).click();
  await p.getByRole("switch", { name: "双击摸摸" }).click();
  await undo.waitFor();
  await other.getByRole("switch", { name: "自主漫游", checked: true }).click();
  await undo.waitFor({ state: "detached" });
  assert.equal(await p.getByRole("switch", { name: "自主漫游" }).isChecked(), false);
});

test("desktop presets respect an empty roster and bulk actions only move companions", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const button = name => p.getByRole("button", { name, exact: true });
  const flock = p.getByRole("group", { name: "同伴点选" });
  async function check(home) {
    const count = pets.length - home.length;
    await flock.getByText(`已出场 ${count} / 5`).waitFor();
    assert.equal(await flock.locator("[aria-pressed=true]").count(), count - 1);
    assert.equal(await button("全员出场").isDisabled(), count === 5);
    assert.equal(await button("暂回小屋").isDisabled(), count === 1);
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.aeri_preferences).state.petsAtHome), home);
  }
  const others = pets.filter(id => id !== "puppy");
  await button("元气满屋").click();
  await check([]);
  await button("暂回小屋").click();
  await check(others);
  await button("安静勿扰").click();
  await button("撤销模式").click();
  await check(others);
  await button("轻量相伴").click();
  await button("元气满屋").click();
  await check(others);
  await button("全员出场").click();
  await check([]);
  await flock.getByRole("button", { name: "橘子猫" }).click();
  await check(["cat"]);
  await button("撤销模式").click();
  await flock.waitFor({ state: "detached" });
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.aeri_preferences).state.petsAtHome), ["cat"]);
});

test("desktop summary follows presets, companions and edits, and copies the current profile for two seconds", async (t) => {
  const { p } = await studio(t);
  await p.clock.install();
  await p.getByRole("link", { name: "互动行为" }).click();
  const group = p.getByRole("group", { name: "桌面陪伴模式" });
  await group.waitFor();
  await p.clock.pauseAt(await p.evaluate(() => Date.now() + 10000));
  await p.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.__desktopText = text; } },
    });
  });
  const copy = p.getByRole("button", { name: "复制当前桌面互动配置" });
  const summary = () => group.evaluate(el => el.nextElementSibling.querySelector("span").textContent);
  const cat = p.getByRole("group", { name: "同伴点选" }).getByRole("button", { name: "橘子猫" });
  const lively = n => `当前：元气满屋 · 漫游开 · 爬窗开 · 指针反应开 · 多宠（${n}/5） · 动作活泼 · 纸条开`;
  await group.getByRole("button", { name: "元气满屋" }).click();
  assert.equal(await summary(), lively(5));
  assert.equal(await group.evaluate(el => el.closest("section").querySelectorAll('[role="status"]').length), 1);
  await cat.click();
  assert.equal(await summary(), lively(4));
  await copy.click();
  assert.equal(await copy.textContent(), "已复制");
  assert.equal(await p.evaluate(() => window.__desktopText), "Aeri 桌面互动配置（元气满屋）\n" +
    "漫游 开 · 爬窗 开 · 指针反应 开 · 同屏 多宠（4/5） · 动作频次 活泼 · 成长纸条 开");
  await p.clock.fastForward(1999);
  assert.equal(await copy.getAttribute("data-copied"), "true");
  await p.clock.fastForward(1);
  assert.equal(await copy.textContent(), "复制配置");
  assert.equal(await copy.getAttribute("data-copied"), "false");

  await copy.click();
  await cat.click();
  assert.equal(await copy.textContent(), "复制配置");
  assert.equal(await summary(), lively(5));
  await group.getByRole("button", { name: "安静勿扰" }).click();
  assert.equal(await summary(), "当前：安静勿扰 · 漫游关 · 爬窗关 · 指针反应关 · 独宠 · 动作关闭 · 纸条关");
  await copy.click();
  assert.equal(await p.evaluate(() => window.__desktopText), "Aeri 桌面互动配置（安静勿扰）\n" +
    "漫游 关 · 爬窗 关 · 指针反应 关 · 同屏 独宠 · 动作频次 关闭 · 成长纸条 关");
  await p.getByLabel("自主动作频率").selectOption("rare");
  assert.equal(await copy.textContent(), "复制配置");
  assert.match(await summary(), /^当前：自定义 .*动作安静/);
  await p.getByRole("switch", { name: "鼠标靠近反应" }).click();
  assert.match(await summary(), /指针反应开/);
});

test("desktop summary and copy button fit 1080px day and 390px night with readable contrast", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  await p.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async () => {} },
  }));
  const copy = p.getByRole("button", { name: "复制当前桌面互动配置" });
  for (const night of [false, true]) {
    await p.setViewportSize(night ? { width: 390, height: 844 } : { width: 1080, height: 860 });
    if (night) {
      await p.getByRole("button", { name: "安静勿扰" }).click();
      await p.evaluate(async () => {
        const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
        useSettingsStore.getState().update({ night: true });
      });
    }
    await p.locator(`html[data-night=${night}]`).waitFor();
    await p.getByRole("button", { name: "元气满屋" }).click();
    for (const copied of [false, true]) {
      if (copied) await copy.click();
      await p.mouse.move(0, 0);
      assert.equal(await copy.getAttribute("data-copied"), String(copied));
      await checkSummaryLayout(t, copy, night, copied);
      if (process.env.AERI_P47B_SHOTS === "1" && copied === night) await p.screenshot({
        animations: "disabled", path: `tmp/p47b-behavior-summary-${night ? "night-390" : "day"}.png`,
      });
    }
  }
});

test("desktop presets and flock actions fit desktop day and 390px night", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const group = p.getByRole("group", { name: "桌面陪伴模式" });
  for (const night of [false, true]) {
    await p.setViewportSize(night ? { width: 390, height: 1040 } : { width: 1200, height: 920 });
    if (night) {
      await group.getByRole("button", { name: "安静勿扰" }).click();
      await p.evaluate(async () => {
        const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
        useSettingsStore.getState().update({ night: true });
      });
    }
    await p.locator(`html[data-night=${night}]`).waitFor();
    await group.getByRole("button", { name: "元气满屋" }).click();
    await p.getByText("已切换为「元气满屋」").waitFor();
    await p.mouse.move(0, 0);
    const metrics = await group.evaluate(async el => {
      const section = el.closest("section");
      const main = el.closest("main");
      await document.fonts.ready;
      await Promise.all([...section.querySelectorAll("img")].map(img => img.decode()));
      main.scrollTop += section.getBoundingClientRect().top - main.getBoundingClientRect().top - 16;
      const overflow = [document.documentElement, main, section, ...section.querySelectorAll("*")]
        .filter(node => node.clientWidth && node.scrollWidth > node.clientWidth + 1)
        .map(node => node.outerHTML.slice(0, 90));
      const cards = [...el.querySelectorAll("button")];
      return { overflow, rows: new Set(cards.map(card => card.offsetTop)).size, count: cards.length };
    });
    assert.deepEqual(metrics, { overflow: [], rows: night ? 3 : 1, count: 3 });
    for (const name of ["撤销模式", "元气满屋", "轻量相伴", "安静勿扰", "全员出场", "暂回小屋"]) {
      const visible = await p.getByRole("button", { name, exact: true }).evaluate(el => {
        const rect = el.getBoundingClientRect();
        const main = el.closest("main").getBoundingClientRect();
        return rect.left >= main.left && rect.right <= main.right && rect.top >= main.top && rect.bottom <= main.bottom;
      });
      assert.ok(visible, name);
    }
    if (process.env.AERI_P21B_SHOTS) await p.screenshot({
      animations: "disabled", path: night ? "tmp/p21b-behavior-night-390.png" : "tmp/p21b-behavior-day.png",
    });
  }
});

test("audio presets sync six controls, persist, stop previews and undo to custom preferences", async (t) => {
  const { p } = await studio(t);
  const custom = {
    sfxEnabled: true, sfxVolume: .64, ambientMode: "rain", ambientFocusOnly: false,
    ambientVolume: .43, ttsEnabled: true,
  };
  const voice = { outputChannel: "pc", voiceURI: "test-voice", volume: .72, pitch: 1.1, rate: .86 };
  await p.evaluate(async state => {
    const { useAudioStore } = await import("/src/stores/useAudioStore.ts");
    useAudioStore.setState(state);
  }, { ...custom, ...voice });
  await p.goto(origin + "/#sound");
  await p.reload();
  const group = p.getByRole("group", { name: "声音情景" });
  const select = name => group.getByRole("button", { name, exact: true }).click();
  const undo = p.getByRole("button", { name: "撤销情景" });
  async function check(name, expected) {
    await group.waitFor();
    assert.deepEqual(await group.locator('[aria-pressed=true] strong').allTextContents(), name ? [name] : []);
    assert.deepEqual({
      sfxEnabled: await p.getByRole("switch", { name: "开启交互音效" }).isChecked(),
      sfxVolume: Number(await p.getByLabel("音效音量").inputValue()) / 100,
      ambientMode: await p.getByLabel("声景", { exact: true }).inputValue(),
      ambientFocusOnly: await p.getByRole("switch", { name: "仅专注陪伴时播放" }).isChecked(),
      ambientVolume: Number(await p.getByLabel("环境音量").inputValue()) / 100,
      ttsEnabled: await p.getByRole("switch", { name: "朗读回复" }).isChecked(),
    }, expected);
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.aeri_audio_settings).state),
      { ...expected, ...voice });
  }
  await check(null, custom);
  await observeAmbient(p);
  await p.getByRole("button", { name: "试听环境轻音" }).click();
  await beds(p, 1);
  // Hold a PC utterance open without depending on an installed system voice.
  await p.evaluate(() => {
    speechSynthesis.speak = () => { window.reading = true; };
    speechSynthesis.cancel = () => { window.reading = false; };
  });
  await p.getByRole("button", { name: "试听", exact: true }).click();
  assert.equal(await p.evaluate(() => window.reading), true);
  const focus = { ...custom, sfxEnabled: false, ambientMode: "auto", ambientFocusOnly: true,
    ambientVolume: .28, ttsEnabled: false };
  await select("专注沉浸");
  await check("专注沉浸", focus);
  assert.equal(await p.evaluate(() => window.reading), false);
  await p.getByRole("button", { name: "试听环境轻音" }).waitFor();
  await beds(p, 0);
  await select("专注沉浸");
  await undo.click();
  await p.getByText("已恢复原声音设置").waitFor();
  await check(null, custom);
  assert.equal(await undo.count(), 0);
  await select("专注沉浸");
  await select("夜间免打扰");
  const silent = { ...focus, ambientMode: "off" };
  await check("夜间免打扰", silent);
  await select("温柔陪伴");
  const cozy = { ...custom, sfxVolume: .35, ambientMode: "off", ambientVolume: .28 };
  await check("温柔陪伴", cozy);
  await undo.click();
  await check("夜间免打扰", silent);
  await select("温柔陪伴");
  await p.reload();
  await check("温柔陪伴", cozy);
  assert.equal(await undo.count(), 0);
});

test("audio preset undo expires at six seconds, on manual changes or leaving Voice", async (t) => {
  const { p } = await studio(t);
  const now = Date.now();
  await p.clock.install({ time: now });
  await p.goto(origin + "/#sound");
  await p.reload();
  await p.clock.pauseAt(now + 10000);
  const button = name => p.getByRole("button", { name, exact: true });
  const undo = button("撤销情景");
  await button("温柔陪伴").click();
  assert.equal(await undo.count(), 0);
  await button("专注沉浸").click();
  await p.clock.fastForward(3000);
  await button("夜间免打扰").click();
  await p.clock.fastForward(5999);
  await button("夜间免打扰").click();
  assert.ok(await undo.isVisible());
  await p.clock.fastForward(1);
  await undo.waitFor({ state: "detached" });
  await p.getByLabel("输出设备").selectOption("pc");
  for (const [name, edit] of [
    ["专注沉浸", () => p.getByLabel("音效音量").press("End")],
    ["温柔陪伴", () => p.getByLabel("声景", { exact: true }).selectOption("hearth")],
    ["夜间免打扰", () => p.getByRole("switch", { name: "朗读回复" }).click()],
    ["专注沉浸", () => p.getByLabel("语速").press("Home")],
  ]) {
    await button(name).click();
    await undo.waitFor();
    await edit();
    await undo.waitFor({ state: "detached" });
  }
  await button("温柔陪伴").click();
  await undo.waitFor();
  await p.goto(origin + "/#gear");
  await p.getByRole("heading", { name: "通用设置" }).waitFor();
  await p.goto(origin + "/#sound");
  await button("温柔陪伴").waitFor();
  assert.equal(await undo.count(), 0);
});

test("audio presets fit desktop day and 390px night with readable text and selection", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#sound");
  const group = p.getByRole("group", { name: "声音情景" });
  for (const night of [false, true]) {
    await p.setViewportSize(night ? { width: 390, height: 1040 } : { width: 1200, height: 920 });
    if (night) {
      await p.evaluate(async () => {
        const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
        useSettingsStore.getState().update({ night: true });
      });
      await p.locator("html[data-night=true]").waitFor();
    }
    const name = night ? "夜间免打扰" : "专注沉浸";
    await group.getByRole("button", { name }).click();
    await p.getByText(`已切换为「${name}」`).waitFor();
    await p.getByRole("button", { name: "撤销情景" }).waitFor();
    await p.mouse.move(0, 0);
    await checkPresetLayout(group, night);
    if (process.env.AERI_P19A_SHOTS) await p.screenshot({
      animations: "disabled", path: night ? "tmp/p19a-voice-night-390.png" : "tmp/p19a-voice-day.png",
    });
  }
});

test("pc voice defaults reset with 6s undo and five-pet TTS preview speaks pet line", async (t) => {
  const { p } = await studio(t);
  await p.evaluate(async () => {
    const { useProfileStore } = await import("/src/stores/useProfileStore.ts");
    const { useAudioStore } = await import("/src/stores/useAudioStore.ts");
    useProfileStore.getState().updateProfile({ petName: "团团", petAvatar: "cat" });
    useAudioStore.setState({
      outputChannel: "pc", ttsEnabled: true, voiceURI: "",
      volume: 0.72, rate: 1.45, pitch: 0.85,
      sfxEnabled: true, sfxVolume: 0.35, ambientMode: "off", ambientVolume: 0.35, ambientFocusOnly: false,
    });
  });
  await p.goto(origin + "/#sound");
  await p.reload();
  await p.evaluate(() => {
    window.__spoken = [];
    speechSynthesis.cancel = () => {};
    speechSynthesis.speak = (u) => {
      window.__spoken.push(u.text);
      u.onstart?.();
      u.onend?.();
    };
  });
  await p.getByText("喵～我是团团，窗台晒得刚刚好，今天也慢慢来吧。").waitFor();
  const previewBtn = p.getByRole("button", { name: "试听", exact: true });
  await previewBtn.click();
  assert.deepEqual(await p.evaluate(() => window.__spoken), ["喵～我是团团，窗台晒得刚刚好，今天也慢慢来吧。"]);

  await p.clock.install();
  const rateSlider = p.getByRole("slider", { name: "语速" });
  const pitchSlider = p.getByRole("slider", { name: "音调" });
  assert.equal(await rateSlider.inputValue(), "1.45");
  assert.equal(await pitchSlider.inputValue(), "0.85");

  const resetBtn = p.getByRole("button", { name: "恢复默认电脑音色" });
  assert.equal(await resetBtn.isDisabled(), false);
  await resetBtn.click();
  const undoBtn = p.getByRole("button", { name: "撤销恢复" });
  await undoBtn.waitFor();
  assert.equal(await rateSlider.inputValue(), "1.08");
  assert.equal(await pitchSlider.inputValue(), "1.3");
  if (process.env.AERI_P27A_SHOTS === "1") {
    await p.setViewportSize({ width: 1080, height: 860 });
    await p.getByRole("heading", { name: "电脑音色" }).scrollIntoViewIfNeeded();
    await p.screenshot({ animations: "disabled", path: "tmp/p27a-voice-day.png" });
  }
  await undoBtn.click();
  assert.equal(await rateSlider.inputValue(), "1.45");
  assert.equal(await pitchSlider.inputValue(), "0.85");
  assert.equal(await undoBtn.count(), 0);

  await resetBtn.click();
  await undoBtn.waitFor();
  await p.clock.runFor(6100);
  assert.equal(await undoBtn.count(), 0);
  assert.equal(await resetBtn.isDisabled(), true);

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await p.getByRole("heading", { name: "电脑音色" }).scrollIntoViewIfNeeded();
  assert.ok(await p.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth));
  if (process.env.AERI_P27A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p27a-voice-night-390.png" });
  }
});

test("ambient preview follows summer daylight, stops on demand or after four seconds and persists", async (t) => {
  const { p } = await studio(t);
  await p.evaluate(() => localStorage.setItem("aeri_decor_v1",
    JSON.stringify({ season: "summer", owned: [], layouts: {}, festive: true })));
  await p.goto(origin + "/#sound");
  await p.reload();
  await observeAmbient(p);
  const mode = p.getByLabel("声景", { exact: true });
  const volume = p.getByRole("slider", { name: "环境音量" });
  const preview = p.getByRole("button", { name: "试听环境轻音", exact: true });
  const only = p.getByRole("switch", { name: "仅专注陪伴时播放" });
  assert.equal(await mode.inputValue(), "off");
  assert.ok(await preview.isDisabled());
  assert.ok(await only.isChecked());
  await mode.selectOption("hearth");
  await volume.press("Home");
  assert.ok(await preview.isDisabled());
  await volume.fill("42");
  await preview.click();
  await beds(p, 1);
  await p.getByRole("button", { name: "停止试听环境轻音" }).click();
  await beds(p, 0);
  await mode.selectOption("auto");
  assert.match(await mode.locator("option:checked").innerText(), /窗外细雨/);
  await preview.click();
  await beds(p, 1);
  await preview.waitFor({ timeout: 6000 });
  await beds(p, 0);
  await checkAmbientLayout(mode);
  if (process.env.AERI_P7B_SHOTS) await p.screenshot({ animations: "disabled", path: "tmp/p7b-voice-day.png" });
  await only.click();
  await beds(p, 1);
  await p.reload();
  assert.equal(await volume.inputValue(), "42");
  assert.equal(await mode.inputValue(), "auto");
  assert.ok(!(await only.isChecked()));
  await only.click();
  await p.goto(origin + "/#shirt");
  await p.getByTitle("切换到夜晚").click();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(origin + "/#sound");
  assert.match(await mode.locator("option:checked").innerText(), /夏夜虫鸣/);
  await checkAmbientLayout(mode);
  if (process.env.AERI_P7B_SHOTS) await p.screenshot({ animations: "disabled", path: "tmp/p7b-voice-night.png" });
});

test("ambient focus shortcut recalls the scene, respects sleep and leaves SFX muted during focus", async (t) => {
  const { p, room } = await studio(t);
  await p.goto(origin + "/#sound");
  await observeAmbient(p);
  await p.getByLabel("声景", { exact: true }).selectOption("rain");
  await p.goto(origin + "/#paw");
  const button = (name) => p.getByRole("button", { name, exact: true });
  const shortcut = p.getByRole("button", { name: /^环境音：/ });
  await shortcut.click();
  assert.equal(await shortcut.getAttribute("aria-pressed"), "false");
  await shortcut.click();
  assert.match(await shortcut.innerText(), /窗外细雨/);
  await beds(p, 0);
  await button("开始陪伴").click();
  await beds(p, 1);
  await room.getByRole("switch", { name: "小屋台灯" }).click();
  assert.deepEqual(await p.evaluate(() => window.chimes), []);
  await p.getByRole("timer").scrollIntoViewIfNeeded();
  await shortcut.evaluate((el) => el.closest("section").scrollIntoView({ block: "center" }));
  await checkAmbientLayout(shortcut);
  if (process.env.AERI_P7B_SHOTS) await p.screenshot({ animations: "disabled", path: "tmp/p7b-presence-focus.png" });
  await p.setViewportSize({ width: 390, height: 844 });
  await checkAmbientLayout(shortcut);
  await button("结束专注").click();
  await beds(p, 0);
  await p.goto(origin + "/#sound");
  await p.getByRole("switch", { name: "仅专注陪伴时播放" }).click();
  await beds(p, 1);
  await p.goto(origin + "/#paw");
  await button("哄睡").click();
  await beds(p, 0);
  await button("叫醒").click();
  await beds(p, 1);
  await shortcut.click();
  await beds(p, 0);
});

test("ambient playback transfers from standalone Settings to one trusted main window", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#sound");
  await observeAmbient(p);
  const mode = p.getByLabel("声景", { exact: true });
  await mode.selectOption("breeze");
  const only = p.getByRole("switch", { name: "仅专注陪伴时播放" });
  await only.click();
  await beds(p, 1);
  const main = await p.context().newPage();
  await main.goto(origin + "/?window=main");
  await main.locator(".pet-area").waitFor();
  await observeAmbient(main);
  await beds(p, 0);
  await beds(main, 0);
  await main.keyboard.press("Shift");
  await beds(main, 1);
  await only.click();
  await beds(main, 0);
  await mode.selectOption("crickets");
  await p.getByRole("button", { name: "试听环境轻音" }).click();
  await beds(main, 1);
  await beds(p, 0);
  await p.getByRole("slider", { name: "环境音量" }).press("Home");
  await beds(main, 0);
});

test("ambient invalid local preferences fall back safely and the first shortcut selects auto", async (t) => {
  const { p } = await studio(t);
  await p.evaluate(() => localStorage.setItem("aeri_audio_settings", JSON.stringify({
    version: 0, state: { ambientMode: "constructor", ambientVolume: 2, ambientFocusOnly: "no", sfxEnabled: false },
  })));
  await p.goto(origin + "/#sound");
  await p.reload();
  assert.equal(await p.getByLabel("声景", { exact: true }).inputValue(), "off");
  assert.equal(await p.getByRole("slider", { name: "环境音量" }).inputValue(), "35");
  assert.ok(await p.getByRole("switch", { name: "仅专注陪伴时播放" }).isChecked());
  await p.getByRole("switch", { name: "仅专注陪伴时播放" }).click();
  await observeAmbient(p);
  await p.goto(origin + "/#paw");
  await p.setViewportSize({ width: 390, height: 844 });
  const shortcut = p.getByRole("button", { name: /^环境音：/ });
  await shortcut.click();
  assert.match(await shortcut.innerText(), /跟随季节/);
  await checkAmbientLayout(shortcut);
  await beds(p, 1);
});

const deskTasks = (page) => page.getByRole("region", { name: "今日三件小事" });

async function addDeskTask(page, text) {
  const desk = deskTasks(page);
  await desk.getByPlaceholder("写下今天最想完成的一件小事…").fill(text);
  await desk.getByRole("button", { name: "添加", exact: true }).click();
}

test("desk tasks replenish starters, light three segments and silently restore a checked middle item", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const desk = deskTasks(p);
  const starters = desk.getByRole("group", { name: "快捷灵感" });
  const suggestions = starters.getByRole("button");
  const progress = desk.getByRole("progressbar", { name: "今日小事进度" });
  async function checkProgress(done) {
    assert.equal(await progress.getAttribute("aria-valuenow"), String(done));
    assert.deepEqual(await progress.locator("span").evaluateAll(nodes => nodes.map(n => n.dataset.done)),
      [0, 1, 2].map(i => String(i < done)));
  }
  await checkProgress(0);
  assert.equal(await progress.getAttribute("aria-valuemin"), "0");
  assert.equal(await progress.getAttribute("aria-valuemax"), "3");
  assert.equal(await suggestions.first().innerText(), "散步或伸展 10 分钟");
  await p.getByRole("button", { name: "切换到" + species.cat, exact: true }).click();
  await addDeskTask(p, "读诗");
  assert.equal(await suggestions.first().innerText(), "整理桌面小角落");
  await suggestions.first().click();
  assert.deepEqual(await suggestions.allTextContents(), ["补水并舒展肩颈", "完成一段 25 分钟专注", "清理一个未读收件箱"]);
  await suggestions.first().click();
  assert.equal(await starters.count(), 0);
  assert.deepEqual(await desk.locator("label").allTextContents(), ["读诗", "整理桌面小角落", "补水并舒展肩颈"]);
  const boxes = desk.getByRole("checkbox");
  await boxes.nth(1).check();
  await checkProgress(1);
  await p.locator("canvas[data-action=happy]").waitFor();
  await p.locator("canvas[data-action=idle]").waitFor();
  await observeAmbient(p);
  const saved = () => p.evaluate(key => localStorage.getItem(key), TASKS_STORAGE_KEY);
  const before = await saved();
  await desk.getByRole("button", { name: "删除任务" }).nth(1).click();
  await checkProgress(0);
  await desk.getByRole("status").getByText("已删除「整理桌面小角落」").waitFor();
  await desk.getByRole("button", { name: "撤销删除" }).click();
  await checkProgress(1);
  assert.equal(await saved(), before);
  assert.ok(await boxes.nth(1).isChecked());
  assert.equal(await desk.getByRole("status").innerText(), "");
  assert.deepEqual(await p.evaluate(() => window.chimes), []);
  assert.equal(await p.locator("canvas[data-action=happy]").count(), 0);
  await boxes.first().check();
  await checkProgress(2);
  await boxes.last().check();
  await checkProgress(3);
  await desk.getByText("今日小事全部完成").waitFor();
});

test("desk tasks reset the six-second undo on deletion and clear it at capacity or midnight", async (t) => {
  const { p } = await studio(t);
  await p.clock.install({ time: new Date(2026, 11, 31, 23, 59) });
  await p.goto(origin + "/#paw");
  await p.reload();
  await p.clock.pauseAt(new Date(2026, 11, 31, 23, 59, 49));
  const desk = deskTasks(p);
  const remove = desk.getByRole("button", { name: "删除任务" });
  const undo = desk.getByRole("button", { name: "撤销删除" });
  const starter = desk.getByRole("group", { name: "快捷灵感" }).getByRole("button").first();
  // While the clock is frozen, adding before undo must not reuse the deleted ID.
  await addDeskTask(p, "读书");
  await remove.first().click();
  await starter.click();
  await undo.click();
  assert.deepEqual(await desk.locator("label").allTextContents(), ["读书", "散步或伸展 10 分钟"]);
  await addDeskTask(p, "浇花");
  await remove.first().click();
  await p.clock.fastForward(3000);
  await remove.first().click();
  await p.clock.fastForward(5999);
  assert.ok(await desk.getByText("已删除「散步或伸展 10 分钟」").isVisible());
  await p.clock.fastForward(1);
  await undo.waitFor({ state: "detached" });
  await remove.first().click();
  await starter.click();
  await addDeskTask(p, "收拾书桌");
  assert.ok(await undo.isVisible());
  await starter.click();
  assert.equal(await undo.count(), 0);
  await remove.first().click();
  assert.ok(await undo.isVisible());
  await p.clock.fastForward(2100);
  await undo.waitFor({ state: "detached" });
  assert.equal(await desk.getByRole("checkbox").count(), 0);
});

test("desk tasks fit day and 390px night with undo visible and clear it on cross-window updates", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#paw");
  const other = await p.context().newPage();
  await other.goto(origin + "/#shirt");
  await other.getByTitle("切换到夜晚").waitFor();
  await p.bringToFront();
  const desk = deskTasks(p);
  const undo = desk.getByRole("button", { name: "撤销删除" });
  for (const text of ["给窗台的薄荷浇水", "读完昨晚那一章", "给远方的朋友写封信"]) await addDeskTask(p, text);
  await desk.getByRole("checkbox").first().check();
  await desk.getByRole("button", { name: "删除任务" }).last().click();
  for (const night of [false, true]) {
    if (night) {
      await other.getByTitle("切换到夜晚").click();
      await p.locator("html[data-night=true]").waitFor();
      await p.setViewportSize({ width: 390, height: 844 });
      await desk.evaluate(el => el.scrollIntoView({ block: "center" }));
    } else {
      await p.getByRole("heading", { name: "陪伴时光" }).evaluate(el => {
        el.scrollIntoView({ block: "start" });
        el.closest("main").scrollBy(0, -20);
      });
    }
    await p.mouse.move(0, 0);
    assert.ok(await undo.isVisible());
    assert.equal(await desk.getByRole("progressbar").getAttribute("aria-valuenow"), "1");
    assert.equal(await desk.getByRole("group", { name: "快捷灵感" }).getByRole("button").count(), 3);
    const overflow = await desk.evaluate(el => [document.documentElement, el.closest("main"), el, ...el.querySelectorAll("*")]
      .filter(node => node.clientWidth && node.scrollWidth > node.clientWidth)
      .map(node => node.outerHTML.slice(0, 90)));
    assert.deepEqual(overflow, []);
    if (process.env.AERI_P23B_SHOTS) await p.screenshot({
      animations: "disabled", path: night ? "tmp/p23b-desk-tasks-night-390.png" : "tmp/p23b-desk-tasks-day.png",
    });
  }
  await other.goto(origin + "/#paw");
  await deskTasks(other).getByRole("checkbox").last().check();
  await desk.getByText("2 / 3").waitFor();
  assert.equal(await undo.count(), 0);
});

test("desk tasks persist, limit entries, cheer only when checked and fit the night layout", async (t) => {
  const { p, initial } = await studio(t);
  await p.goto(origin + "/#paw");
  const desk = deskTasks(p);
  const boxes = desk.getByRole("checkbox");
  const cheer = desk.getByRole("status");
  const badge = desk.getByText("今日小事全部完成");
  const tasks = ["给窗台的薄荷浇水", "读完昨晚那一章", "带小边牧去河边散步"];
  for (const text of tasks) await addDeskTask(p, text);
  await desk.getByText("今日三件小事已记满，专注先做完手头这一件吧").waitFor();
  assert.equal(await desk.getByRole("textbox").count(), 0);
  assert.equal(await desk.getByRole("button", { name: "添加" }).count(), 0);
  await p.reload();
  await desk.waitFor();
  assert.deepEqual(await desk.locator("label").allTextContents(), tasks);
  await observeAmbient(p);
  const tones = () => p.evaluate(() => window.chimes);
  await boxes.first().press("Space");
  await p.locator("canvas[data-action=happy]").waitFor();
  assert.equal(await cheer.innerText(), taskCheer("puppy", 1, 3));
  assert.deepEqual(await tones(), [523, 659, 784]);
  // Wait past the sound throttle so it cannot hide an erroneous second chime.
  await p.locator("canvas[data-action=idle]").waitFor();
  await boxes.first().uncheck();
  assert.equal(await cheer.innerText(), "");
  assert.deepEqual(await tones(), [523, 659, 784]);
  await boxes.first().check();
  assert.equal((await tones()).length, 6);
  await boxes.nth(1).check();
  await desk.getByText("2 / 3").waitFor();
  assert.equal(await badge.count(), 0);
  assert.equal(await cheer.innerText(), taskCheer("puppy", 2, 3));
  assert.match(await cheer.locator("img").getAttribute("src"), /puppy\.png/);

  async function layout(file) {
    await p.getByRole("heading", { name: "陪伴时光" }).evaluate((el) => {
      el.scrollIntoView({ block: "start" });
      el.closest("main").scrollBy(0, -20);
    });
    assert.ok(await desk.evaluate((el) => [el, ...el.querySelectorAll("*"), el.closest("main")].every(
      (node) => !node.clientWidth || node.scrollWidth <= node.clientWidth + 1)));
    if (process.env.AERI_P11B_SHOTS) await p.screenshot({ animations: "disabled", path: "tmp/" + file });
  }
  await layout("p11b-tasks-day.png");
  const other = await p.context().newPage();
  await other.goto(origin + "/#shirt");
  await other.getByTitle("切换到夜晚").click();
  await p.locator("html[data-night=true]").waitFor();
  await other.goto(origin + "/#paw");
  const mirror = deskTasks(other);
  await mirror.getByText("2 / 3").waitFor();
  await p.bringToFront();
  await p.setViewportSize({ width: 390, height: 844 });
  await boxes.last().check();
  await badge.waitFor();
  assert.equal(await cheer.innerText(), taskCheer("puppy", 3, 3));
  await mirror.getByText("3 / 3").waitFor();
  assert.equal(await mirror.getByRole("status").innerText(), "");
  await layout("p11b-tasks-night-390.png");
  assert.equal(await p.evaluate(() => localStorage.aeri_growth_v1_puppy), initial.aeri_growth_v1_puppy);
  await mirror.getByRole("button", { name: "删除任务" }).last().click();
  await desk.getByRole("textbox").waitFor();
  assert.equal(await badge.count(), 0);
  assert.equal(await cheer.innerText(), "");
  for (const char of ["书", "W"]) {
    await addDeskTask(p, char.repeat(40));
    assert.ok(await boxes.last().evaluate((el) => el.parentElement.scrollWidth <= el.parentElement.clientWidth));
    await desk.getByRole("button", { name: "删除任务" }).last().click();
  }
});

test("desk tasks clear the list, draft and cheer at local midnight", async (t) => {
  const { p } = await studio(t);
  await p.clock.install({ time: new Date(2026, 11, 31, 23, 59) });
  await p.goto(origin + "/#paw");
  const desk = deskTasks(p);
  await addDeskTask(p, "看书");
  await desk.getByRole("checkbox").check();
  assert.equal(await desk.getByText("今日小事全部完成").count(), 0);
  await desk.getByRole("textbox").fill("昨天的草稿");
  await p.clock.fastForward(61000);
  await desk.getByText("0 / 3").waitFor();
  assert.equal(await desk.getByRole("checkbox").count(), 0);
  assert.equal(await desk.getByRole("textbox").inputValue(), "");
  assert.equal(await desk.getByRole("status").innerText(), "");
  assert.equal(await p.evaluate((key) => localStorage.getItem(key), TASKS_STORAGE_KEY), null);
  await addDeskTask(p, "写信");
  assert.deepEqual(await desk.locator("label").allTextContents(), ["写信"]);
});

test("desk tasks follow the active pet and leave a dragged companion alone", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const desk = deskTasks(p);
  await addDeskTask(p, "给家里打个电话");
  const box = desk.getByRole("checkbox");
  for (const pet of pets) {
    await p.getByRole("button", { name: "切换到" + species[pet], exact: true }).click();
    await box.check();
    assert.equal(await desk.getByRole("status").innerText(), taskCheer(pet, 1, 1));
    await p.locator(`canvas[data-pet=${pet}][data-action=happy]`).waitFor();
    await box.uncheck();
  }
  // Native dragging is not available in a browser, so enter its real controller state.
  await p.evaluate(async () => {
    const { usePetStore } = await import("/src/stores/usePetStore.ts");
    usePetStore.getState().changeState("DRAGGED");
  });
  await box.check();
  assert.ok(await p.getByText("移动中", { exact: true }).isVisible());
  assert.equal(await desk.getByRole("status").innerText(), taskCheer("chick", 1, 1));
});

test("desk tasks send a happy clip to the desktop without interrupting focus or sleep", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const { main } = await desktopPet(p);
  const desk = deskTasks(p);
  for (const text of ["折纸", "读诗", "散步"]) await addDeskTask(p, text);
  const boxes = desk.getByRole("checkbox");
  await observeAmbient(p);
  await boxes.first().check();
  await main.locator("canvas[data-action=happy]").waitFor();
  await main.locator("canvas[data-action=idle]").waitFor();
  await p.getByRole("button", { name: "开始陪伴" }).click();
  await p.getByRole("timer").waitFor();
  await boxes.nth(1).check();
  await main.getByRole("timer").waitFor();
  await p.getByRole("button", { name: "结束专注" }).click();
  await p.getByRole("button", { name: "哄睡", exact: true }).click();
  await p.locator("canvas[data-action=sleep]").waitFor();
  await boxes.last().check();
  await desk.getByText("今日小事全部完成").waitFor();
  assert.ok(await main.locator("canvas[data-action=sleep]").isVisible());
  assert.deepEqual(await p.evaluate(() => window.chimes), [523, 659, 784]);
});

async function openGrowthJournal(t) {
  const { p } = await studio(t);
  const now = new Date(2027, 0, 1, 12);
  await p.clock.install({ time: now });
  const storage = {};
  for (const pet of ["puppy", "cat"]) {
    let g = newGrowth(pet);
    const puppy = pet === "puppy";
    const minutes = puppy ? 25 : 15;
    for (const [i, kind] of (puppy ? ["pat", "play", "sleep", "wake", "pat", "chat"] : ["play"]).entries())
      g = grow(g, kind, +now - (6 - i) * 3600000);
    g.wish = { ...dailyWish(pet, g, localDay(+now)), counts: puppy ? [2, 1, 1] : [1, 0, 0], completedAt: +now };
    storage["aeri_growth_v1_" + pet] = g;
    storage["aeri_presence_v1_" + pet] = {
      sessions: 1, minutes, entries: [{ kind: "focus", at: +now, minutes, complete: true }], signals: [],
    };
  }
  await p.evaluate((entries) => {
    for (const [key, data] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(data));
  }, storage);
  await p.goto(origin + "/#paw");
  await p.reload();
  const book = p.getByRole("region", { name: "成长手账" });
  const download = book.getByRole("button", { name: "导出手账" });
  const saved = book.getByRole("status").filter({ hasText: "已导出手账" });
  assert.equal(await download.count(), 0);
  await book.getByText("翻看手账").click();
  return { p, book, download, saved };
}

test("growth journal downloads follow the selected pet and redact both profile names", async (t) => {
  const { p, book, download, saved } = await openGrowthJournal(t);
  await p.evaluate(async () => {
    const { useConnectionStore } = await import("/src/stores/useSettingsStore.ts");
    const { useProfileStore } = await import("/src/stores/useProfileStore.ts");
    useConnectionStore.setState(({ config }) => ({ config: { ...config, apiKey: "onlyForJournal" } }));
    useProfileStore.getState().updateProfile({
      petName: "糯米 onlyForJournal\n# [链接](https://leak.invalid)", userName: "小林 Bearer abc123 sk-other ~/alice/notes",
    });
  });
  async function exportPet(pet) {
    const waiting = p.waitForEvent("download");
    await download.click();
    const file = await waiting;
    assert.equal(file.suggestedFilename(), `aeri-journal-${pet}-2027-01-01.md`);
    const md = readFileSync(await file.path(), "utf8");
    assert.ok(md.startsWith("# 糯米 【已隐藏】") && md.includes(`（${species[pet]}）· 成长手账`));
    assert.match(md, /陪伴对象：小林 【已隐藏】/);
    assert.doesNotMatch(md, /onlyForJournal|Bearer|abc123|sk-other|Users|alice|leak|\[链接\]|\n# /);
    await saved.waitFor();
    assert.equal(await download.isDisabled(), true);
    return md;
  }
  const puppy = await exportPet("puppy");
  assert.match(puppy, /专注：1 次 · 25 分钟.*飞盘：已收藏 ×2.*尾巴比我先跟你打招呼了.*一起专注了 25 分钟/s);
  assert.doesNotMatch(puppy, /橘子猫|毛线球|15 分钟|这里挺暖/);
  await book.getByRole("button", { name: "切换到橘子猫" }).click();
  assert.equal(await saved.count(), 0);
  assert.equal(await download.isEnabled(), true);
  const cat = await exportPet("cat");
  assert.match(cat, /专注：1 次 · 15 分钟.*毛线球：已收藏 ×1.*这里挺暖.*一起专注了 15 分钟/s);
  assert.doesNotMatch(cat, /小边牧|飞盘|25 分钟|尾巴|你摸了摸/);
  await p.clock.fastForward(3100);
  await saved.waitFor({ state: "hidden" });
  assert.equal(await download.isEnabled(), true);
});

test("growth journal tools fit day and narrow night paper and confirm a successful download", async (t) => {
  const { p, book, download, saved } = await openGrowthJournal(t);
  async function layout(width, height, file) {
    await p.setViewportSize({ width, height });
    await book.evaluate(el => {
      el.scrollIntoView({ block: "start" });
      el.closest("main").scrollBy(0, -16);
    });
    assert.ok(await book.evaluate(el => [el.closest("main"), el, ...el.querySelectorAll("*")].every(
      node => !node.clientWidth || node.scrollWidth <= node.clientWidth + 1)));
    const buttons = await download.evaluate(el => Array.from(el.parentElement.querySelectorAll(":scope > button"), b => {
      const { left, right, top, bottom, height } = b.getBoundingClientRect();
      return { text: b.textContent.trim(), left, right, top, bottom, height };
    }));
    assert.deepEqual(buttons.map(b => b.text), ["生成陪伴明信片", "抽一支今日小签", "复制摘要", "导出手账"]);
    assert.ok(buttons.every(b => b.left >= 0 && b.right <= width && b.top > 0 && b.bottom <= height && b.height === 34));
    assert.equal(buttons[1].top, buttons[0].top);
    assert.ok(buttons[0].right < buttons[1].left);
    assert.equal(buttons[3].top, buttons[2].top);
    assert.ok(buttons[2].right < buttons[3].left);
    if (width === 390) {
      assert.ok(buttons[2].top > buttons[1].bottom);
      assert.equal(buttons[2].left, buttons[0].left);
      assert.equal(buttons[2].right, buttons[0].right);
      assert.equal(buttons[3].left, buttons[1].left);
      assert.equal(buttons[3].right, buttons[1].right);
    } else {
      assert.equal(buttons[2].top, buttons[1].top);
      assert.ok(buttons[1].right < buttons[2].left);
      assert.ok(await saved.isVisible());
    }
    if (process.env.AERI_P15C_SHOTS)
      await p.screenshot({ animations: "disabled", path: "tmp/p15c-journal-" + file + ".png" });
  }
  await p.setViewportSize({ width: 1120, height: 960 });
  const waiting = p.waitForEvent("download");
  await download.click();
  await waiting;
  await saved.waitFor();
  await layout(1120, 960, "day");
  await p.clock.fastForward(3100);
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await layout(390, 900, "night-390");
});

test("growth journal copies a four-line offline summary and resets feedback on timeout or pet change", async (t) => {
  const { p, book, download } = await openGrowthJournal(t);
  await p.clock.pauseAt(await p.evaluate(() => Date.now() + 10000));
  await p.evaluate(async () => {
    const { useConnectionStore } = await import("/src/stores/useSettingsStore.ts");
    const { useProfileStore } = await import("/src/stores/useProfileStore.ts");
    useConnectionStore.setState(({ config }) => ({ config: { ...config, apiKey: "journalSecret" } }));
    useProfileStore.getState().updateProfile({ petName: "豆豆 journalSecret", userName: "私人昵称" });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.summaryText = text; } },
    });
  });
  const copy = book.getByRole("button", { name: "复制成长手账摘要", exact: true });
  async function checkLayout(width, height, theme) {
    await p.setViewportSize({ width, height });
    await book.evaluate(el => {
      el.scrollIntoView({ block: "start" });
      el.closest("main").scrollBy(0, -16);
    });
    assert.ok(await book.evaluate(el =>
      [document.documentElement, el.closest("main"), el, ...el.querySelectorAll("*")].every(
        node => !node.clientWidth || node.scrollWidth <= node.clientWidth)));
    const a = await copy.boundingBox();
    const b = await download.boundingBox();
    assert.equal(a.y, b.y);
    assert.equal(a.height, b.height);
    assert.ok(a.x >= 0 && a.x + a.width < b.x && b.x + b.width <= width && a.y > 0 && a.y + a.height <= height);
    if (process.env.AERI_P47A_SHOTS === "1")
      await p.screenshot({ animations: "disabled", path: `tmp/p47a-growth-summary-${theme}.png` });
  }

  assert.equal(await copy.innerText(), "复制摘要");
  assert.equal(await copy.getByRole("status").count(), 0);
  await checkLayout(1080, 860, "day");
  await copy.click();
  await copy.getByText("已复制").waitFor();
  assert.equal(await copy.getAttribute("data-copied"), "true");
  assert.deepEqual(await p.evaluate(() => window.summaryText.split("\n")), [
    "豆豆 【已隐藏】（小边牧 · 熟稔）",
    "性格：贴心跟班 · 黏人｜相伴 1 天 · 成长点 6",
    "纪念物 3/3 · 专注 25 分钟（1 次）",
    "最近回忆：一起专注了 25 分钟。",
  ]);
  await p.clock.fastForward(1999);
  assert.equal(await copy.innerText(), "已复制");
  await p.clock.fastForward(1);
  await copy.getByText("复制摘要").waitFor();
  assert.equal(await copy.getAttribute("data-copied"), "false");

  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await copy.click();
  await copy.getByText("已复制").waitFor();
  await checkLayout(390, 844, "night-390");
  await book.getByRole("button", { name: "切换到橘子猫" }).click();
  assert.equal(await copy.innerText(), "复制摘要");
  assert.equal(await copy.getAttribute("data-copied"), "false");
  await copy.click();
  await copy.getByText("已复制").waitFor();
  assert.deepEqual(await p.evaluate(() => window.summaryText.split("\n")), [
    "豆豆 【已隐藏】（橘子猫 · 初识）",
    "性格：傲娇 · 慵懒｜相伴 1 天 · 成长点 1",
    "纪念物 1/3 · 专注 15 分钟（1 次）",
    "最近回忆：一起专注了 15 分钟。",
  ]);
  await p.evaluate(() => { navigator.clipboard.writeText = async () => { throw Error("denied"); }; });
  await copy.click();
  await copy.getByText("无法复制").waitFor();
  assert.equal(await copy.getAttribute("data-copied"), "false");
});

test("growth journal guards Keychain access and revokes the URL after a blocked download", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const book = p.getByRole("region", { name: "成长手账" });
  await book.getByText("翻看手账").click();
  const download = book.getByRole("button", { name: "导出手账" });
  for (const status of ["loading", "failed"]) {
    await p.evaluate(async status => {
      const { useKeyStatus } = await import("/src/stores/useSettingsStore.ts");
      useKeyStatus.setState({ status });
    }, status);
    await book.getByRole(status === "loading" ? "status" : "alert").filter({ hasText: "钥匙串" }).waitFor();
    assert.equal(await download.isDisabled(), true);
    assert.equal(await book.getByRole("button", { name: "复制成长手账摘要" }).isDisabled(), true);
  }
  await p.evaluate(async () => {
    const { useKeyStatus } = await import("/src/stores/useSettingsStore.ts");
    useKeyStatus.setState({ status: "secure" });
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = url => {
      if (url === window.failedUrl) window.released = true;
      revoke(url);
    };
    HTMLAnchorElement.prototype.click = function () {
      window.failedUrl = this.href;
      throw Error("download blocked");
    };
  });
  await download.click();
  await book.getByRole("alert").filter({ hasText: "没能导出手账" }).waitFor();
  await p.waitForFunction(() => window.released);
  assert.equal(await download.isEnabled(), true);
  await book.getByRole("button", { name: "切换到橘子猫" }).click();
  assert.equal(await book.getByRole("alert").count(), 0);
});

async function openFortuneTasks(t) {
  const { p } = await studio(t);
  const now = new Date(2027, 0, 2, 10);
  await p.clock.setFixedTime(now);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#paw");
  await p.getByText("翻看手账", { exact: true }).click();
  await p.getByRole("button", { name: "抽一支今日小签" }).click();
  const card = p.getByRole("region", { name: "今日小签" });
  const add = card.getByRole("button", { name: "将今日宜加入今日三件小事" });
  const { goodFor } = drawDailyFortune("puppy", +now);
  await card.getByText(goodFor, { exact: true }).waitFor();
  return { p, card, add, goodFor, desk: deskTasks(p) };
}

test("daily fortune and desk tasks sync additions, undo, deletion and capacity in day and 390px night", async (t) => {
  const { p, card, add, goodFor, desk } = await openFortuneTasks(t);
  const task = desk.getByRole("checkbox", { name: "完成任务：" + goodFor });
  const remove = desk.getByRole("button", { name: "删除任务" }).first();
  const undo = desk.getByRole("button", { name: "撤销删除" });
  async function checkState(text) {
    assert.equal(await add.innerText(), text);
    assert.equal(await add.isEnabled(), text === "加入小事");
    assert.equal(await add.getAttribute("data-added"), String(text === "已在小事"));
    assert.equal(await card.getByRole("status").count(), 1);
    for (const region of [card, desk]) {
      const overflow = await region.evaluate(el => [document.documentElement, el.closest("main"), el, ...el.querySelectorAll("*")]
        .filter(node => node.clientWidth && node.scrollWidth > node.clientWidth)
        .map(node => node.outerHTML.slice(0, 90)));
      assert.deepEqual(overflow, []);
    }
  }
  await checkState("加入小事");
  await add.click();
  await task.waitFor();
  assert.deepEqual(await desk.locator("label").allTextContents(), [goodFor]);
  for (const night of [false, true]) {
    if (night) {
      const appearance = await p.context().newPage();
      await appearance.goto(origin + "/#shirt");
      await appearance.getByTitle("切换到夜晚").click();
      await p.locator("html[data-night=true]").waitFor();
      await p.bringToFront();
      await p.setViewportSize({ width: 390, height: 844 });
    }
    await checkState("已在小事");
    if (process.env.AERI_P43B_SHOTS === "1") {
      await card.evaluate(el => el.scrollIntoView({ block: "start" }));
      await p.mouse.move(0, 0);
      await p.screenshot({
        animations: "disabled", path: night ? "tmp/p43b-fortune-task-night-390.png" : "tmp/p43b-fortune-task-day.png",
      });
    }
  }
  await task.check();
  await remove.click();
  await checkState("加入小事");
  await p.evaluate(name => window.dispatchEvent(new Event(name)), TASKS_UPDATED_EVENT);
  await undo.click();
  assert.ok(await task.isChecked());
  await checkState("已在小事");
  await remove.click();
  await add.click();
  assert.equal(await undo.count(), 0);
  assert.equal(await task.isChecked(), false);
  await remove.click();
  for (const text of ["读书", "浇花", "散步"]) await addDeskTask(p, text);
  await checkState("小事已满");
  assert.equal(await add.getAttribute("title"), "今日三件小事已满 3 项");
  await remove.click();
  await checkState("加入小事");
  await addDeskTask(p, goodFor);
  await checkState("已在小事");
});

test("daily fortune handles blocked task writes, archive restore and cross-window changes", async (t) => {
  const { p, card, add, goodFor, desk } = await openFortuneTasks(t);
  await p.evaluate(key => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) {
        Storage.prototype.setItem = write;
        throw new DOMException("Blocked", "QuotaExceededError");
      }
      return write.call(this, name, value);
    };
  }, TASKS_STORAGE_KEY);
  await add.click();
  await card.getByText("暂时无法保存，未加入今日小事。").waitFor();
  assert.ok(await add.isEnabled());
  assert.equal(await desk.getByRole("checkbox").count(), 0);
  await add.click();
  await add.getByText("已在小事").waitFor();
  const saved = await p.evaluate(key => {
    const value = localStorage.getItem(key);
    localStorage.removeItem(key);
    window.dispatchEvent(new Event("aeri-restored"));
    return value;
  }, TASKS_STORAGE_KEY);
  await add.getByText("加入小事").waitFor();
  assert.equal(await desk.getByRole("checkbox").count(), 0);
  const other = await p.context().newPage();
  await other.goto(origin);
  await other.evaluate(([key, raw]) => localStorage.setItem(key, raw), [TASKS_STORAGE_KEY, saved]);
  await add.getByText("已在小事").waitFor();
  assert.deepEqual(await desk.locator("label").allTextContents(), [goodFor]);
});

test("daily fortune draws once, survives reload and changes only the speaker on the night page", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1030, height: 950 });
  const now = +new Date(2027, 0, 1, 10);
  await p.clock.setFixedTime(new Date(now));
  await p.goto(origin + "/#paw");
  const book = p.getByRole("region", { name: "成长手账" });
  const open = () => book.getByText("翻看手账").click();
  const draw = book.getByRole("button", { name: "抽一支今日小签" });
  const card = book.getByRole("region", { name: "今日小签" });
  const puppy = drawDailyFortune("puppy", now);
  const view = book.getByRole("button", { name: "查看今日小签 · " + puppy.tier });
  async function check(pet, night) {
    const slip = drawDailyFortune(pet, now);
    await card.waitFor();
    const text = await card.innerText();
    for (const value of [slip.tier, slip.dateLabel, slip.subtitle, "今日宜", slip.goodFor, "今日忌", slip.avoid,
      "幸运物", keepsakes[slip.luckyPet][slip.luckyItemIndex], slip.petBlessing]) assert.ok(text.includes(value), value);
    assert.ok(await card.locator('svg[width="20"][viewBox="0 0 16 16"] path').count() > 0);
    assert.equal(await card.getByRole("button", { name: "收起今日小签" }).getAttribute("aria-expanded"), "true");
    await book.evaluate((el) => el.scrollIntoView({ block: "center" }));
    assert.ok(await card.evaluate((el) => [el, ...el.querySelectorAll("*"), el.closest("main")].every(
      (node) => !node.clientWidth || node.scrollWidth <= node.clientWidth)));
    const box = await card.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= p.viewportSize().width);
    assert.equal(await card.evaluate((el) => getComputedStyle(el).backgroundColor),
      night ? "rgb(35, 33, 54)" : "rgb(253, 248, 240)");
    if (process.env.AERI_P9B_SHOTS) await p.screenshot({
      animations: "disabled", path: night ? "tmp/p9b-fortune-night-390.png" : "tmp/p9b-fortune-day.png",
    });
    return text;
  }
  await book.waitFor();
  assert.equal(await draw.count(), 0);
  await open();
  await observeAmbient(p);
  assert.equal(await draw.getAttribute("aria-expanded"), "false");
  await book.evaluate((el) => {
    window.shakes = [];
    el.addEventListener("animationstart", (e) => {
      if (e.target.closest("button[aria-busy=true]")) window.shakes.push(getComputedStyle(e.target).animationDuration);
    });
  });
  await draw.click();
  const original = await check("puppy", false);
  assert.deepEqual(await p.evaluate(() => window.shakes), ["0.36s"]);
  const notes = await p.evaluate(() => window.chimes);
  assert.ok(notes.length > 0);
  assert.ok(await card.evaluate((el) => el === document.activeElement));
  assert.equal(await p.evaluate(() => localStorage.getItem("aeri_fortune_day_v1")), String(puppy.day));
  await card.getByText("收起").press("Enter");
  await view.waitFor();
  assert.ok(await view.evaluate((el) => el === document.activeElement));
  await view.press("Space");
  assert.ok(await card.isVisible());
  assert.deepEqual(await p.evaluate(() => window.shakes), ["0.36s"]);
  assert.deepEqual(await p.evaluate(() => window.chimes), notes);
  await p.reload();
  await open();
  await observeAmbient(p);
  await view.click();
  assert.equal(await card.isVisible(), true);
  assert.equal(await card.innerText(), original);
  assert.deepEqual(await p.evaluate(() => window.chimes), []);
  await book.getByRole("button", { name: "切换到橘子猫" }).click();
  await card.getByText(drawDailyFortune("cat", now).petBlessing).waitFor();
  assert.ok(!(await card.innerText()).includes(puppy.petBlessing));
  const appearance = await p.context().newPage();
  await appearance.goto(origin + "/#shirt");
  await appearance.getByTitle("切换到夜晚").click();
  await p.locator("html[data-night=true]").waitFor();
  await p.bringToFront();
  await p.setViewportSize({ width: 390, height: 1020 });
  await check("cat", true);
});

test("daily fortune follows the lucky item's journal and copies only the current six lines", async (t) => {
  const { p } = await studio(t);
  const now = +new Date(2027, 0, 1, 10);
  const slip = drawDailyFortune("puppy", now);
  assert.notEqual(slip.luckyPet, "puppy");
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.clock.install({ time: now });
  await p.goto(origin + "/#paw");
  await p.reload();
  const other = await p.context().newPage();
  await other.goto(origin + "/#shirt");
  const setCount = (count) => other.evaluate(({ key, index, count }) => {
    const growth = JSON.parse(localStorage.getItem(key));
    delete growth.wish.completedAt;
    growth.wish.counts[index] = count;
    localStorage.setItem(key, JSON.stringify(growth));
  }, { key: "aeri_growth_v1_" + slip.luckyPet, index: slip.luckyItemIndex, count });
  await setCount(0);
  await p.bringToFront();
  await p.clock.pauseAt(now + 10000);
  await p.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.copiedFortune = text; } },
    });
  });
  const book = p.getByRole("region", { name: "成长手账" });
  const card = book.getByRole("region", { name: "今日小签" });
  const copy = card.getByRole("button", { name: "复制今日小签" });
  const close = card.getByRole("button", { name: "收起今日小签" });
  const badge = card.getByText("已收藏 ×3", { exact: true });
  await book.getByText("翻看手账").click();
  await book.getByRole("button", { name: "抽一支今日小签" }).click();
  await card.getByText("待收集", { exact: true }).waitFor();
  await setCount(3);
  await badge.waitFor();

  async function checkLayout(night) {
    await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
    assert.ok(await card.evaluate((el) => [el, ...el.querySelectorAll("*"), el.closest("main"), document.documentElement]
      .every((node) => !node.clientWidth || node.scrollWidth <= node.clientWidth)));
    const box = await card.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= p.viewportSize().width);
    const item = await card.getByText(keepsakes[slip.luckyPet][slip.luckyItemIndex], { exact: true }).boundingBox();
    const tag = await badge.boundingBox();
    assert.ok(night ? tag.x >= item.x + item.width && Math.abs(tag.y - item.y) < 4 : tag.y >= item.y + item.height);
    const button = await copy.boundingBox();
    assert.ok((await close.boundingBox()).x >= button.x + button.width);
    if (process.env.AERI_P25B_SHOTS === "1") await p.screenshot({
      animations: "disabled", path: night ? "tmp/p25b-fortune-night-390.png" : "tmp/p25b-fortune-day.png",
    });
  }

  await copy.click();
  await copy.getByText("已复制").waitFor();
  assert.equal(await copy.getAttribute("data-copied"), "true");
  const text = await p.evaluate(() => window.copiedFortune);
  assert.equal(text.split("\n").length, 6);
  assert.equal(text, formatFortuneText("puppy", slip));
  await checkLayout(false);
  await p.clock.fastForward(1999);
  assert.equal(await copy.innerText(), "已复制");
  await p.clock.fastForward(1);
  await copy.getByText("复制签文").waitFor();
  await copy.click();
  await copy.getByText("已复制").waitFor();
  await book.getByRole("button", { name: "切换到橘子猫" }).click();
  await copy.getByText("复制签文").waitFor();
  assert.equal(await copy.getAttribute("data-copied"), "false");
  await other.getByTitle("切换到夜晚").click();
  await p.locator("html[data-night=true]").waitFor();
  await p.bringToFront();
  await p.setViewportSize({ width: 390, height: 844 });
  await checkLayout(true);
  await copy.click();
  await copy.getByText("已复制").waitFor();
  assert.equal(await p.evaluate(() => window.copiedFortune), formatFortuneText("cat", drawDailyFortune("cat", now)));
  await close.click();
  await book.getByRole("button", { name: /查看今日小签/ }).click();
  await copy.getByText("复制签文").waitFor();

  await p.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error("permission denied"); };
  });
  await copy.click();
  await copy.getByText("无法复制").waitFor();
  await p.clock.fastForward(2000);
  await copy.getByText("复制签文").waitFor();
  await p.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await copy.click();
  await copy.getByText("无法复制").waitFor();
});

test("daily fortune opens immediately with reduced motion and resets at local midnight", async (t) => {
  const { p } = await studio(t);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.clock.install({ time: new Date(2027, 0, 1, 23, 59) });
  await p.goto(origin + "/#paw");
  await p.getByText("翻看手账").click();
  const draw = p.getByRole("button", { name: "抽一支今日小签" });
  const card = p.getByRole("region", { name: "今日小签" });
  await draw.click();
  assert.equal(await card.isVisible(), true);
  assert.equal(await card.locator("time").innerText(), "2027.01.01");
  await p.clock.fastForward(61000);
  await draw.waitFor();
  assert.equal(await card.count(), 0);
  await draw.click();
  assert.equal(await card.locator("time").innerText(), "2027.01.02");
});

test("postcard paints local stats, original sprites and independent paper, then downloads the same PNG", async (t) => {
  const { p, initial } = await studio(t);
  const now = new Date(2026, 11, 31, 12);
  await p.clock.setFixedTime(now);
  const journal = rollJournal(undefined, +now);
  journal.history = { [week(journal.day)[0]]: 6, [journal.day]: 3 };
  const storage = {
    aeri_water_v1: journal,
    aeri_decor_v1: { owned: [], layouts: {}, season: "auto", festive: true, accessories: ["sakura_clip"], wearing: { cat: "sakura_clip" } },
  };
  for (const pet of ["puppy", "cat"]) {
    let g = JSON.parse(initial["aeri_growth_v1_" + pet]);
    const days = pet === "puppy" ? 12 : 5;
    for (let i = days - 1; i >= 0; i--) {
      g = grow(g, "pat", +new Date(2026, 11, 31 - i, 9));
      g = grow(g, "play", +new Date(2026, 11, 31 - i, 10));
    }
    storage["aeri_growth_v1_" + pet] = g;
    storage["aeri_presence_v1_" + pet] = { sessions: days, minutes: days * 25, entries: [], signals: [] };
  }
  await p.evaluate((entries) => {
    for (const [key, data] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(data));
  }, storage);
  await p.goto(origin + "/#paw");
  await p.reload();
  const book = p.getByRole("region", { name: "成长手账" });
  const generate = book.getByRole("button", { name: "生成陪伴明信片" });
  const card = book.getByRole("region", { name: "陪伴明信片" });
  const canvas = card.locator('canvas[role=img][aria-busy=false]');
  const shot = async (name) => {
    await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
    if (process.env.AERI_P7C_SHOTS) await p.screenshot({ animations: "disabled", path: "tmp/p7c-postcard-" + name + ".png" });
  };
  const pixels = () => canvas.evaluate((el) => {
    const ctx = el.getContext("2d");
    const rgba = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
    return { size: [el.width, el.height], paper: rgba(24, 24), room: rgba(70, 60),
      pet: rgba(230, 200), clip: rgba(198, 140), smoothing: ctx.imageSmoothingEnabled };
  });
  await book.waitFor();
  assert.equal(await generate.count(), 0);
  await book.getByText("翻看手账").click();
  await generate.click();
  assert.match(await canvas.getAttribute("aria-label"), /小边牧 · 冬，相伴 12 天，近7日互动 14 次，专注 300 分钟，近7日喝水 9 杯/);
  const day = await pixels();
  assert.deepEqual(day.size, [840, 520]);
  assert.equal(day.smoothing, false);
  assert.deepEqual(day.paper, [253, 248, 240, 255]);
  assert.notDeepEqual(day.room, day.paper);
  assert.notDeepEqual(day.pet, day.room);
  await shot("puppy-day");
  const download = p.waitForEvent("download");
  await card.getByText("保存 PNG").click();
  const file = await download;
  assert.equal(file.suggestedFilename(), "aeri-postcard-puppy-20261231.png");
  const png = PNG.sync.read(readFileSync(await file.path()));
  assert.deepEqual([png.width, png.height], [840, 520]);
  const preview = await canvas.evaluate((el) => el.toDataURL().split(",")[1]);
  assert.deepEqual(png.data, PNG.sync.read(Buffer.from(preview, "base64")).data);
  if (process.env.AERI_P7C_SHOTS) await file.saveAs("tmp/p7c-postcard-export.png");

  await card.getByRole("button", { name: "星夜绒蓝" }).click();
  const night = await pixels();
  assert.deepEqual(night.paper, [35, 33, 54, 255]);
  assert.notDeepEqual(night.room, day.room);
  assert.deepEqual(night.pet, day.pet);
  assert.equal(await p.locator("html").getAttribute("data-night"), "false");
  const pick = (pet) => book.getByRole("button", { name: "切换到" + species[pet] }).click();
  await pick("cat");
  assert.match(await canvas.getAttribute("aria-label"), /橘子猫 · 冬，相伴 5 天，近7日互动 10 次，专注 125 分钟/);
  const cat = await pixels();
  assert.deepEqual(cat.paper, day.paper);
  assert.notDeepEqual(cat.pet, night.pet);
  assert.deepEqual(cat.clip, [255, 182, 206, 255]);
  const appearance = await p.context().newPage();
  await appearance.goto(origin + "/#shirt");
  await appearance.getByTitle("切换到夜晚").click();
  await p.locator('html[data-night=true]').waitFor();
  await p.bringToFront();
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("cat-night");
  assert.ok(await card.evaluate((el) => el.scrollWidth <= el.clientWidth && el.closest("main").scrollWidth <= el.closest("main").clientWidth));
  const box = await canvas.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390 && Math.abs(box.width * 520 / 840 - box.height) < 1);
  await appearance.getByRole("button", { name: "布置小屋" }).click();
  await appearance.getByRole("button", { name: "四季与节日" }).click();
  await appearance.getByRole("button", { name: "夏", exact: true }).click();
  await card.getByRole("img", { name: /橘子猫 · 夏/ }).waitFor();
  assert.notDeepEqual((await pixels()).room, cat.room);
  await card.getByText("收起").click();
  await generate.waitFor();
  assert.equal(await card.count(), 0);
});

test("postcard cancels late images on pet switch or collapse and handles failed exports", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const book = p.getByRole("region", { name: "成长手账" });
  await book.getByText("翻看手账").click();
  const card = book.getByRole("region", { name: "陪伴明信片" });
  const ready = card.locator('canvas[role=img][aria-busy=false]');
  await p.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    const pending = new Promise((resolve) => { window.release = resolve; });
    HTMLImageElement.prototype.decode = function () {
      return this.src.includes("puppy.png") ? pending : decode.call(this);
    };
  });
  await book.getByText("生成陪伴明信片").click();
  await card.locator('canvas[aria-busy=true]').waitFor({ state: "attached" });
  await card.getByText("收起").click();
  await book.getByText("生成陪伴明信片").click();
  await card.locator('canvas[aria-busy=true]').waitFor({ state: "attached" });
  await book.getByRole("button", { name: "切换到橘子猫" }).click();
  const cat = await ready.evaluate((el) => el.toDataURL());
  await p.evaluate(() => window.release());
  assert.ok(await ready.evaluate((el, expected) => el.toDataURL() === expected, cat));
  await ready.evaluate((el) => { el.toBlob = (callback) => callback(null); });
  await card.getByText("保存 PNG").click();
  await card.getByRole("alert").waitFor();
  // Check the centre of every opaque block against the first native idle cel.
  for (const pet of pets.slice(1)) {
    await book.getByRole("button", { name: "切换到" + species[pet] }).click();
    const encoded = await ready.evaluate((el) => el.toDataURL().split(",")[1]);
    const actual = PNG.sync.read(Buffer.from(encoded, "base64"));
    const atlas = PNG.sync.read(readFileSync(`src/assets/motion/${pet}.png`));
    for (let y = 0; y < 48; y++) {
      for (let x = 0; x < 48; x++) {
        const src = 4 * (y * atlas.width + x);
        if (atlas.data[src + 3] !== 255) continue;
        const dest = 4 * ((46 + y * 5) * actual.width + 110 + x * 5);
        assert.equal(actual.data.readUInt32BE(dest), atlas.data.readUInt32BE(src), pet + " pixel " + x + "," + y);
      }
    }
  }
  await book.getByRole("button", { expanded: true }).click();
  assert.equal(await card.count(), 0);
});

async function mockPostcardClipboard(p) {
  await p.evaluate(() => {
    window.__copied = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copied.push(text); } },
    });
  });
}

test("postcard cycles pet quotes, copies summary cleanly and fits 390px dark mode", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  await mockPostcardClipboard(p);
  const book = p.getByRole("region", { name: "成长手账" });
  await book.getByRole("button", { expanded: false }).click();
  await book.getByRole("button", { name: /生成陪伴明信片/ }).click();
  const card = book.getByRole("region", { name: "陪伴明信片" });
  const canvas = card.locator('canvas[aria-busy="false"]');
  await canvas.waitFor();
  const firstLabel = await canvas.getAttribute("aria-label");

  await card.getByRole("button", { name: "换一句寄语" }).click();
  await canvas.waitFor();
  const secondLabel = await canvas.getAttribute("aria-label");
  assert.notEqual(secondLabel, firstLabel);

  const copyBtn = card.getByRole("button", { name: "复制明信片寄语" });
  await copyBtn.click();
  await card.getByText("已复制").waitFor();
  const copied = await p.evaluate(() => window.__copied);
  assert.equal(copied.length, 1);
  assert.ok(copied[0].startsWith("Aeri 陪伴明信片 · "));
  assert.ok(copied[0].includes("小边牧"));
  assert.equal(copied[0].split("\n").length, 3);

  if (process.env.AERI_P27B_SHOTS === "1") {
    await p.setViewportSize({ width: 1080, height: 860 });
    await card.scrollIntoViewIfNeeded();
    await p.screenshot({ animations: "disabled", path: "tmp/p27b-postcard-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await canvas.waitFor();
  await card.scrollIntoViewIfNeeded();
  assert.ok(await p.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth));
  if (process.env.AERI_P27B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p27b-postcard-night-390.png" });
  }
});

test("postcard paper and custom quote match preview, clipboard and PNG at 1080px day and 390px night", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#paw");
  await mockPostcardClipboard(p);
  const book = p.getByRole("region", { name: "成长手账" });
  await book.getByText("翻看手账").click();
  const open = book.getByRole("button", { name: "生成陪伴明信片" });
  await open.click();
  const card = book.getByRole("region", { name: "陪伴明信片" });
  const canvas = card.locator('canvas[role=img][aria-busy=false]');
  const group = card.getByRole("group", { name: "明信片纸张画风" });
  const selected = group.getByRole("button", { pressed: true });
  const input = card.getByRole("textbox", { name: "自定义明信片寄语" });
  const clear = card.getByRole("button", { name: "清空" });
  const label = () => canvas.getAttribute("aria-label");
  const scene = () => canvas.evaluate(el => [...el.getContext("2d").getImageData(70, 60, 1, 1).data]);
  const preview = async () => PNG.sync.read(Buffer.from(await canvas.evaluate(el => el.toDataURL().split(",")[1]), "base64"));
  assert.deepEqual(await group.getByRole("button").allTextContents(), ["跟随昼夜", "奶油手账", "樱花和纸", "星夜绒蓝"]);
  assert.equal(await selected.textContent(), "跟随昼夜");
  assert.equal(await input.getAttribute("maxlength"), "36");
  const first = await label();
  const day = await scene();
  const cream = await preview();
  await group.getByText("奶油手账").click();
  assert.ok(cream.data.equals((await preview()).data));
  await input.fill("春".repeat(36));
  await card.getByText("36/36").waitFor();
  assert.ok((await label()).endsWith("春".repeat(36)));
  const fullLine = await preview();
  await input.fill("春".repeat(35) + "夏");
  assert.ok(!fullLine.data.equals((await preview()).data), "the last character is visible on the canvas");
  await clear.click();
  assert.equal(await label(), first);
  assert.equal(await clear.count(), 0);

  for (const night of [false, true]) {
    if (night) {
      await p.setViewportSize({ width: 390, height: 844 });
      await p.evaluate(async () => {
        const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
        useSettingsStore.getState().update({ night: true });
      });
      await p.locator("html[data-night=true]").waitFor();
      assert.deepEqual(await scene(), day, "sakura stays light when the app turns dark");
    }
    const theme = night ? "星夜绒蓝" : "樱花和纸";
    const quote = night ? "晚安，明天也一起散步吧。" : "把今天的小欢喜，寄给明天的我们。🌸";
    await group.getByText(theme).click();
    assert.equal(await selected.textContent(), theme);
    const before = await preview();
    if (night) assert.notDeepEqual(await scene(), day);
    else assert.deepEqual(await scene(), day);
    await input.fill(quote);
    await card.getByText(Array.from(quote).length + "/36").waitFor();
    assert.ok((await label()).endsWith(quote));
    const painted = await preview();
    const quoteArea = png => png.data.subarray(400 * 840 * 4, 460 * 840 * 4);
    assert.ok(!quoteArea(painted).equals(quoteArea(before)));
    assert.equal(painted.data.readUInt32BE(0), night ? 0x232136ff : 0xfff5f7ff);
    await input.blur();
    await card.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const layout = await card.evaluate(el => {
      const nodes = [document.documentElement, el.closest("main"), el, ...el.querySelectorAll("*")];
      const overflow = nodes.filter(node => node.clientWidth && node.scrollWidth > node.clientWidth);
      const blocked = [...el.querySelectorAll("button, input")].filter(node => {
        const r = node.getBoundingClientRect();
        return r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight ||
          !node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
      return [...overflow, ...blocked].map(node => node.outerHTML.slice(0, 100));
    });
    assert.deepEqual(layout, [], theme);
    if (process.env.AERI_P43A_SHOTS === "1") await p.screenshot({
      animations: "disabled", path: night ? "tmp/p43a-postcard-night-390.png" : "tmp/p43a-postcard-day.png",
    });
    await card.getByRole("button", { name: "复制明信片寄语" }).click();
    await card.getByText("已复制").waitFor();
    assert.equal(await p.evaluate(() => window.__copied.at(-1).split("\n").at(-1)), `“${quote}”`);
    const download = p.waitForEvent("download");
    await card.getByText("保存 PNG").click();
    const png = PNG.sync.read(readFileSync(await (await download).path()));
    assert.deepEqual([png.width, png.height], [840, 520]);
    assert.ok(png.data.equals(painted.data));
    await card.getByText("换一句寄语").click();
    assert.equal(await input.inputValue(), "");
    assert.equal(await clear.count(), 0);
    const next = await label();
    assert.ok(!next.includes(quote));
    assert.notEqual(next, first);
  }
  await input.fill("只给小边牧");
  await book.getByRole("button", { name: "切换到橘子猫" }).click();
  assert.equal(await selected.textContent(), "跟随昼夜");
  assert.equal(await input.inputValue(), "");
  await group.getByText("奶油手账").click();
  assert.deepEqual(await scene(), day);
  await input.fill("只写一次");
  await card.getByText("收起").click();
  await open.click();
  assert.equal(await input.inputValue(), "");
  assert.equal(await selected.textContent(), "跟随昼夜");
  assert.notDeepEqual(await scene(), day);
});

test("companion panel shows live mood whisper and switches all five pets inline", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#paw");
  const panel = p.getByRole("region", { name: "和桌宠互动" });
  await panel.getByText("状态平平稳稳，摸摸、逗玩或哄睡都可以哦。").waitFor();

  const switcher = panel.getByRole("group", { name: "快捷切换互动伙伴" });
  assert.equal(await switcher.getByRole("button", { name: "小边牧" }).getAttribute("aria-pressed"), "true");
  await switcher.getByRole("button", { name: "橘子猫" }).click();
  assert.equal(await switcher.getByRole("button", { name: "橘子猫" }).getAttribute("aria-pressed"), "true");
  assert.equal(await switcher.getByRole("button", { name: "小边牧" }).getAttribute("aria-pressed"), "false");

  await p.evaluate(async () => {
    const { usePetStore } = await import("/src/stores/usePetStore.ts");
    usePetStore.setState({ emotion: { joy: 0.85, sadness: 0, energy: 0.7, boredom: 0, curiosity: 0, affection: 0.8 } });
  });
  await panel.getByText("心情亮晶晶，最喜欢黏在你身边摇尾巴！").waitFor();

  if (process.env.AERI_P27C_SHOTS === "1") {
    await p.setViewportSize({ width: 1080, height: 860 });
    await panel.scrollIntoViewIfNeeded();
    await p.screenshot({ animations: "disabled", path: "tmp/p27c-companion-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await panel.scrollIntoViewIfNeeded();
  assert.ok(await p.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth));
  if (process.env.AERI_P27C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p27c-companion-night-390.png" });
  }
});

async function openFamilyAlbum(p, counts, night) {
  const entries = {
    aeri_preferences: { version: 0, state: { night, layouts: { puppy: [2, 1, -1], cat: [1, 0, 2] } } },
  };
  for (const [i, pet] of pets.entries()) {
    const g = newGrowth(pet);
    g.wish = { ...dailyWish(pet, g, localDay()), counts: counts[i] };
    entries["aeri_growth_v1_" + pet] = g;
  }
  await p.evaluate((data) => {
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
  }, entries);
  await p.setViewportSize(night ? { width: 390, height: 844 } : { width: 1080, height: 860 });
  await p.goto(origin + "/#user");
  await p.reload();
  const toggle = p.getByRole("button", { name: /全员像素纪念物图鉴/ });
  const album = p.getByRole("region", { name: "全员像素纪念物图鉴" });
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.equal(await album.isVisible(), false);
  const total = p.getByRole("button", { name: "像素纪念物", exact: true });
  await (night ? total : toggle).click();
  await album.waitFor();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  assert.equal(await total.getAttribute("aria-expanded"), "true");
  return { toggle, album };
}

test("family passport keepsake album filters by ownership, fits 390px night and switches pets for wishes", async (t) => {
  const { p } = await studio(t);
  const counts = [[3, 0, 1], [1, 2, 0], [2, 1, 1], [0, 0, 0], [0, 1, 0]];
  for (const night of [false, true]) {
    const { toggle, album } = await openFamilyAlbum(p, counts, night);
    assert.equal(await p.locator("html[data-night=true]").count(), Number(night));
    const progress = p.getByRole("progressbar", { name: "纪念物收集进度" });
    assert.equal(await progress.getAttribute("aria-valuenow"), "8");
    assert.equal(await progress.getAttribute("aria-valuemax"), "15");
    assert.match(await toggle.innerText(), /已收集 8 \/ 15/);
    await album.getByText("共获赠 12 次 · 1 / 5 只伙伴已集齐").waitFor();
    const petGroup = (pet) => album.getByRole("group", { name: species[pet], exact: true });
    for (const pet of pets) assert.equal(await petGroup(pet).locator("svg[width='32'][height='32']").count(), 3);
    for (const [pet, name, label] of [
      ["puppy", "飞盘", "矮柜"], ["puppy", "铃铛", "已收起"], ["cat", "毛线球", "垫旁"], ["cat", "小鱼干", "墙架"],
    ]) await petGroup(pet).locator("[data-locked=false]").filter({ hasText: name }).getByText(label).waitFor();
    await petGroup("puppy").getByRole("link", { name: /去完成今日心愿/ }).waitFor();
    await petGroup("bunny").getByText("已集齐", { exact: true }).waitFor();
    assert.equal(await album.locator("[data-locked=true]").filter({ hasText: "完成今日心愿解锁" }).count(), 7);
    await album.locator("img").evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())));
    await toggle.evaluate((el) => el.scrollIntoView({ block: "start" }));
    assert.deepEqual(await p.locator("main").evaluate((el) => [document.documentElement, el, ...el.querySelectorAll("*")]
      .filter((node) => node.clientWidth && node.scrollWidth > node.clientWidth)
      .map((node) => node.className)), []);
    if (process.env.AERI_P23A_SHOTS === "1") await p.screenshot({
      animations: "disabled",
      path: night ? "tmp/p23a-keepsake-album-night-390.png" : "tmp/p23a-keepsake-album-day.png",
    });
    const filters = album.getByRole("group", { name: "纪念物筛选" });
    for (const [label, collected, locked] of [["已收集 (8)", 8, 0], ["待收集 (7)", 0, 7], ["全部 (15)", 8, 7]]) {
      const button = filters.getByRole("button", { name: label });
      await button.click();
      assert.equal(await button.getAttribute("aria-pressed"), "true");
      assert.equal(await album.locator("[data-locked=false]").count(), collected);
      assert.equal(await album.locator("[data-locked=true]").count(), locked);
      assert.equal(await petGroup("panda").count(), Number(locked > 0));
      assert.equal(await petGroup("bunny").count(), Number(collected > 0));
    }
    if (night) {
      await petGroup("cat").getByRole("link", { name: /换它去许愿/ }).click();
      await p.getByRole("group", { name: "今日小心愿" }).waitFor();
      assert.equal(new URL(p.url()).hash, "#paw");
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.aeri_user_profile).state.petAvatar), "cat");
    } else {
      await toggle.click();
      await album.waitFor({ state: "hidden" });
    }
  }
});

test("family passport keepsake album shows the first wish and full collection empty states", async (t) => {
  const { p } = await studio(t);
  const { album } = await openFamilyAlbum(p, pets.map(() => [0, 0, 0]), false);
  await album.getByRole("button", { name: "已收集 (0)" }).click();
  await album.getByText(/还没有收到像素纪念物/).waitFor();
  await album.getByRole("link", { name: "前往互动行为" }).click();
  await p.getByRole("group", { name: "今日小心愿" }).waitFor();
  const full = await openFamilyAlbum(p, pets.map(() => [1, 1, 1]), true);
  await full.toggle.getByText("全图鉴达成").waitFor();
  assert.equal(await full.album.getByRole("link").count(), 0);
  await full.album.getByRole("button", { name: "待收集 (0)" }).click();
  await full.album.getByText("五只伙伴的 15 件像素纪念物已全部集齐！").waitFor();
});

async function seedFamilyPassport(p) {
  const entries = {
    aeri_water_v1: { ...rollJournal(), bonus: 7 },
    aeri_decor_v1: {
      owned: ["frame"], accessories: ["red_scarf", "sakura_clip"],
      wearing: { puppy: "red_scarf", bunny: "sakura_clip" }, layouts: {}, season: "auto", festive: true,
    },
  };
  for (const [i, pet] of pets.entries()) {
    const g = newGrowth(pet);
    g.points = [28, 10, 6, 4, 3][i];
    g.days = [18, 9, 5, 3, 2][i];
    g.wish = { ...dailyWish(pet, g, localDay()), counts: [[2,1,1], [1,0,0], [0,1,1], [1,0,1], [0,0,0]][i] };
    entries["aeri_growth_v1_" + pet] = g;
    entries["aeri_presence_v1_" + pet] = {
      sessions: Number(i < 4), minutes: i < 4 ? 25 : 0, bonus: i < 4 ? 10 : 0, entries: [], signals: [],
    };
  }
  await p.evaluate((data) => {
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
  }, entries);
  await p.reload();
}

test("family passport milestones reflect saved totals and fit a 390px night viewport", async (t) => {
  const { p } = await studio(t);
  await p.clock.setFixedTime(new Date(2027, 1, 10, 12));
  await seedFamilyPassport(p);
  await p.goto(origin + "/#user");
  await p.getByLabel("生日月份").selectOption("2");
  await p.getByLabel("生日日期").selectOption("29");
  const hint = p.getByText("生日当天五只伙伴会为你送上祝福 · 还有 18 天", { exact: true });
  const strip = p.getByRole("region", { name: "陪伴里程碑" });
  for (const night of [false, true]) {
    if (night) {
      await p.goto(origin + "/#shirt");
      await p.getByTitle("切换到夜晚").click();
      await p.goto(origin + "/#user");
    }
    await p.setViewportSize(night ? { width: 390, height: 844 } : { width: 1080, height: 860 });
    assert.equal(await p.locator("html[data-night=true]").count(), Number(night));
    await hint.waitFor();
    await strip.getByText("3 / 5 已达成", { exact: true }).waitFor();
    const earned = strip.locator("[data-unlocked=true]");
    assert.deepEqual(await earned.locator("strong").allTextContents(), ["初遇相伴", "静心一小时", "纪念物收藏家"]);
    assert.equal(await earned.getByText("已达成", { exact: true }).count(), 3);
    const pending = strip.locator("[data-unlocked=false]");
    assert.equal(await pending.count(), 2);
    for (const [title, current, target, unit] of [["温馨小屋主", 1, 5, "件家具"], ["五宠满堂彩", 51, 300, "成长点"]]) {
      const item = pending.filter({ hasText: title });
      await item.getByText(`${current} / ${target} ${unit}`, { exact: true }).waitFor();
      const bar = item.getByRole("progressbar", { name: title });
      assert.equal(await bar.getAttribute("aria-valuenow"), String(current));
      assert.equal(await bar.getAttribute("aria-valuemax"), String(target));
    }
    assert.equal(await strip.getByRole("listitem").evaluateAll((items) =>
      items.filter((item) => item.offsetTop === items[0].offsetTop).length), night ? 2 : 5);
    assert.deepEqual(await p.locator("main").evaluate((el) => [document.documentElement, el, ...el.querySelectorAll("*")]
      .filter((node) => node.clientWidth && node.scrollWidth > node.clientWidth)
      .map((node) => node.className)), []);
    if (process.env.AERI_P25C_SHOTS === "1") {
      await p.locator("main img").evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())));
      const bottom = night ? strip : p.getByRole("region", { name: "五宠陪伴总览" });
      await bottom.evaluate((el) => {
        const main = el.closest("main");
        main.scrollTop += el.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom + 11;
      });
      await p.screenshot({
        animations: "disabled",
        path: night ? "tmp/p25c-milestones-night-390.png" : "tmp/p25c-milestones-day.png",
      });
    }
  }
  const other = await p.context().newPage();
  await other.goto(origin);
  await other.evaluate(() => {
    const decor = JSON.parse(localStorage.aeri_decor_v1);
    decor.owned = ["frame", "books", "vine", "tea", "rug"];
    localStorage.setItem("aeri_decor_v1", JSON.stringify(decor));
    const growth = JSON.parse(localStorage.aeri_growth_v1_puppy);
    growth.points += 249;
    localStorage.setItem("aeri_growth_v1_puppy", JSON.stringify(growth));
  });
  await strip.getByText("5 / 5 已达成", { exact: true }).waitFor();
  assert.equal(await strip.locator("[data-unlocked=true]").count(), 5);
  assert.equal(await strip.getByRole("progressbar").count(), 0);
});

test("family passport milestones filter between unlocked and pending in day and 390px night", async (t) => {
  const { p } = await studio(t);
  await seedFamilyPassport(p);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#user");
  const strip = p.getByRole("region", { name: "陪伴里程碑" });
  const filters = strip.getByRole("tablist", { name: "筛选陪伴里程碑" });
  await filters.waitFor();

  await filters.getByRole("tab", { name: "进行中 (2)" }).click();
  assert.equal(await filters.getByRole("tab", { name: "进行中 (2)" }).getAttribute("aria-selected"), "true");
  assert.deepEqual(await strip.locator("li strong").allTextContents(), ["温馨小屋主", "五宠满堂彩"]);
  await strip.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P53C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p53c-milestones-filter-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await filters.getByRole("tab", { name: "已达成 (3)" }).click();
  assert.deepEqual(await strip.locator("li strong").allTextContents(), ["初遇相伴", "静心一小时", "纪念物收藏家"]);
  await strip.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P53C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p53c-milestones-filter-night-390.png" });
  }

  // Switching to empty pending state when all 5 milestones are unlocked.
  await p.evaluate(async () => {
    const { useDecorStore } = await import("/src/stores/useDecorStore.ts");
    const { useGrowthStore } = await import("/src/stores/useGrowthStore.ts");
    const decor = useDecorStore.getState().data;
    useDecorStore.setState({ data: { ...decor, owned: ["frame", "books", "vine", "tea", "rug"] } });
    const puppy = useGrowthStore.getState().puppy;
    useGrowthStore.setState({ puppy: { ...puppy, data: { ...puppy.data, points: 300 } } });
  });
  await filters.getByRole("tab", { name: "进行中 (0)" }).click();
  await strip.getByText("全部 5 枚陪伴里程碑都已达成，真棒！").waitFor();
});

test("family passport shares shop totals, switches the live pet and celebrates once across reloads", async (t) => {
  const { p } = await studio(t);
  const today = new Date();
  await seedFamilyPassport(p);
  await p.getByRole("button", { name: "布置小屋", exact: true }).click();
  await p.getByTitle("五宠共享的暖星").filter({ hasText: "201 暖星" }).waitFor();
  await p.getByRole("link", { name: /个人资料/ }).click();
  const wall = p.getByRole("region", { name: "五宠陪伴总览" });
  await wall.waitFor();
  assert.deepEqual(await wall.locator("dd").allTextContents(), ["51", "100 分钟", "8 / 15", "201"]);
  const cards = wall.getByRole("article");
  assert.equal(await cards.count(), 5);
  for (const [i, pet] of pets.entries()) assert.equal(await cards.nth(i).getAttribute("aria-label"), species[pet]);
  assert.match(await cards.first().innerText(), /默契.*相伴 18 天.*暖红小围巾/s);
  assert.equal(await wall.getByRole("button", { pressed: true }).count(), 1);

  const main = await p.context().newPage();
  await main.setViewportSize({ width: 260, height: 280 });
  await main.goto(origin + "/?window=main");
  await main.locator("canvas[data-pet=puppy]").waitFor();
  const cat = wall.getByRole("article", { name: "橘子猫" });
  await cat.getByRole("button", { name: "换它陪伴" }).click();
  await cat.getByRole("button", { name: "当前陪伴中", pressed: true }).waitFor();
  await main.locator("canvas[data-pet=cat]").waitFor();
  const greeting = p.getByText("生日快乐！", { exact: true });
  assert.equal(await greeting.count(), 0);
  await p.getByLabel("生日月份").selectOption(String(today.getMonth() + 1));
  assert.equal(await greeting.count(), 0);
  assert.equal(await p.getByLabel("生日日期").inputValue(), "");
  await p.getByLabel("生日日期").selectOption(String(today.getDate()));
  await greeting.waitFor();
  const note = main.locator('[data-signal="birthday"]');
  await note.waitFor();
  await main.locator("canvas[data-pet=cat][data-action=happy]").waitFor();
  assert.match(await note.innerText(), /主人，生日快乐！.*窗台/);
  const box = await note.boundingBox();
  assert.ok(box.y >= 0 && box.x >= 0 && box.width <= 212 && box.x + box.width <= 260);
  const marker = () => main.evaluate(() => localStorage.getItem("aeri_birthday_year_v1"));
  assert.equal(await marker(), String(today.getFullYear()));
  await main.reload();
  await main.locator("canvas[data-pet=cat]").waitFor();
  await main.waitForTimeout(350);
  assert.equal(await note.count(), 0);
  assert.equal(await marker(), String(today.getFullYear()));

  for (const width of [950, 390]) {
    if (width === 390) {
      await p.goto(origin + "/#gear");
      await p.getByRole("switch", { name: "深色模式" }).click();
      await p.goto(origin + "/#user");
      await p.locator('html[data-night="true"]').waitFor();
    }
    await p.setViewportSize({ width, height: 844 });
    await greeting.waitFor();
    await wall.waitFor();
    await wall.locator("img").evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())));
    const panel = p.locator("main");
    assert.deepEqual(await panel.evaluate((el) => [el, ...el.querySelectorAll("*")]
      .filter((node) => node.clientWidth && node.scrollWidth > node.clientWidth)
      .map((node) => node.className)), []);
    if (process.env.AERI_P9C_SHOTS) {
      await p.setViewportSize({ width, height: 2000 });
      await p.setViewportSize({ width, height: await panel.evaluate((el) => Math.ceil(
        el.lastElementChild.getBoundingClientRect().bottom + parseFloat(getComputedStyle(el).paddingBottom))) });
      await p.screenshot({ animations: "disabled",
        path: width === 390 ? "tmp/p9c-profile-night-390.png" : "tmp/p9c-profile-day.png" });
    }
  }
  await p.getByRole("button", { name: "清除生日" }).click();
  await greeting.waitFor({ state: "detached" });
  await p.reload();
  assert.equal(await p.getByLabel("生日月份").inputValue(), "");
  assert.equal(await marker(), String(today.getFullYear()));
});

test("birthday countdown clears and rolls into the birthday greeting at local midnight", async (t) => {
  const { p } = await studio(t);
  await p.clock.install({ time: new Date(2026, 11, 31, 23, 59) });
  await p.goto(origin + "/#user");
  const hint = p.getByText("生日当天五只伙伴会为你送上祝福", { exact: true });
  await hint.waitFor();
  await p.getByLabel("生日月份").selectOption("1");
  await p.getByLabel("生日日期").selectOption("12");
  await p.getByText("生日当天五只伙伴会为你送上祝福 · 还有 12 天", { exact: true }).waitFor();
  await p.getByRole("button", { name: "清除生日" }).click();
  await hint.waitFor();
  await p.getByLabel("生日月份").selectOption("1");
  await p.getByLabel("生日日期").selectOption("1");
  await p.getByText("生日当天五只伙伴会为你送上祝福 · 还有 1 天", { exact: true }).waitFor();
  await p.clock.fastForward(61000);
  await p.getByText("今天就是你的生日，五只伙伴正在为你庆祝！", { exact: true }).waitFor();
  await p.getByText("生日快乐！", { exact: true }).waitFor();
  await p.clock.fastForward(86400000);
  await p.getByText("生日当天五只伙伴会为你送上祝福 · 还有 364 天", { exact: true }).waitFor();
  assert.equal(await p.getByText("生日快乐！", { exact: true }).count(), 0);
});

test("birthday picker clamps leap day, clears across windows and waits for focus to end", async (t) => {
  const { p } = await studio(t);
  const { main, at } = await desktopPet(p);
  await p.clock.setFixedTime(new Date(at));
  await p.goto(origin + "/#paw");
  await p.getByRole("button", { name: "开始陪伴" }).click();
  await main.getByRole("timer").waitFor();
  await p.goto(origin + "/#user");
  const month = p.getByLabel("生日月份"), day = p.getByLabel("生日日期");
  await month.selectOption("1");
  await day.selectOption("31");
  await month.selectOption("2");
  assert.equal(await day.inputValue(), "29");
  assert.equal(await day.locator("option").count(), 30);
  await month.selectOption("");
  assert.equal(await day.inputValue(), "");
  await month.selectOption("12");
  await day.selectOption("30");
  await p.getByText("生日快乐！", { exact: true }).waitFor();
  await main.clock.fastForward(1000);
  assert.equal(await main.evaluate(() => localStorage.getItem("aeri_birthday_year_v1")), null);
  await main.getByRole("button", { name: "结束专注" }).click();
  await main.getByText(/生日快乐！.*尾巴/).waitFor();
  const other = await p.context().newPage();
  await other.goto(origin + "/#user");
  assert.equal(await other.getByLabel("生日日期").inputValue(), "30");
  await p.getByRole("button", { name: "恢复默认资料" }).click();
  await p.getByRole("button", { name: "恢复", exact: true }).click();
  await other.waitForFunction(() => document.querySelector('[aria-label="生日月份"]')?.value === "");
  assert.equal(await day.isDisabled(), true);
});

test("birthday rolls over at midnight and waits through sleep and chat before spending the new year", async (t) => {
  const { p } = await studio(t);
  const time = new Date(2026, 11, 31, 23, 59);
  await p.clock.install({ time });
  await p.goto(origin + "/#user");
  await p.getByLabel("生日月份").selectOption("1");
  await p.getByLabel("生日日期").selectOption("1");
  await p.evaluate(() => localStorage.setItem("aeri_birthday_year_v1", "2026"));
  const main = await p.context().newPage();
  await main.clock.install({ time });
  await main.goto(origin + "/?window=main");
  await main.locator("canvas[data-pet=puppy]").waitFor();
  await p.goto(origin + "/#paw");
  await p.getByRole("button", { name: "哄睡", exact: true }).click();
  await main.locator("canvas[data-action=sleep]").waitFor();
  await main.clock.fastForward(61000);
  const year = () => main.evaluate(() => localStorage.getItem("aeri_birthday_year_v1"));
  assert.equal(await year(), "2026");
  await p.evaluate(() => {
    window.motion = new BroadcastChannel("aeri-pet-motion");
    window.motion.postMessage("input-focus");
  });
  await p.getByRole("button", { name: "切换到橘子猫" }).click();
  await main.locator("canvas[data-pet=cat]").waitFor();
  await main.clock.fastForward(500);
  assert.equal(await year(), "2026");
  await p.evaluate(() => window.motion.postMessage("input-blur"));
  await main.locator('[data-signal="birthday"]').waitFor();
  assert.equal(await year(), "2027");
});

async function chatWindow(t, extra = {}) {
  const growth = newGrowth("puppy");
  growth.wish = { ...dailyWish("puppy", growth, localDay()), activity: "chat" };
  const defaults = {
    aeri_growth_v1_puppy: JSON.stringify(growth),
    aeri_chat_store: JSON.stringify({ version: 0, state: { messages: [
      { id: "cat_1", avatar: "cat", role: "assistant", content: "橘猫的秘密", timestamp: Date.now() },
    ] } }),
  };
  const localStorage = Object.entries({ ...defaults, ...extra }).map(([name, value]) => ({ name, value }));
  const context = await browser.newContext({
    viewport: { width: 390, height: 520 },
    serviceWorkers: "block",
    storageState: {
      cookies: [],
      origins: [{ origin, localStorage }],
    },
  });
  const errors = [], external = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
  });
  context.setDefaultTimeout(5000);
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  const p = await context.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  // #chat alone is the Studio settings tab. Window role selects the standalone UI.
  await p.goto(origin + "/?window=chat#chat");
  await p.getByRole("log").waitFor();
  return p;
}

async function chatWidths(p) {
  for (const width of [760, 360, 390]) {
    await p.setViewportSize({ width, height: 520 });
    const overflow = await p.evaluate(() => [...document.querySelectorAll(
      'header, header small, header + div, [role=log], [role=group], form, button, [role=log] p',
    )].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.outerHTML.slice(0, 100)));
    assert.deepEqual(overflow, [], "chat overflow at " + width);
  }
}

test("standalone offline starters send once, animate, earn a wish and export only this pet", async (t) => {
  const p = await chatWindow(t);
  const group = p.getByRole("group", { name: "快捷话题" });
  const download = p.getByTitle("导出聊天记录 (Markdown)");
  await p.getByText("离线", { exact: true }).waitFor();
  assert.equal(await download.isDisabled(), true);
  const starters = group.getByRole("button");
  assert.equal(await starters.count(), 3);
  await chatWidths(p);
  if (process.env.AERI_P11A_SHOTS) await p.screenshot({ path: "tmp/p11a-chat-empty-day.png" });
  await p.evaluate(() => {
    window.motions = [];
    window.receiver = new BroadcastChannel("aeri-pet-motion");
    window.receiver.onmessage = (event) => window.motions.push(event.data);
  });
  const first = await starters.first().innerText();
  await starters.first().click();
  assert.equal(await group.count(), 0);
  await p.waitForFunction(() => window.motions.includes("excited") &&
    JSON.parse(localStorage.aeri_growth_v1_puppy).wish.completedAt);
  const { growth, messages } = await p.evaluate(() => ({
    growth: JSON.parse(localStorage.aeri_growth_v1_puppy),
    messages: JSON.parse(localStorage.aeri_chat_store).state.messages,
  }));
  assert.equal(growth.counts.chat, 1);
  assert.equal(growth.recent[0].kind, "chat");
  assert.equal(growth.wish.counts[0], 1);
  assert.deepEqual(messages.map((m) => [m.avatar, m.role]), [
    ["cat", "assistant"], ["puppy", "user"], ["puppy", "assistant"],
  ]);
  assert.equal(messages[1].content, first);
  assert.match(messages[2].content, /专注 25 分钟/);
  assert.deepEqual(await p.getByRole("log").locator("p").allInnerTexts(), [first, messages[2].content]);
  await p.evaluate(() => localStorage.setItem("aeri_preferences", JSON.stringify({ state: { night: true }, version: 0 })));
  await p.reload();
  await p.locator('html[data-night=true]').waitFor();
  await p.getByText(messages[2].content).waitFor();
  assert.equal(await group.count(), 0);
  await chatWidths(p);
  if (process.env.AERI_P11A_SHOTS) await p.screenshot({ path: "tmp/p11a-chat-reply-night.png" });
  const waiting = p.waitForEvent("download");
  await download.click();
  const file = await waiting;
  assert.match(file.suggestedFilename(), /^aeri-chat-puppy-\d{8}\.md$/);
  const content = readFileSync(await file.path(), "utf8");
  assert.ok(content.includes(first) && content.includes(messages[2].content));
  assert.doesNotMatch(content, /橘猫的秘密|apiKey|https?:|deepseek/);
});

test("standalone chat never treats pending or failed Keychain hydration as an empty key", async (t) => {
  const p = await chatWindow(t);
  for (const status of ["loading", "failed"]) {
    await p.evaluate(async (status) => {
      const { useKeyStatus } = await import("/src/stores/useSettingsStore.ts");
      useKeyStatus.setState({ status });
      const { useChatStore } = await import("/src/stores/useChatStore.ts");
      await useChatStore.getState().sendMessage("你好");
    }, status);
    assert.equal(await p.getByText("离线", { exact: true }).count(), 0);
    assert.equal(await p.getByRole("group", { name: "快捷话题" }).getByRole("button").first().isDisabled(), true);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.aeri_chat_store).state.messages.length), 1);
  }
  await p.getByText(/无法读取密钥/).waitFor();
  await p.evaluate(async () => {
    const { useKeyStatus } = await import("/src/stores/useSettingsStore.ts");
    useKeyStatus.setState({ status: "secure" });
  });
  await p.getByText("离线", { exact: true }).waitFor();
});

for (const [provider, badge, baseUrl, code] of [
  ["cloud", "云端", "https://model.invalid/v1", 401],
  ["local", "本地", "http://127.0.0.1:11434/v1", 503],
]) {
  test("standalone " + provider + " streams to configured endpoint and surfaces HTTP " + code, async (t) => {
    const p = await chatWindow(t);
    const apiKey = "testOnlyCredential";
    await p.evaluate(async ({ provider, baseUrl, apiKey }) => {
      const { useConnectionStore } = await import("/src/stores/useSettingsStore.ts");
      await useConnectionStore.getState().save(provider === "cloud"
        ? { provider, config: { baseUrl, apiKey, model: "test-chat" } }
        : { provider, local: { baseUrl, preset: "custom", model: "test-chat" } });
    }, { provider, baseUrl, apiKey });
    await p.getByText(badge, { exact: true }).waitFor();
    const requests = [];
    const gate = Promise.withResolvers();
    await p.route(baseUrl + "/chat/completions", async (route) => {
      requests.push(route.request());
      await gate.promise;
      await route.fulfill({ status: code, body: "mock error" });
    });
    const download = p.getByTitle("导出聊天记录 (Markdown)");
    const input = p.getByLabel("输入消息");
    await input.fill("你好 " + apiKey);
    try {
      await input.press("Enter");
      await p.getByText("思考中…").waitFor();
      assert.equal(await download.isDisabled(), true);
    } finally {
      gate.resolve();
    }
    await p.getByText(new RegExp("模型服务返回 " + code)).waitFor();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].headers().authorization, provider === "cloud" ? "Bearer " + apiKey : undefined);
    assert.equal(requests[0].postDataJSON().stream, true);
    assert.equal(requests[0].postDataJSON().model, "test-chat");
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.aeri_growth_v1_puppy).counts.chat), 0);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.aeri_chat_store).state.messages.at(-1).id.endsWith("_err")), true);
    if (provider === "cloud") {
      const waiting = p.waitForEvent("download");
      await download.click();
      const content = readFileSync(await (await waiting).path(), "utf8");
      assert.match(content, /你好/);
      assert.doesNotMatch(content, /testOnlyCredential|401|model\.invalid|橘猫的秘密/);
    }
  });
}

test("standalone offline typing uses only local voices and stays silent if none are installed", async (t) => {
  const p = await chatWindow(t);
  await p.addInitScript(() => {
    const online = { name: "Xiaoyi", lang: "zh-CN", voiceURI: "online", localService: false };
    const local = { name: "本机", lang: "zh-CN", voiceURI: "local", localService: true };
    window.readings = [];
    window.voices = [online, local];
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {} });
    Object.defineProperty(window, "speechSynthesis", { value: {
      onvoiceschanged: null,
      getVoices: () => window.voices,
      cancel() {},
      speak(utterance) {
        window.readings.push(utterance.voice?.voiceURI);
        utterance.onend();
      },
    } });
    localStorage.setItem("aeri_audio_settings", JSON.stringify({
      version: 0, state: { ttsEnabled: true, outputChannel: "pc", voiceURI: "online" },
    }));
    localStorage.setItem("aeri_user_profile", JSON.stringify({
      version: 0, state: { userAvatar: "https://avatar.invalid/remote.png" },
    }));
  });
  await p.reload();
  const input = p.getByLabel("输入消息");
  await input.fill("你好");
  await input.press("Enter");
  await p.getByText(/尾巴已经摇起来/).waitFor();
  assert.deepEqual(await p.evaluate(() => window.readings), ["local"]);
  await p.evaluate(() => {
    window.voices = window.voices.slice(0, 1);
    window.speechSynthesis.onvoiceschanged();
  });
  await input.fill("晚安");
  await input.press("Enter");
  await p.getByText(/守着书桌/).waitFor();
  assert.deepEqual(await p.evaluate(() => window.readings), ["local"]);
});

async function checkMemoryLayout(p, night, shot) {
  const main = p.getByRole("main");
  await main.evaluate((el) => el.scrollTo(0, 0));
  assert.equal(await p.evaluate(() => document.documentElement.dataset.night === "true"), night);
  const overflow = await main.evaluate((el) => [document.documentElement, el, ...el.querySelectorAll("*")]
    .filter((node) => node.clientWidth && node.scrollWidth > node.clientWidth + 1)
    .map((node) => node.getAttribute("aria-label") || node.className || node.tagName));
  assert.deepEqual(overflow, []);
  if (shot && process.env.AERI_P19C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p19c-memory-" + shot + ".png" });
  }
}

const savedMemories = (p) => p.evaluate(() =>
  JSON.parse(localStorage.getItem("aeri_memory_palace"))?.state.memories ?? []);

async function deleteNote(p, index = 0) {
  await p.getByLabel("删除记忆", { exact: true }).nth(index).click();
  await p.getByRole("dialog").getByRole("button", { name: "删除" }).click();
  await p.getByRole("status").getByText("已删除 1 条记忆").waitFor();
}

test("memory templates fit 390px night and write only after an edited draft is saved", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.getByTitle("切换到夜晚").click();
  await p.locator("html[data-night=true]").waitFor();
  await p.goto(origin + "/#memory");
  const templates = p.getByRole("group", { name: "快捷记忆模板" });
  await templates.waitFor();
  assert.deepEqual(await templates.getByRole("button").allTextContents(),
    ["饮品与口味", "作息习惯", "工作与学习", "互动偏好"]);
  await checkMemoryLayout(p, true, "night-390");
  await templates.getByText("作息习惯").click();
  const content = p.getByLabel("记忆内容");
  assert.equal(await content.inputValue(), "工作日通常晚上十一点半前准备休息");
  assert.equal(await p.getByLabel("记忆分类").inputValue(), "habit");
  assert.equal(await p.getByLabel("重要度", { exact: true }).inputValue(), "4");
  assert.equal(await templates.count(), 0);
  await p.getByRole("button", { name: "取消", exact: true }).click();
  assert.deepEqual(await savedMemories(p), []);
  await templates.getByText("工作与学习").click();
  assert.equal(await content.inputValue(), "常用电脑写代码和阅读，专注时喜欢安静陪伴");
  const edited = "阅读时喜欢安静陪伴";
  await content.fill(edited);
  assert.deepEqual(await savedMemories(p), []);
  await p.getByRole("button", { name: "保存记忆" }).click();
  const saved = await savedMemories(p);
  assert.equal(saved.length, 1);
  assert.deepEqual([saved[0].content, saved[0].category, saved[0].importance, saved[0].source],
    [edited, "profile", 3, "manual"]);
  assert.equal(await templates.count(), 0);
  await p.getByLabel("排序方式").selectOption("importance");
  await p.getByLabel("搜索记忆").fill("阅读");
  await p.getByText("已筛选 1 / 1 条").waitFor();
  await checkMemoryLayout(p, true);
  await deleteNote(p);
  await templates.waitFor();
  await checkMemoryLayout(p, true);
  await templates.getByText("饮品与口味").click();
  await p.getByRole("button", { name: "保存记忆" }).click();
  assert.equal(await p.getByText("撤销删除").count(), 0);
  assert.equal((await savedMemories(p)).length, 1);
});

test("memory sorting drives export, combined filters reset and undo preserves the complete entry", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1240, height: 1080 });
  await p.goto(origin + "/#memory");
  const notes = [
    ["喜欢在窗边读书，手边放一杯热茶。", "cat", "preference", 5, 3, 6],
    ["散步时喜欢走河边的小路。", "puppy", "preference", 3, 1, 9],
    ["雨天喜欢听窗外的声音。", "cat", "preference", 2, 5, 7],
    ["工作日午休后，习惯走一小圈。", undefined, "habit", 4, 2, 8],
    ["写代码时喜欢安静陪伴。", "cat", "preference", 4, 4, 5],
    ["睡前喜欢读几页纸质书。", "cat", "habit", 1, 6, 10],
    ["把周末的早晨留给花草。", "cat", "preference", 2, 7, 11],
  ].map(([content, avatar, category, importance, createdAt, updatedAt], i) => ({
    id: "note-" + i, content, avatar, category, importance, createdAt, updatedAt,
    lastAccessedAt: 12, accessCount: i, source: i === 2 ? "auto" : "manual",
  }));
  await p.evaluate(async (memories) => {
    const { useMemoryStore } = await import("/src/stores/useMemoryStore.ts");
    useMemoryStore.setState({ memories });
  }, notes);
  const sort = p.getByLabel("排序方式");
  const search = p.getByLabel("搜索记忆");
  const category = p.getByLabel("筛选记忆");
  const scopes = p.getByRole("group", { name: "按归属筛选" });
  const clear = p.getByRole("button", { name: "清空筛选" });
  const order = async (...indices) => {
    const lines = (await p.getByRole("main").innerText()).split("\n");
    assert.deepEqual(lines.filter((line) => notes.some((n) => n.content === line)), indices.map((i) => notes[i].content));
  };
  assert.equal(await sort.inputValue(), "recent");
  await order(6, 5, 1, 3, 2, 0, 4);
  await sort.selectOption("oldest");
  await order(1, 3, 0, 4, 2, 5, 6);
  await sort.selectOption("importance");
  const ranked = [0, 3, 4, 1, 6, 2, 5];
  await order(...ranked);
  const downloading = p.waitForEvent("download");
  await p.getByLabel("导出记忆").click();
  const markdown = readFileSync(await (await downloading).path(), "utf8");
  assert.deepEqual(markdown.split("\n").filter((line) => line.startsWith("    ")).map((line) => line.trim()),
    ranked.map((i) => notes[i].content));
  await search.fill("   ");
  assert.equal(await clear.count(), 0);
  await scopes.getByRole("button", { name: "橘子猫 5" }).click();
  await p.getByText("已筛选 5 / 7 条").waitFor();
  await category.selectOption("preference");
  await p.getByText("已筛选 4 / 7 条").waitFor();
  await search.fill("没有这条");
  await p.getByText("已筛选 0 / 7 条").waitFor();
  assert.equal(await p.getByLabel("快捷记忆模板").count(), 0);
  await search.fill("喜欢");
  await p.getByText("已筛选 3 / 7 条").waitFor();
  await order(0, 4, 2);
  await deleteNote(p, 2);
  await p.getByText("已筛选 2 / 6 条").waitFor();
  assert.ok(!(await savedMemories(p)).some((m) => m.id === notes[2].id));
  await checkMemoryLayout(p, false, "day");
  await p.getByRole("button", { name: "撤销删除" }).click();
  await p.getByText("已恢复该条记忆").waitFor();
  assert.deepEqual((await savedMemories(p)).find((m) => m.id === notes[2].id), notes[2]);
  await order(0, 4, 2);
  await clear.click();
  assert.equal(await search.inputValue(), "");
  assert.equal(await category.inputValue(), "");
  assert.equal(await scopes.getByRole("button", { name: "全部 7" }).getAttribute("aria-pressed"), "true");
  assert.equal(await clear.count(), 0);
  assert.equal(await sort.inputValue(), "importance");
  await order(...ranked);
  await sort.selectOption("recent");
  await order(6, 5, 1, 3, 2, 0, 4);
});

test("memory undo expires at six seconds, protects conflicts and clears on navigation or bulk deletion", async (t) => {
  const { p } = await studio(t);
  const now = Date.now();
  await p.clock.install({ time: new Date(now) });
  await p.clock.pauseAt(new Date(now + 10000));
  await p.goto(origin + "/#memory");
  await p.evaluate(async () => {
    const { useMemoryStore } = await import("/src/stores/useMemoryStore.ts");
    for (const content of ["晨跑", "午睡", "看书", "散步", "喝茶"]) {
      useMemoryStore.getState().addMemory({ category: "habit", content });
    }
  });
  const undo = p.getByRole("button", { name: "撤销删除" });
  await deleteNote(p);
  await p.clock.fastForward(5999);
  assert.ok(await undo.isVisible());
  await p.clock.fastForward(1);
  await undo.waitFor({ state: "detached" });
  assert.equal((await savedMemories(p)).length, 4);
  await deleteNote(p);
  await undo.click();
  const restored = p.getByText("已恢复该条记忆");
  await restored.waitFor();
  await p.clock.fastForward(2500);
  await restored.waitFor({ state: "detached" });
  const [deleted] = await savedMemories(p);
  await deleteNote(p);
  await p.evaluate(async (item) => {
    const { useMemoryStore } = await import("/src/stores/useMemoryStore.ts");
    useMemoryStore.getState().updateMemory(useMemoryStore.getState().memories[0].id, { content: item.content });
  }, deleted);
  await undo.click();
  await p.getByText("无法恢复，可能已达容量上限或已存在重复记忆").waitFor();
  assert.equal((await savedMemories(p)).length, 3);
  await deleteNote(p);
  await p.goto(origin + "/#shirt");
  await p.getByRole("heading", { name: "外观装扮", exact: true }).waitFor();
  await p.goto(origin + "/#memory");
  await p.getByLabel("排序方式").waitFor();
  assert.equal(await undo.count(), 0);
  await deleteNote(p);
  await p.getByRole("button", { name: "清空全部记忆" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "清空" }).click();
  assert.equal(await undo.count(), 0);
  assert.deepEqual(await savedMemories(p), []);
});

test("memory library counts owners, fits night mode and exports only the filtered notes", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#memory");
  const download = p.getByRole("button", { name: "导出记忆" });
  const capacity = p.getByRole("progressbar", { name: "记忆库容量" });
  const scopes = p.getByRole("group", { name: "按归属筛选" });
  const search = p.getByLabel("搜索记忆");
  const filter = p.getByLabel("筛选记忆");
  assert.equal(await download.isDisabled(), true);
  assert.equal(await capacity.count(), 0);

  async function add(avatar, category, text) {
    await p.getByRole("button", { name: "添加记忆" }).click();
    await p.getByLabel("归属范围").selectOption(avatar);
    await p.getByLabel("记忆分类").selectOption(category);
    await p.getByLabel("记忆内容").fill(text);
    await p.getByRole("button", { name: "保存记忆" }).click();
    await p.getByLabel("记忆内容").waitFor({ state: "hidden" });
  }
  await add("", "habit", "工作日午饭后，习惯去楼下走一圈。");
  assert.equal(await capacity.getAttribute("aria-valuenow"), "1");
  await add("puppy", "interaction", "周六早上一起去公园玩飞盘。");
  await add("cat", "preference", "喜欢靠窗读书，手边放一杯热茶。");
  await p.getByRole("heading", { name: "记忆库 · 3 / 500" }).waitFor();
  assert.equal(await capacity.getAttribute("aria-valuenow"), "3");
  assert.equal(await capacity.getAttribute("aria-valuemax"), "500");
  assert.equal(await capacity.evaluate((el) => el.firstElementChild.style.width), "0.6%");
  assert.deepEqual(await scopes.getByRole("button").allTextContents(), [
    "全部 3", "全员共享 1", "小边牧 1", "橘子猫 1", "雪团兔", "小熊猫", "小黄鸡",
  ]);

  async function layout(night) {
    await p.setViewportSize(night ? { width: 390, height: 844 } : { width: 1080, height: 960 });
    await p.getByRole("main").evaluate((el) => el.scrollTo(0, 0));
    assert.equal(await p.evaluate(() => document.documentElement.dataset.night === "true"), night);
    assert.ok(await p.getByRole("main").evaluate((main) =>
      [main, ...main.querySelectorAll("*")].every((el) => !el.clientWidth || el.scrollWidth <= el.clientWidth + 1)));
    assert.ok(await scopes.locator("button span").evaluateAll((labels) =>
      labels.every((el) => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) + 1)));
    if (process.env.AERI_P11C_SHOTS) await p.screenshot({
      animations: "disabled", path: night ? "tmp/p11c-memory-night-390.png" : "tmp/p11c-memory-day.png",
    });
  }
  await layout(false);
  await p.goto(origin + "/#shirt");
  await p.getByTitle("切换到夜晚").click();
  await p.locator("html[data-night=true]").waitFor();
  await p.goto(origin + "/#memory");
  await scopes.waitFor();
  await layout(true);

  await p.evaluate(async () => {
    const { useConnectionStore } = await import("/src/stores/useSettingsStore.ts");
    useConnectionStore.setState(({ config }) => ({ config: { ...config, apiKey: "testOnlyCredential" } }));
  });
  await add("puppy", "fact", "周五要去公园 testOnlyCredential sk-demo https://local.invalid/v1\n# 标题");
  await add("puppy", "fact", "周三带上小水壶。");
  await scopes.getByRole("button", { name: "小边牧 3" }).click();
  assert.equal(await p.getByLabel("编辑记忆").count(), 3);
  async function exportPuppy() {
    const waiting = p.waitForEvent("download");
    await download.click();
    const file = await waiting;
    assert.match(file.suggestedFilename(), /^aeri-memories-puppy-\d{8}\.md$/);
    const content = readFileSync(await file.path(), "utf8");
    assert.match(content, /## 小边牧.*重要事实.*周五要去公园 【已隐藏】.*\n    # 标题/s);
    assert.doesNotMatch(content, /全员共享|橘子猫|热茶|午饭|testOnlyCredential|sk-demo|https|local\.invalid/);
    return content;
  }
  assert.match(await exportPuppy(), /水壶.*飞盘/s);
  await search.fill("公园");
  await filter.selectOption("habit");
  assert.equal(await download.isDisabled(), true);
  await filter.selectOption("fact");
  assert.equal(await p.getByLabel("编辑记忆").count(), 1);
  assert.equal(await capacity.getAttribute("aria-valuenow"), "5");
  assert.doesNotMatch(await exportPuppy(), /飞盘|水壶/);
  await p.getByRole("button", { name: "清空全部记忆" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "清空" }).click();
  assert.equal(await download.isDisabled(), true);
  assert.equal(await capacity.count(), 0);
});

test("memory library warns at 85%, guards Keychain access and releases failed downloads", async (t) => {
  const { p } = await studio(t);
  await p.goto(origin + "/#memory");
  await p.getByRole("heading", { name: "记忆管理" }).waitFor();
  const download = p.getByRole("button", { name: "导出记忆" });
  const bar = p.getByRole("progressbar", { name: "记忆库容量" });
  await p.evaluate(async () => {
    const { useMemoryStore } = await import("/src/stores/useMemoryStore.ts");
    const { useKeyStatus } = await import("/src/stores/useSettingsStore.ts");
    useKeyStatus.setState({ status: "loading" });
    useMemoryStore.setState({ memories: Array.from({ length: 424 }, (_, i) => ({
      id: String(i), content: "散步 " + i, category: "habit", importance: 3, source: "auto",
    })) });
  });
  await bar.waitFor();
  assert.equal(await download.isDisabled(), true);
  const color = () => bar.evaluate((el) => getComputedStyle(el.firstElementChild).backgroundColor);
  const normal = await color();
  await p.evaluate(async () => {
    const { useMemoryStore } = await import("/src/stores/useMemoryStore.ts");
    const { useKeyStatus } = await import("/src/stores/useSettingsStore.ts");
    useMemoryStore.getState().addMemory({ avatar: "cat", content: "早上好", category: "fact" });
    useKeyStatus.setState({ status: "failed" });
  });
  await p.getByRole("alert").filter({ hasText: "钥匙串" }).waitFor();
  assert.equal(await download.isDisabled(), true);
  assert.equal(await bar.getAttribute("aria-valuenow"), "425");
  assert.notEqual(await color(), normal);
  await p.evaluate(async () => {
    const { useKeyStatus } = await import("/src/stores/useSettingsStore.ts");
    useKeyStatus.setState({ status: "secure" });
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (url) => {
      if (url === window.failedUrl) window.released = true;
      revoke(url);
    };
    HTMLAnchorElement.prototype.click = function () {
      window.failedUrl = this.href;
      throw Error("download blocked");
    };
  });
  await download.click();
  await p.getByRole("alert").filter({ hasText: "没能导出记忆" }).waitFor();
  await p.waitForFunction(() => window.released);
});

const pixel = (image, x, y) => image.data.readUInt32BE(4 * (y * image.width + x));
const asset = (name) => PNG.sync.read(readFileSync("src/assets/" + name + ".png"));

async function downloadRoom(p, name) {
  const waiting = p.waitForEvent("download");
  await p.getByRole("button", { name: "保存小屋合影" }).click();
  const file = await waiting;
  assert.equal(file.suggestedFilename(), name);
  const png = PNG.sync.read(readFileSync(await file.path()));
  assert.deepEqual([png.width, png.height], [960, 396]);
  return { file, png };
}

test("room snapshot captures the lit, furnished home, keepsakes and scarf offline", async (t) => {
  const { p, room } = await studio(t);
  await p.clock.setFixedTime(new Date(2026, 11, 31, 12));
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.setViewportSize({ width: 1280, height: 960 });
  await p.evaluate(() => {
    const layout = {
      vine: { x: 296, y: 44 }, books: { x: 48, y: 116 }, puppy: { x: 232, y: 116 },
      music: { x: 276, y: 108 }, rug: { x: 164, y: 128 },
    };
    localStorage.setItem("aeri_decor_v1", JSON.stringify({
      owned: Object.keys(layout), layouts: { puppy: layout }, season: "auto", festive: true,
    }));
  });
  await p.reload();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const camera = p.getByRole("button", { name: "保存小屋合影" });
  await click("樱花草地");
  assert.equal(await camera.count(), 0);
  await click("宠物的家");
  assert.equal(await camera.getAttribute("title"), "保存小屋合影 (PNG)");
  await click("布置小屋");
  assert.equal(await camera.count(), 0);
  await click("配饰");
  await click(/兑换暖红小围巾/);
  await click("完成布置");
  await room.getByRole("switch", { name: "小屋台灯" }).click();
  await room.locator("[data-piece=puppy]").waitFor();
  await p.mouse.move(0, 0);
  if (process.env.AERI_P13A_SHOTS) {
    await p.screenshot({ animations: "disabled", path: "tmp/p13a-room-ui-day.png" });
  }
  const { png, file } = await downloadRoom(p, "aeri-room-puppy-winter-20261231.png");
  if (process.env.AERI_P13A_SHOTS) await file.saveAs("tmp/p13a-room-snapshot-export.png");

  // Verify every pixel in the lamp, ceiling lights and dog bed, including 3× block edges.
  function checkTile(source, left, top, width = source.width, height = source.height, sx = 0, sy = 0) {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const color = pixel(source, sx + x, sy + y);
      if ((color & 255) !== 255) continue;
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++)
        assert.equal(pixel(png, (left + x) * 3 + dx, (top + y) * 3 + dy), color);
    }
  }
  checkTile(asset("studio/room-winter-day-on"), 256, 42, 26, 26, 256, 42);
  checkTile(asset("studio/decor-lights"), 166, 0);
  checkTile(asset("studio/decor-puppy"), 215, 93);
  checkTile(asset("studio/decor-wreath"), 41, 30);
  for (const [x, y] of [[198, 42], [83, 110], [237, 69]]) {
    assert.ok(Array.from({ length: 16 }, (_, row) => pixel(png, x * 3, (y - 16 + row) * 3)).includes(0x50344aff));
  }
  assert.equal(pixel(png, 480, 257), pixel(asset("images/puppy"), 247, 253));
  assert.equal(pixel(png, 480, 277), 0xe54d45ff);
  await p.getByLabel("上传形象文件").setInputFiles("src/assets/studio/chick.png");
  await p.getByTitle("点击跳跃").locator("img").waitFor();
  assert.equal(await camera.count(), 0);
});

test("room snapshot keeps narrow night controls clear and uses each original idle atlas", async (t) => {
  const { p, room } = await studio(t);
  await p.clock.setFixedTime(new Date(2027, 3, 2, 12));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.getByTitle("切换到夜晚").click();
  await room.getByRole("switch", { name: "小屋台灯" }).click();
  const camera = p.getByRole("button", { name: "保存小屋合影" });
  const a = await camera.boundingBox();
  for (const control of [p.getByTitle("切换到白天"), p.getByTitle("切换到樱花草地"),
    p.getByLabel("预览动作"), p.getByTitle("点击跳跃")]) {
    const b = await control.boundingBox();
    assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
  }
  const night = asset("studio/room-night-off");
  for (const pet of pets.slice(1)) {
    await p.getByRole("button", { name: species[pet], exact: true }).click();
    const { png } = await downloadRoom(p, `aeri-room-${pet}-spring-20270402.png`);
    assert.equal(pixel(png, 268 * 3, 55 * 3), pixel(night, 268, 55));
    const atlas = asset("motion/" + pet);
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      const color = pixel(atlas, x, y);
      if ((color & 255) === 255) assert.equal(pixel(png, 336 + x * 6, 69 + y * 6), color);
    }
  }
});

test("room snapshot disables repeat clicks, reports encoding failure and releases the overlay", async (t) => {
  const { p } = await studio(t);
  const camera = p.getByRole("button", { name: "保存小屋合影" });
  await p.getByRole("button", { name: "布置小屋" }).click();
  await p.getByRole("button", { name: "配饰", exact: true }).click();
  await p.getByRole("button", { name: /兑换暖红小围巾/ }).click();
  await p.getByRole("button", { name: "完成布置" }).click();
  await p.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = (callback) => { window.failSnapshot = () => callback(null); };
  });
  await camera.click();
  await p.waitForFunction(() => !!window.failSnapshot);
  assert.equal(await camera.isDisabled(), true);
  await p.evaluate(() => window.failSnapshot());
  await p.getByRole("alert").filter({ hasText: "合影暂时没能保存" }).waitFor();
  assert.equal(await camera.isEnabled(), true);
  assert.equal(await p.locator("canvas[data-accessory]").count(), 1);
});

async function connectionPage(t) {
  const { p } = await studio(t);
  await p.getByRole("link", { name: "对话与 AI" }).click();
  await p.getByRole("heading", { name: "对话与 AI" }).waitFor();
  await p.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.copiedReport = text; } },
    });
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const summary = p.getByRole("group", { name: "当前生效的连接" });
  const check = button("测试连接");
  const connected = p.getByText(/^已连接 · \d+ms$/);
  const copy = async () => {
    await button("复制诊断").click();
    await button("已复制诊断").waitFor();
    return p.evaluate(() => window.copiedReport);
  };
  return { p, button, summary, check, connected, copy };
}

async function connectionShot(p, name) {
  await p.locator("main").evaluate(el => el.scrollTo(0, 0));
  for (const el of [p.locator("main"), p.locator("form"), p.getByRole("group", { name: "当前生效的连接" })]) {
    assert.ok(await el.evaluate(node => node.scrollWidth <= node.clientWidth));
  }
  if (process.env.AERI_P13C_SHOTS) {
    await p.screenshot({ animations: "disabled", path: "tmp/p13c-connection-" + name + ".png" });
  }
}

test("AI connection blocks missing credentials and changed origins, checks and copies saved cloud settings", async (t) => {
  const { p, button, summary, check, connected, copy } = await connectionPage(t);
  await p.setViewportSize({ width: 960, height: 900 });
  const offline = summary.getByText("离线陪伴模式 · 无需密钥即可对话");
  await offline.waitFor();
  const requests = [];
  await p.route(/^https:/, async (route) => {
    requests.push(route.request());
    await route.fulfill({ json: { choices: [{ message: { content: "OK" } }] } });
  });
  await check.click();
  await p.getByText("未填写 API 密钥，当前可直接用离线陪伴模式聊天，无需测试云端连接。").waitFor();
  assert.equal(requests.length, 0);
  const apiKey = "testOnlyCredential13C";
  const model = p.getByLabel("模型名称");
  const baseUrl = p.getByLabel("接口地址");
  await p.getByPlaceholder("输入密钥，留空可清除").fill(" " + apiKey + " ");
  await model.fill("  ");
  await check.click();
  await p.getByText("请先填写模型名称").waitFor();
  assert.equal(requests.length, 0);
  await model.fill(" deepseek-chat ");
  await offline.waitFor();
  await button("保存配置").click();
  await summary.getByText("云端模型已就绪 · deepseek-chat").waitFor();
  await baseUrl.fill("https://other.invalid");
  await check.click();
  await p.getByText(/接口域名已改变/).waitFor();
  assert.equal(requests.length, 0);
  assert.match(await summary.innerText(), /接口主机 api\.deepseek\.com/);
  await baseUrl.fill(" https://api.deepseek.com/// ");
  await check.click();
  await connected.waitFor();
  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.url(), "https://api.deepseek.com/chat/completions");
  assert.equal(request.method(), "POST");
  assert.equal(request.headers().authorization, "Bearer " + apiKey);
  assert.deepEqual(request.postDataJSON(), {
    model: "deepseek-chat", messages: [{ role: "user", content: "只回复 OK" }], temperature: 0, stream: false,
  });
  await button("保存配置").click();
  await p.getByText("配置已保存").waitFor();
  const report = await copy();
  assert.ok(!report.includes(apiKey));
  assert.match(report, /接口主机：api\.deepseek\.com\n/);
  assert.match(report, /已配置（仅本窗口有效）/);
  assert.match(report, /已通过 · \d+ms$/);
  await connectionShot(p, "day");
  await button("复制诊断").waitFor();
  await model.fill("new-model");
  await connected.waitFor({ state: "hidden" });
  assert.match(await copy(), /模型名称：deepseek-chat\n.*\n最近连接测试：未测试$/);
});

test("AI connection ignores late cloud replies and checks local models in narrow night mode", async (t) => {
  const { p, button, summary, check, connected, copy } = await connectionPage(t);
  await p.goto(origin + "/#gear");
  await p.getByRole("switch", { name: "深色模式" }).click();
  await p.locator('html[data-night="true"]').waitFor();
  await p.goto(origin + "/#chat");
  await p.setViewportSize({ width: 390, height: 900 });
  const gate = Promise.withResolvers();
  const url = "https://api.deepseek.com/chat/completions";
  await p.route(url, async (route) => {
    await gate.promise;
    await route.fulfill({ status: 401 });
  });
  const done = p.waitForResponse(url);
  try {
    await p.getByPlaceholder("输入密钥，留空可清除").fill("draftOnly");
    await check.click();
    assert.ok(await button("连接中…").isDisabled());
    await button("本地模型（隐私离线）").click();
  } finally {
    gate.resolve();
  }
  await done;
  await summary.getByText("离线陪伴", { exact: true }).waitFor();
  await p.getByLabel("模型名称").fill("qwen2.5:7b");
  await button("保存并切换").click();
  await summary.getByText("本地模型已就绪 · qwen2.5:7b").waitFor();
  assert.equal(await p.getByRole("alert").count(), 0);
  assert.match(await copy(), /最近连接测试：未测试/);
  let fail = true;
  await p.route("http://127.0.0.1:11434/v1/chat/completions", async (route) => {
    assert.equal(route.request().headers().authorization, undefined);
    await route.fulfill(fail ? { status: 503 } : { json: { choices: [{ message: { content: "OK" } }] } });
  });
  await check.click();
  await p.getByText(/模型服务返回 503/).waitFor();
  assert.match(await copy(), /失败（模型服务返回 503/);
  fail = false;
  await check.click();
  await connected.waitFor();
  await connectionShot(p, "night-390");
  const report = await copy();
  assert.match(report, /接口主机：127\.0\.0\.1:11434\n/);
  assert.match(report, /本地模式无需密钥\n最近连接测试：已通过/);
  assert.doesNotMatch(report, /draftOnly/);
  await button("云端 API").click();
  await p.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error("permission denied"); };
  });
  await button("复制诊断").click();
  await p.getByText(/无法复制诊断/).waitFor();
  await p.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await button("本地模型（隐私离线）").click();
  await button("复制诊断").click();
  await p.getByText(/无法复制诊断/).waitFor();
});

test("AI connection discards unsaved drafts cleanly and previews reply style samples", async (t) => {
  const { p, button } = await connectionPage(t);
  const model = p.getByLabel("模型名称");
  const originalModel = await model.inputValue();
  assert.equal(await button("放弃修改").count(), 0);
  await model.fill("custom-draft-model");
  await p.getByText("修改尚未保存").waitFor();
  await button("放弃修改").waitFor();

  const styleSelect = p.getByLabel("回复风格");
  await p.getByText("示例：“我陪你！先列第一步，咱们一起推进！”").waitFor();
  await styleSelect.selectOption("calm");
  await p.getByText("示例：“别急，我就在旁边，我们一步步来。”").waitFor();

  if (process.env.AERI_P29A_SHOTS === "1") {
    await p.setViewportSize({ width: 1080, height: 860 });
    await button("放弃修改").scrollIntoViewIfNeeded();
    await p.screenshot({ animations: "disabled", path: "tmp/p29a-connection-day.png" });
  }

  await button("放弃修改").click();
  assert.equal(await model.inputValue(), originalModel);
  assert.equal(await button("放弃修改").count(), 0);

  await button("本地模型（隐私离线）").click();
  await button("放弃修改").waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await button("放弃修改").scrollIntoViewIfNeeded();
  assert.ok(await p.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth));
  if (process.env.AERI_P29A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p29a-connection-night-390.png" });
  }
  await button("放弃修改").click();
  assert.equal(await button("放弃修改").count(), 0);
});

test("AI connection shows live chat preferences summary and copies offline profile", async (t) => {
  const { p } = await connectionPage(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.evaluate(() => {
    window.__copiedChatPrefs = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedChatPrefs.push(text); } },
    });
  });

  const copyBtn = p.getByRole("button", { name: "复制当前聊天偏好" });
  await copyBtn.waitFor();
  await p.getByText(/当前：活泼可爱 · 关联最近 10 条对话 · 长期记忆/).waitFor();

  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制当前聊天偏好"]')?.getAttribute("data-copied") === "true");
  assert.match(await copyBtn.textContent(), /已复制/);
  assert.match(
    await p.evaluate(() => window.__copiedChatPrefs.at(-1)),
    /^Aeri 聊天偏好（活泼可爱）\n关联最近对话：开启（最近 10 条） · 长期记忆：/,
  );
  await copyBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  if (process.env.AERI_P51B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p51b-chat-prefs-day.png" });
  }

  // Changing reply style updates summary and immediately resets copied feedback.
  await p.getByLabel("回复风格").selectOption("calm");
  await p.getByText(/当前：温柔平和 · 关联最近 10 条对话/).waitFor();
  assert.equal(await copyBtn.getAttribute("data-copied"), "false");

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制当前聊天偏好"]')?.getAttribute("data-copied") === "true");
  await copyBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  const ratio = await copyBtn.evaluate((el) => {
    const parse = (color) => (color.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const style = getComputedStyle(el);
    const l1 = lum(parse(style.color));
    const l2 = lum(parse(style.backgroundColor));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  assert.ok(ratio >= 4.5, `expected >= 4.5 contrast, got ${ratio.toFixed(2)}`);
  if (process.env.AERI_P51B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p51b-chat-prefs-night-390.png" });
  }
});

test("standalone chat supports history search, highlight, Escape-first close and message copy", async (t) => {
  const now = Date.now();
  const p = await chatWindow(t, {
    aeri_chat_store: JSON.stringify({
      state: {
        messages: [
          { id: "m1", avatar: "puppy", role: "user", content: "陪我专注 25 分钟", timestamp: now - 300000 },
          { id: "m2", avatar: "puppy", role: "assistant", content: "冲呀！先专注 25 分钟，我来站岗。", timestamp: now - 299000 },
          { id: "m3", avatar: "puppy", role: "user", content: "碰杯喝水吧", timestamp: now - 60000 },
          { id: "m4", avatar: "puppy", role: "assistant", content: "水杯拿稳，碰个杯！咕嘟一口再出发。", timestamp: now - 59000 },
          { id: "m5", avatar: "cat", role: "assistant", content: "橘猫专属喝水记录", timestamp: now - 50000 },
        ],
      },
      version: 0,
    }),
  });
  await p.setViewportSize({ width: 360, height: 500 });
  await p.evaluate(() => {
    window.__copied = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copied.push(text); } },
    });
  });
  const searchBtn = p.getByRole("button", { name: "搜索聊天记录" });
  await searchBtn.click();
  const searchInput = p.getByRole("searchbox", { name: "搜索聊天记录" });
  await searchInput.fill("喝水");
  await p.getByText("1/4", { exact: true }).waitFor();
  assert.equal(await p.locator("[role=log] mark").textContent(), "喝水");
  assert.equal(await p.getByText("橘猫专属喝水记录").count(), 0);
  await p.locator("[role=log] button[aria-label='复制消息']").first().click();
  await p.locator("[role=log] button[aria-label='已复制消息']").first().waitFor();
  assert.deepEqual(await p.evaluate(() => window.__copied), ["碰杯喝水吧"]);
  if (process.env.AERI_P17A_SHOTS) await p.screenshot({ path: "tmp/p17a-chat-search-day.png" });
  await searchInput.fill("不存在的关键词");
  await p.getByText(/未找到包含「不存在的关键词」的聊天记录/).waitFor();
  await p.getByRole("button", { name: "清空搜索" }).click();
  assert.equal(await p.locator("[role=log] p").count(), 4);
  await p.keyboard.press("Escape");
  assert.equal(await searchInput.count(), 0);
  assert.equal(await p.getByRole("log").count(), 1);
  await chatWidths(p);
});

for (const [width, height, night, shortcut, shot] of [
  [420, 680, false, "Meta+f", "day"],
  [314, 560, true, "Control+f", "night-314"],
]) {
  test(`standalone chat filters by speaker and keyword via ${shortcut} at ${width}px`, async (t) => {
    const lines = [
      "陪我专注 25 分钟吧", "冲呀！先专注 25 分钟，我来站岗。",
      "碰杯喝水吧", "水杯拿稳，碰个杯！咕嘟一口再出发。",
      "再来一轮专注，这次读完最后一章。", "好呀，专注读书，翻完这一章我们就去散步！",
    ];
    const now = Date.now();
    const messages = lines.map((content, i) => ({
      id: "m" + i, avatar: "puppy", role: i % 2 ? "assistant" : "user", content,
      timestamp: now - (3 - Math.floor(i / 2)) * 1800000 + i * 1000,
    }));
    const p = await chatWindow(t, {
      aeri_preferences: JSON.stringify({ state: { night }, version: 0 }),
      aeri_chat_store: JSON.stringify({ state: { messages }, version: 0 }),
    });
    await p.setViewportSize({ width, height });
    await p.locator(`html[data-night=${night}]`).waitFor();
    const search = p.getByRole("search");
    const field = search.getByRole("searchbox");
    const group = search.getByRole("group", { name: "按发言方筛选" });
    const speaker = (name) => group.getByRole("button", { name, exact: true });
    const log = p.getByRole("log");
    const rows = log.locator("p");
    const marks = log.locator("mark");
    const clear = search.getByRole("button", { name: "清空筛选" });
    const checkLayout = async () => {
      const overflow = await p.evaluate(() => [...document.querySelectorAll(
        "html, body, [data-compact], header, header + div, [role=search], [role=search] div, [role=log], form, button, [role=log] p",
      )].filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.outerHTML.slice(0, 100)));
      assert.deepEqual(overflow, [], "horizontal overflow at " + width);
    };
    const checkReset = async () => {
      assert.equal(await speaker("全部").getAttribute("aria-pressed"), "true");
      assert.equal(await field.inputValue(), "");
      assert.equal(await search.getByRole("status").count(), 0);
      assert.deepEqual(await rows.allTextContents(), lines);
    };

    // The initial shortcut must also work before any control has focus.
    await p.keyboard.press(shortcut);
    await p.waitForFunction(() => document.activeElement?.type === "search");
    await checkReset();
    await speaker("伙伴").click();
    assert.equal(await speaker("伙伴").getAttribute("aria-pressed"), "true");
    assert.equal(await speaker("全部").getAttribute("aria-pressed"), "false");
    assert.equal(await search.getByRole("status").textContent(), "3/6");
    assert.deepEqual(await rows.allTextContents(), [lines[1], lines[3], lines[5]]);
    assert.equal(await marks.count(), 0);
    await checkLayout();
    await clear.click();
    await checkReset();
    await speaker("我").click();
    assert.deepEqual(await rows.allTextContents(), [lines[0], lines[2], lines[4]]);
    await field.fill("专注");
    assert.deepEqual(await rows.allTextContents(), [lines[0], lines[4]]);
    await speaker("伙伴").click();
    assert.deepEqual(await rows.allTextContents(), [lines[1], lines[5]]);
    if (night) await speaker("我").click();
    assert.equal(await search.getByRole("status").textContent(), "2/6");
    assert.deepEqual(await marks.allTextContents(), ["专注", "专注"]);
    await checkLayout();
    if (process.env.AERI_P43C_SHOTS === "1") {
      await p.evaluate(() => Promise.all(Array.from(document.images, (img) => img.decode())));
      await p.screenshot({ animations: "disabled", path: `tmp/p43c-chat-filter-${shot}.png` });
    }

    await p.getByLabel("输入消息").focus();
    await p.keyboard.press(shortcut);
    assert.deepEqual(await field.evaluate((el) => [
      document.activeElement === el, el.selectionStart, el.selectionEnd,
    ]), [true, 0, 2]);
    await speaker("伙伴").click();
    await field.fill("碰杯");
    assert.equal(await search.getByRole("status").textContent(), "无匹配");
    await log.getByText(/伙伴.*碰杯/).waitFor();
    await clear.click();
    await checkReset();
    await speaker("我").click();
    await field.fill("专注");
    await p.keyboard.press("Escape");
    await search.waitFor({ state: "detached" });
    assert.equal(await p.getByLabel("输入消息").evaluate((el) => document.activeElement === el), true);
    await p.keyboard.press(shortcut);
    await checkReset();
  });
}

test("standalone chat resets speaker filters on send, companion change and clearing history", async (t) => {
  const p = await chatWindow(t);
  const search = p.getByRole("search");
  const input = p.getByLabel("输入消息");
  const log = p.getByRole("log");
  const pressFind = () => p.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", {
    ctrlKey: true, key: "f", cancelable: true,
  })));
  const openSearch = async () => {
    await search.waitFor({ state: "detached" });
    assert.equal(await pressFind(), false, "chat should intercept Find when history exists");
    assert.equal(await search.getByRole("button", { name: "全部" }).getAttribute("aria-pressed"), "true");
    assert.equal(await search.getByRole("searchbox").inputValue(), "");
  };
  await p.getByText("离线", { exact: true }).waitFor();
  assert.equal(await pressFind(), true, "leave Find alone without history");
  await input.fill("晚安");
  await input.press("Enter");
  await log.getByText(/明早见/).waitFor();
  await openSearch();
  await search.getByRole("button", { name: "伙伴" }).click();
  await p.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    configurable: true, value: { writeText: async (text) => { window.__copied = text; } },
  }));
  await log.getByRole("button", { name: "复制消息" }).click();
  assert.equal(await p.evaluate(() => window.__copied), await log.locator("p").textContent());
  await input.fill("早安");
  await input.press("Enter");
  await openSearch();
  await search.getByRole("button", { name: "我" }).click();
  await p.evaluate(async () => {
    const { useProfileStore } = await import("/src/stores/useProfileStore.ts");
    useProfileStore.getState().updateProfile({ petAvatar: "cat" });
  });
  await openSearch();
  await search.getByRole("button", { name: "我" }).click();
  await log.getByText("暂无我发的消息").waitFor();
  await p.getByTitle("清空聊天记录").click();
  await p.getByRole("dialog").getByRole("button", { name: "清空" }).click();
  await search.waitFor({ state: "detached" });
  assert.equal(await pressFind(), true);
  await input.fill("你好");
  await input.press("Enter");
  await openSearch();
});

test("standalone chat copies redacted filtered results and resets on filter change", async (t) => {
  const now = Date.now();
  const messages = [
    { id: "c1", avatar: "puppy", role: "user", content: "陪我专注 25 分钟 chatSecret888 /Users/private/plan.md", timestamp: now - 3600000 },
    { id: "c2", avatar: "puppy", role: "assistant", content: "冲呀！先专注 25 分钟，我来站岗。", timestamp: now - 3540000 },
    { id: "c3", avatar: "puppy", role: "user", content: "碰杯喝水吧", timestamp: now - 1800000 },
  ];
  const p = await chatWindow(t, {
    aeri_preferences: JSON.stringify({ state: { night: false }, version: 0 }),
    aeri_chat_store: JSON.stringify({ state: { messages }, version: 0 }),
  });
  await p.setViewportSize({ width: 420, height: 620 });
  await p.evaluate(async () => {
    window.__copiedChatFilter = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copiedChatFilter.push(text);
        },
      },
    });
    const { useConnectionStore } = await import("/src/stores/useSettingsStore.ts");
    useConnectionStore.setState(({ config }) => ({ config: { ...config, apiKey: "chatSecret888" } }));
  });

  await p.keyboard.press("Meta+f");
  const search = p.getByRole("search");
  const field = search.getByRole("searchbox");
  await field.waitFor();
  assert.equal(await search.getByRole("button", { name: "复制筛选结果" }).count(), 0);

  await field.fill("专注");
  const copyBtn = search.getByRole("button", { name: "复制筛选结果" });
  await copyBtn.waitFor();
  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制筛选结果"]')?.getAttribute("data-copied") === "true");
  assert.match(await copyBtn.textContent(), /已复制/);

  const copied = await p.evaluate(() => window.__copiedChatFilter.at(-1));
  assert.match(copied, /^Aeri 聊天筛选结果（全部发言 · 关键词「专注」 · 2 条）\n/);
  assert.match(copied, /陪我专注 25 分钟 【已隐藏】/);
  assert.match(copied, /冲呀！先专注 25 分钟，我来站岗。/);
  assert.doesNotMatch(copied, /碰杯喝水|chatSecret888|\/Users\/private/);

  assert.ok(await p.evaluate(() => [...document.querySelectorAll(
    "html, body, [role=search], [role=search] div, button",
  )].every((el) => el.scrollWidth <= el.clientWidth + 1)));
  if (process.env.AERI_P49B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p49b-chat-copy-day.png" });
  }

  // Switching speaker filter resets copied state immediately.
  await search.getByRole("group", { name: "按发言方筛选" }).getByRole("button", { name: "伙伴", exact: true }).click();
  assert.equal(await copyBtn.getAttribute("data-copied"), "false");
  assert.match(await copyBtn.textContent(), /复制结果/);

  // 314px dark mode layout + copied contrast >= 4.5:1.
  await p.setViewportSize({ width: 314, height: 560 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制筛选结果"]')?.getAttribute("data-copied") === "true");
  assert.ok(await p.evaluate(() => [...document.querySelectorAll(
    "html, body, [role=search], [role=search] div, button",
  )].every((el) => el.scrollWidth <= el.clientWidth + 1)));
  const ratio = await copyBtn.evaluate((el) => {
    const parse = (color) => (color.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const style = getComputedStyle(el);
    const l1 = lum(parse(style.color));
    const l2 = lum(parse(style.backgroundColor));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  assert.ok(ratio >= 4.5, `expected >= 4.5 contrast, got ${ratio.toFixed(2)}`);
  if (process.env.AERI_P49B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p49b-chat-copy-night-314.png" });
  }
});

test("standalone chat opens anytime five-pet topics drawer and fits 314px dark mode", async (t) => {
  const now = Date.now();
  const p = await chatWindow(t, {
    aeri_preferences: JSON.stringify({ state: { night: true }, version: 0 }),
    aeri_chat_store: JSON.stringify({
      state: {
        messages: [
          { id: "m1", avatar: "puppy", role: "user", content: "今天好累", timestamp: now - 120000 },
          { id: "m2", avatar: "puppy", role: "assistant", content: "先放下手里的活儿吧，我陪你去窗边透口气！", timestamp: now - 119000 },
        ],
      },
      version: 0,
    }),
  });
  await p.setViewportSize({ width: 360, height: 500 });
  await p.locator("html[data-night=true]").waitFor();
  const topicBtn = p.getByRole("button", { name: "话题" });
  await topicBtn.click();
  const drawer = p.getByRole("group", { name: "快捷话题" });
  assert.equal(await drawer.getByRole("button").count(), 3);
  if (process.env.AERI_P17A_SHOTS) await p.screenshot({ path: "tmp/p17a-chat-topics-night.png" });
  await p.setViewportSize({ width: 314, height: 420 });
  const overflow = await p.evaluate(() => [...document.querySelectorAll(
    "header, header small, header + div, [role=log], [role=group], form, button, [role=log] p",
  )].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.outerHTML.slice(0, 100)));
  assert.deepEqual(overflow, [], "chat overflow at 314px");
  await drawer.getByRole("button").first().click();
  assert.equal(await drawer.count(), 0);
  await p.waitForFunction(() => document.querySelectorAll("[role=log] p").length === 4);
});

test("hardware comfort dashboard previews six sensor cards cleanly without enabling serial controls", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 960, height: 820 });
  await p.getByRole("link", { name: "硬件连接" }).click();
  await p.getByRole("heading", { name: "硬件连接" }).waitFor();
  const list = p.getByRole("list", { name: "传感器状态" });
  await list.waitFor();
  assert.equal(await list.getByRole("listitem").count(), 6);
  const previewBtn = p.getByRole("button", { name: "示例预览" });
  await previewBtn.click();
  await p.getByText(/当前展示离线示例读数/).waitFor();
  await list.getByText("23.5 °C", { exact: true }).waitFor();
  await list.getByText("46 cm", { exact: true }).waitFor();
  await list.getByText("18 分钟", { exact: true }).waitFor();
  assert.equal(await p.getByRole("button", { name: "叫两声" }).isDisabled(), true);
  if (process.env.AERI_P17B_SHOTS) await p.screenshot({ animations: "disabled", path: "tmp/p17b-hardware-day.png" });
  await p.evaluate(() => localStorage.setItem("aeri_preferences", JSON.stringify({ state: { night: true }, version: 0 })));
  await p.reload();
  await p.locator("html[data-night=true]").waitFor();
  await p.setViewportSize({ width: 390, height: 820 });
  await p.getByRole("button", { name: "示例预览" }).click();
  await list.getByText("23.5 °C", { exact: true }).waitFor();
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(overflow, false);
  if (process.env.AERI_P17B_SHOTS) await p.screenshot({ animations: "disabled", path: "tmp/p17b-hardware-night-390.png" });
  await p.getByRole("button", { name: "退出示例" }).click();
  assert.equal(await list.getByText("23.5 °C").count(), 0);
});

test("family passport exports a 960x560 five-pet portrait PNG offline and fits 390px dark mode", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 960, height: 900 });
  await p.getByRole("link", { name: /个人资料/ }).click();
  await p.getByRole("heading", { name: "五宠陪伴总览" }).waitFor();
  const btn = p.getByRole("button", { name: "保存全家福" });
  const waiting = p.waitForEvent("download");
  await btn.click();
  const file = await waiting;
  assert.match(file.suggestedFilename(), /^aeri-family-\d{4}-\d{2}-\d{2}\.png$/);
  const png = PNG.sync.read(readFileSync(await file.path()));
  assert.equal(png.width, 960);
  assert.equal(png.height, 560);
  if (process.env.AERI_P17C_SHOTS) {
    writeFileSync("tmp/p17c-family-card-day.png", readFileSync(await file.path()));
  }
  await p.getByText("已保存全家福").waitFor();
  await p.evaluate(() => localStorage.setItem("aeri_preferences", JSON.stringify({ state: { night: true }, version: 0 })));
  await p.reload();
  await p.locator("html[data-night=true]").waitFor();
  await p.setViewportSize({ width: 390, height: 900 });
  await p.getByRole("heading", { name: "五宠陪伴总览" }).waitFor();
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(overflow, false);
  if (process.env.AERI_P17C_SHOTS) {
    await p.screenshot({ animations: "disabled", path: "tmp/p17c-passport-night-390.png" });
  }
});

test("memory category chips filter by scope and one-click copy copies memory text", async (t) => {
  const { p } = await studio(t);
  await p.evaluate(async () => {
    const { useMemoryStore } = await import("/src/stores/useMemoryStore.ts");
    const now = Date.now();
    useMemoryStore.setState({
      memories: [
        {
          id: "mem-1", avatar: "puppy", category: "preference",
          content: "喜欢晚饭后喝一杯热洋甘菊茶", importance: 4,
          createdAt: now - 3000, updatedAt: now - 3000, lastAccessedAt: now, accessCount: 2, source: "manual",
        },
        {
          id: "mem-2", avatar: "puppy", category: "habit",
          content: "工作日晚上十一点准备拉伸休息", importance: 5,
          createdAt: now - 2000, updatedAt: now - 2000, lastAccessedAt: now, accessCount: 1, source: "auto",
        },
        {
          id: "mem-3", avatar: "cat", category: "interaction",
          content: "在阳台晒太阳时一起听了雨声", importance: 3,
          createdAt: now - 1000, updatedAt: now - 1000, lastAccessedAt: now, accessCount: 1, source: "manual",
        },
        {
          id: "mem-4", category: "fact",
          content: "每周五下午整理一次桌面与项目笔记", importance: 4,
          createdAt: now - 500, updatedAt: now - 500, lastAccessedAt: now, accessCount: 0, source: "manual",
        },
      ],
    });
  });
  await p.goto(origin + "/#memory");
  await p.reload();
  await p.evaluate(() => {
    window.__copiedMemory = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedMemory.push(text); } },
    });
  });
  await p.setViewportSize({ width: 1080, height: 860 });
  const cats = p.getByRole("group", { name: "按分类速览" });
  await cats.waitFor();
  assert.equal(await cats.getByRole("button").count(), 4);
  if (process.env.AERI_P29B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p29b-memory-day.png" });
  }

  const prefChip = cats.getByRole("button", { name: /偏好喜好 1/ });
  await prefChip.click();
  assert.equal(await prefChip.getAttribute("aria-pressed"), "true");
  assert.equal(await p.getByLabel("筛选记忆").inputValue(), "preference");
  await p.getByText("喜欢晚饭后喝一杯热洋甘菊茶").waitFor();
  assert.equal(await p.getByText("在阳台晒太阳时一起听了雨声").count(), 0);

  await p.getByRole("button", { name: "复制记忆" }).first().click();
  await p.getByRole("button", { name: "已复制记忆" }).waitFor();
  assert.deepEqual(await p.evaluate(() => window.__copiedMemory), ["喜欢晚饭后喝一杯热洋甘菊茶"]);

  await prefChip.click();
  assert.equal(await p.getByLabel("筛选记忆").inputValue(), "");
  await p.getByRole("group", { name: "按归属筛选" }).getByRole("button", { name: /小边牧/ }).click();
  assert.equal(await cats.getByRole("button").count(), 2);

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await p.getByRole("group", { name: "按归属筛选" }).getByRole("button", { name: /全部/ }).click();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P29B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p29b-memory-night-390.png" });
  }
});

test("quick jump marks the current page and toggles dark mode instantly via search", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#memory");
  await p.getByRole("heading", { level: 1, name: "记忆管理" }).waitFor();
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  const input = dialog.getByLabel("搜索设置项");

  await p.keyboard.press("Meta+k");
  await input.waitFor();
  const memoryOption = dialog.getByRole("option", { name: /记忆管理/ });
  await memoryOption.getByText("当前页", { exact: true }).waitFor();
  assert.equal(await dialog.getByText("当前页", { exact: true }).count(), 1);
  if (process.env.AERI_P29C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p29c-quickjump-day.png" });
  }

  await input.fill("深色");
  const toggleDark = dialog.getByRole("option", { name: /切换到深色模式/ });
  await toggleDark.waitFor();
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await p.locator("html[data-night=true]").waitFor();
  assert.equal(new URL(p.url()).hash, "#memory");

  await p.setViewportSize({ width: 390, height: 844 });
  await p.keyboard.press("Control+k");
  await input.waitFor();
  await input.fill("浅色");
  const toggleLight = dialog.getByRole("option", { name: /切换到浅色模式/ });
  await toggleLight.waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P29C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p29c-quickjump-night-390.png" });
  }
  await toggleLight.click();
  await dialog.waitFor({ state: "hidden" });
  await p.locator("html[data-night=false]").waitFor();
});

test("focus week copies a three-line offline report and fits 390px night mode", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#paw");
  const week = p.locator("section[aria-label='近 7 天专注']");
  await week.waitFor();
  const copyBtn = week.getByRole("button", { name: "复制近 7 天专注周报" });
  assert.equal(await copyBtn.count(), 0);

  await p.evaluate(() => {
    const now = Date.now();
    const day = 86400000;
    const entries = [
      { kind: "focus", at: now - 60000, minutes: 25, complete: true },
      { kind: "focus", at: now - day, minutes: 45, complete: true },
      { kind: "focus", at: now - 2 * day, minutes: 25, complete: true },
    ];
    localStorage.setItem("aeri_presence_v1_puppy", JSON.stringify({
      entries, signals: [], sessions: 3, minutes: 95,
    }));
  });
  await p.reload();
  await week.waitFor();
  await p.evaluate(() => {
    window.__copiedFocus = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedFocus.push(text); } },
    });
  });

  await copyBtn.waitFor();
  assert.equal(await week.getByRole("group", { name: "按伙伴筛选近 7 天专注" }).count(), 0);
  await copyBtn.click();
  await copyBtn.getByText("已复制", { exact: true }).waitFor();
  const copied = await p.evaluate(() => window.__copiedFocus[0]);
  assert.match(copied, /^Aeri 近 7 天专注陪伴\n共 95 分钟 · 3 次 · 活跃 3 天 · 连伴 3 天\n最常相伴：小边牧（95 分钟） · 今日 25 分钟$/);
  await week.scrollIntoViewIfNeeded();
  if (process.env.AERI_P31A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p31a-focus-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await week.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P31A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p31a-focus-night-390.png" });
  }
});

test("hardware comfort summary shows desk takeaway and copies a three-line snapshot offline", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#chip");
  await p.getByRole("heading", { name: "硬件连接" }).waitFor();
  const copyBtn = p.getByRole("button", { name: "复制桌面环境读数" });
  assert.equal(await copyBtn.count(), 0);

  await p.evaluate(() => {
    window.__copiedHw = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedHw.push(text); } },
    });
  });

  await p.getByRole("button", { name: "示例预览" }).click();
  await p.getByText(/当前桌面温度、光照与坐姿距离均处于舒适区间/).waitFor();
  await copyBtn.click();
  await copyBtn.getByText("已复制", { exact: true }).waitFor();
  const text = await p.evaluate(() => window.__copiedHw[0]);
  assert.equal(
    text,
    "Aeri 桌面环境舒适度（离线示例）\n室温 23.5 °C（舒适） · 光照 正常（舒适） · 距离 46 cm（适中）\n杯垫 靠近 · 摸头 3 次 · 运行 18 分钟",
  );
  if (process.env.AERI_P31B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p31b-hardware-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P31B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p31b-hardware-night-390.png" });
  }

  await p.getByRole("button", { name: "退出示例" }).click();
  assert.equal(await copyBtn.count(), 0);
});

test("water week copies a three-line offline hydration report and fits 390px night mode", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#water");
  const week = p.locator("section[aria-label='近 7 天饮水打卡']");
  await week.waitFor();
  const copyBtn = week.getByRole("button", { name: "复制近 7 天饮水周报" });
  assert.equal(await copyBtn.count(), 0);

  await p.evaluate(() => {
    window.__copiedWater = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedWater.push(text); } },
    });
  });

  await p.getByRole("button", { name: "喝了一杯" }).click();
  await p.getByRole("button", { name: "伸个懒腰" }).click();
  await copyBtn.waitFor();
  await copyBtn.click();
  await copyBtn.getByText("已复制", { exact: true }).waitFor();
  const copied = await p.evaluate(() => window.__copiedWater[0]);
  assert.match(copied, /^Aeri 近 7 天饮水打卡（\d{4}-\d{2}-\d{2}）\n本周 1 杯 · 日均 0\.1 杯 · 达标 0 天\n今日 1\/8 杯 · 伸懒腰 1 次$/);
  if (process.env.AERI_P31C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p31c-water-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P31C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p31c-water-night-390.png" });
  }
});

test("family passport copies a four-line text summary offline and fits 390px night mode", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#user");
  await p.getByRole("heading", { name: "五宠陪伴总览" }).waitFor();
  await p.evaluate(() => {
    window.__copiedPassport = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedPassport.push(text); } },
    });
  });

  const copyBtn = p.getByRole("button", { name: "复制五宠陪伴档案" });
  await copyBtn.click();
  await copyBtn.getByText("已复制", { exact: true }).waitFor();
  const text = await p.evaluate(() => window.__copiedPassport[0]);
  assert.equal(text.split("\n").length, 4);
  assert.match(text, /^Aeri 五宠陪伴档案\n成长点 \d+ · 专注 \d+ 分钟 · 纪念物 \d+\/15 · 暖星 \d+\n陪伴里程碑：\d+\/5 已达成\n五宠：小边牧/);
  if (process.env.AERI_P33A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p33a-passport-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await p.getByRole("heading", { name: "五宠陪伴总览" }).scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P33A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p33a-passport-night-390.png" });
  }
});

test("desk tasks copies a Markdown checklist offline and fits 390px night mode", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#paw");
  const desk = p.locator("section[aria-label='今日三件小事']");
  await desk.waitFor();
  const copyBtn = desk.getByRole("button", { name: "复制今日三件小事" });
  assert.equal(await copyBtn.count(), 0);

  await p.evaluate(() => {
    window.__copiedTasks = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedTasks.push(text); } },
    });
  });

  await addDeskTask(p, "完成架构复审");
  await addDeskTask(p, "散步拉伸十分钟");
  await desk.getByRole("checkbox").first().check();
  await copyBtn.waitFor();
  await copyBtn.click();
  await copyBtn.getByText("已复制", { exact: true }).waitFor();
  assert.equal(
    await p.evaluate(() => window.__copiedTasks[0]),
    "今日三件小事（1/2）\n- [x] 完成架构复审\n- [ ] 散步拉伸十分钟",
  );
  await desk.scrollIntoViewIfNeeded();
  if (process.env.AERI_P33B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p33b-tasks-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await desk.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P33B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p33b-tasks-night-390.png" });
  }
});

test("desk tasks clears completed items with six-second undo in day and 390px night", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#paw");
  const desk = p.locator("section[aria-label='今日三件小事']");
  await desk.waitFor();
  const clearBtn = desk.getByRole("button", { name: "清空已完成的小事" });
  assert.equal(await clearBtn.count(), 0);

  await addDeskTask(p, "晨间散步十分钟");
  await addDeskTask(p, "整理桌宠小屋");
  await addDeskTask(p, "喝满八杯温水");
  assert.equal(await clearBtn.count(), 0);

  await desk.getByLabel("完成任务：晨间散步十分钟").check();
  await desk.getByLabel("完成任务：喝满八杯温水").check();
  await clearBtn.waitFor();
  await desk.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P53A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p53a-tasks-clear-day.png" });
  }

  await clearBtn.click();
  await desk.getByText("已清空 2 件已完成小事").waitFor();
  assert.equal(await clearBtn.count(), 0);
  assert.equal(await desk.getByRole("checkbox").count(), 1);
  await desk.getByLabel("完成任务：整理桌宠小屋").waitFor();

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await desk.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P53A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p53a-tasks-clear-night-390.png" });
  }

  await desk.getByRole("button", { name: "撤销清空" }).click();
  assert.equal(await desk.getByRole("checkbox").count(), 3);
  assert.equal(await desk.getByLabel("完成任务：晨间散步十分钟").isChecked(), true);
  assert.equal(await desk.getByLabel("完成任务：整理桌宠小屋").isChecked(), false);
  assert.equal(await desk.getByLabel("完成任务：喝满八杯温水").isChecked(), true);
  await clearBtn.waitFor();
});

test("star ledger copies a three-line offline balance summary and fits 390px night mode", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#shirt");
  await p.evaluate(() => {
    window.__copiedLedger = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedLedger.push(text); } },
    });
  });

  await p.getByRole("button", { name: "暖星账本明细" }).click();
  const ledger = p.getByRole("region", { name: "暖星账本" });
  await ledger.waitFor();
  const copyBtn = ledger.getByRole("button", { name: "复制暖星账本" });
  await copyBtn.click();
  await copyBtn.getByText("已复制", { exact: true }).waitFor();
  const text = await p.evaluate(() => window.__copiedLedger[0]);
  assert.equal(text.split("\n").length, 3);
  assert.match(text, /^Aeri 暖星账本（五宠共享）\n可用 \d+ 暖星 · 累计获得 \d+ · 已兑换 \d+（家具 \d+\/\d+ · 配饰 \d+\/\d+）\n收支明细：入住 \+20/);
  await ledger.scrollIntoViewIfNeeded();
  if (process.env.AERI_P33C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p33c-ledger-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await ledger.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P33C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p33c-ledger-night-390.png" });
  }
});

test("quick jump switches directly to another pixel pet via search and omits the current pet", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#shirt");
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  const input = dialog.getByLabel("搜索设置项");

  await p.keyboard.press("Meta+k");
  await input.waitFor();
  await input.fill("切换伙伴");
  assert.equal(await dialog.getByRole("option").count(), 4);
  assert.equal(await dialog.getByRole("option", { name: /切换到小边牧/ }).count(), 0);
  if (process.env.AERI_P35A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p35a-quickjump-pets-day.png" });
  }

  await input.fill("橘猫");
  const switchCat = dialog.getByRole("option", { name: /切换到橘子猫/ });
  await switchCat.waitFor();
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await p.getByText("橘子猫的小屋").waitFor();

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await p.keyboard.press("Control+k");
  await input.waitFor();
  await input.fill("边牧");
  const switchPuppy = dialog.getByRole("option", { name: /切换到小边牧/ });
  await switchPuppy.waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P35A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p35a-quickjump-pets-night-390.png" });
  }
  await switchPuppy.click();
  await dialog.waitFor({ state: "hidden" });
  await p.getByText("小边牧的小屋").waitFor();
});

test("standalone chat recalls the last user message on ArrowUp and jumps back to latest when scrolled up", async (t) => {
  const now = Date.now();
  const seedMessages = Array.from({ length: 14 }, (_, i) => ({
    id: "m" + i,
    avatar: "puppy",
    role: i % 2 === 0 ? "user" : "assistant",
    content: i === 12 ? "帮我记住晚饭后去公园散步" : `第 ${i + 1} 条陪伴对话记录，一起慢慢聊天吧！`,
    timestamp: now - (20 - i) * 60000,
  }));
  const p = await chatWindow(t, {
    aeri_chat_store: JSON.stringify({ state: { messages: seedMessages }, version: 0 }),
  });
  await p.setViewportSize({ width: 400, height: 520 });
  const log = p.getByRole("log");
  await log.waitFor();
  const input = p.getByLabel("输入消息");
  await input.focus();
  await p.keyboard.press("ArrowUp");
  assert.equal(await input.inputValue(), "帮我记住晚饭后去公园散步");

  const toBottom = p.getByRole("button", { name: "回到最新消息" });
  assert.equal(await toBottom.count(), 0);
  await log.evaluate((el) => { el.scrollTop = 0; });
  await toBottom.waitFor();
  if (process.env.AERI_P35B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p35b-chat-day.png" });
  }
  await toBottom.click();
  await toBottom.waitFor({ state: "detached" });

  await p.evaluate(() => localStorage.setItem("aeri_preferences", JSON.stringify({ state: { night: true }, version: 0 })));
  await p.reload();
  await p.locator("html[data-night=true]").waitFor();
  await p.setViewportSize({ width: 314, height: 420 });
  await log.evaluate((el) => { el.scrollTop = 0; });
  await toBottom.waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P35B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p35b-chat-night-314.png" });
  }
});

test("growth journal filters recent moments between daily interactions and focus/health entries", async (t) => {
  const { p } = await studio(t);
  await p.evaluate(() => {
    const now = Date.now();
    const g = JSON.parse(localStorage.getItem("aeri_growth_v1_puppy") || "null") || {
      version: 1, points: 2, days: 1, first: now - 3600000, last: now,
      scores: [45, 40, 15],
      counts: { pat: 1, play: 1, sleep: 0, wake: 0, chat: 0 },
      recent: [],
    };
    g.recent = [
      { kind: "pat", at: now - 30000 },
      { kind: "play", at: now - 90000 },
    ];
    localStorage.setItem("aeri_growth_v1_puppy", JSON.stringify(g));
    localStorage.setItem("aeri_presence_v1_puppy", JSON.stringify({
      sessions: 1, minutes: 25, signals: [],
      entries: [
        { kind: "focus", at: now - 10000, minutes: 25, complete: true },
        { kind: "stretch", at: now - 60000 },
      ],
    }));
  });
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#paw");
  await p.reload();
  const book = p.getByRole("region", { name: "成长手账" });
  await book.waitFor();
  await book.getByRole("button", { name: /翻看手账/ }).click();
  const filters = book.getByRole("group", { name: "筛选互动记录" });
  await filters.waitFor();
  const items = book.locator("ol li");
  assert.equal(await items.count(), 4);

  await filters.getByRole("button", { name: "日常互动 2" }).click();
  assert.equal(await items.count(), 2);
  await book.getByText(/你摸了摸我的头/).waitFor();
  assert.equal(await book.getByText(/一起专注了 25 分钟/).count(), 0);

  await filters.getByRole("button", { name: "专注与健康 2" }).click();
  assert.equal(await items.count(), 2);
  await book.getByText(/一起专注了 25 分钟/).waitFor();
  assert.equal(await book.getByText(/你摸了摸我的头/).count(), 0);
  await filters.scrollIntoViewIfNeeded();
  if (process.env.AERI_P35C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p35c-growth-filter-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await filters.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P35C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p35c-growth-filter-night-390.png" });
  }
});

test("quick jump toggles indoor room and sakura meadow scene directly via search", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#shirt");
  await p.locator('[data-indoors="true"]').waitFor();
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  const input = dialog.getByLabel("搜索设置项");

  await p.keyboard.press("Meta+k");
  await input.waitFor();
  await input.fill("草地");
  const toMeadow = dialog.getByRole("option", { name: /切换到樱花草地/ });
  await toMeadow.waitFor();
  if (process.env.AERI_P37A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p37a-quickjump-scene-day.png" });
  }
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await p.locator('[data-indoors="false"]').waitFor();

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await p.keyboard.press("Control+k");
  await input.waitFor();
  await input.fill("室内");
  const toRoom = dialog.getByRole("option", { name: /切换到室内场景/ });
  await toRoom.waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P37A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p37a-quickjump-scene-night-390.png" });
  }
  await toRoom.click();
  await dialog.waitFor({ state: "hidden" });
  await p.locator('[data-indoors="true"]').waitFor();
});

test("appearance shows live accent name and cycles companions via stage arrow keys", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#shirt");
  await p.getByText("当前：鸢尾紫", { exact: true }).waitFor();

  const swatches = p.getByRole("group", { name: "选择主题色" });
  const mint = swatches.getByRole("button", { name: "薄荷绿" });
  await mint.click();
  assert.equal(await mint.getAttribute("aria-pressed"), "true");
  await p.getByText("当前：薄荷绿", { exact: true }).waitFor();
  await swatches.scrollIntoViewIfNeeded();
  if (process.env.AERI_P37B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p37b-appearance-day.png" });
  }

  await p.getByRole("button", { name: "下一个形象" }).focus();
  await p.keyboard.press("ArrowRight");
  await p.getByText("橘子猫的小屋").waitFor();
  await p.keyboard.press("ArrowLeft");
  await p.getByText("小边牧的小屋").waitFor();

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await swatches.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P37B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p37b-appearance-night-390.png" });
  }
});

test("appearance shows live display summary and copies offline profile", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#shirt");
  await p.evaluate(() => {
    window.__copiedAppearance = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedAppearance.push(text); } },
    });
  });

  const copyBtn = p.getByRole("button", { name: "复制当前外观配置" });
  await copyBtn.waitFor();
  await p.getByText("当前外观：小边牧 · 室内小屋 · 浅色 · 鸢尾紫 · 大小 100% · 不透明度 100%", { exact: true }).waitFor();

  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制当前外观配置"]')?.getAttribute("data-copied") === "true");
  assert.match(await copyBtn.textContent(), /已复制/);
  assert.equal(
    await p.evaluate(() => window.__copiedAppearance.at(-1)),
    "Aeri 外观配置（小边牧）\n场景：室内小屋 · 主题：浅色模式 / 鸢尾紫 · 大小 100% · 不透明度 100%",
  );
  await copyBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P51C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p51c-appearance-summary-day.png" });
  }

  // Changing accent color updates summary and immediately resets copied feedback.
  await p.getByRole("group", { name: "选择主题色" }).getByRole("button", { name: "薄荷绿" }).click();
  await p.getByText("当前外观：小边牧 · 室内小屋 · 浅色 · 薄荷绿 · 大小 100% · 不透明度 100%", { exact: true }).waitFor();
  assert.equal(await copyBtn.getAttribute("data-copied"), "false");

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制当前外观配置"]')?.getAttribute("data-copied") === "true");
  await copyBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const ratio = await copyBtn.evaluate((el) => {
    const parse = (color) => (color.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const style = getComputedStyle(el);
    const l1 = lum(parse(style.color));
    const l2 = lum(parse(style.backgroundColor));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  assert.ok(ratio >= 4.5, `expected >= 4.5 contrast, got ${ratio.toFixed(2)}`);
  if (process.env.AERI_P51C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p51c-appearance-summary-night-390.png" });
  }
});

test("General copies version summary offline and lists QuickJump shortcut in help", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#gear");
  await p.evaluate(() => {
    window.__copiedVersion = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedVersion.push(text); } },
    });
  });

  const copyBtn = p.getByRole("button", { name: "复制版本信息" });
  await copyBtn.click();
  await copyBtn.getByText("已复制", { exact: true }).waitFor();
  const text = await p.evaluate(() => window.__copiedVersion[0]);
  assert.match(text, /^Aeri v\d+\.\d+\.\d+（浏览器预览 · 备份兼容 2\.0\.0–\d+\.\d+\.\d+）$/);
  await p.getByText("⌘ / Ctrl + K 搜索页面、切宠与场景").waitFor();
  await copyBtn.scrollIntoViewIfNeeded();
  if (process.env.AERI_P37C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p37c-general-version-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await p.getByText("⌘ / Ctrl + K 搜索页面、切宠与场景").scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P37C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p37c-general-version-night-390.png" });
  }
});

test("memory core filter narrows to importance 4-5 entries and resets with clear filters", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  const now = Date.now();
  await p.evaluate((ts) => {
    localStorage.setItem("aeri_memory_palace", JSON.stringify({
      state: {
        enabled: true,
        autoExtract: false,
        maxInjectCount: 5,
        memories: [
          {
            id: "m-core-1", category: "habit", importance: 5, source: "manual", avatar: "puppy",
            content: "工作日十一点半准备休息", createdAt: ts - 3000, updatedAt: ts - 3000, lastAccessedAt: ts - 3000, accessCount: 1,
          },
          {
            id: "m-core-2", category: "preference", importance: 4, source: "manual",
            content: "平时喜欢喝温水或热茶", createdAt: ts - 2000, updatedAt: ts - 2000, lastAccessedAt: ts - 2000, accessCount: 1,
          },
          {
            id: "m-normal-1", category: "fact", importance: 2, source: "manual", avatar: "cat",
            content: "周末阳台晒太阳很舒服", createdAt: ts - 1000, updatedAt: ts - 1000, lastAccessedAt: ts - 1000, accessCount: 1,
          },
        ],
      },
      version: 0,
    }));
  }, now);
  await p.goto(origin + "/#memory");
  await p.reload();

  const coreBtn = p.getByRole("button", { name: /核心记忆\s*2/ });
  await coreBtn.waitFor();
  assert.equal(await coreBtn.getAttribute("aria-pressed"), "false");

  await coreBtn.click();
  assert.equal(await coreBtn.getAttribute("aria-pressed"), "true");
  await p.getByText("已筛选 2 / 3 条").waitFor();
  await p.getByText("工作日十一点半准备休息").waitFor();
  await p.getByText("平时喜欢喝温水或热茶").waitFor();
  assert.equal(await p.getByText("周末阳台晒太阳很舒服").count(), 0);
  await coreBtn.scrollIntoViewIfNeeded();
  if (process.env.AERI_P39A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p39a-memory-core-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await coreBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P39A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p39a-memory-core-night-390.png" });
  }

  await p.getByRole("button", { name: "清空筛选" }).click();
  assert.equal(await coreBtn.getAttribute("aria-pressed"), "false");
  await p.getByText("周末阳台晒太阳很舒服").waitFor();
});

test("memory library copies a redacted filtered summary and resets on filter change", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#memory");
  await p.evaluate(() => {
    window.__copiedMemorySummary = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copiedMemorySummary.push(text);
        },
      },
    });
  });
  const copyBtn = p.getByRole("button", { name: "复制摘要清单" });
  await copyBtn.waitFor();
  assert.equal(await copyBtn.isDisabled(), true);

  const now = Date.now();
  await p.evaluate(async (ts) => {
    const { useMemoryStore } = await import("/src/stores/useMemoryStore.ts");
    const { useConnectionStore } = await import("/src/stores/useSettingsStore.ts");
    useConnectionStore.setState(({ config }) => ({ config: { ...config, apiKey: "memSecretKey999" } }));
    useMemoryStore.setState({
      memories: [
        {
          id: "ms-1", category: "habit", importance: 5, source: "manual", avatar: "puppy",
          content: "每晚十一点半准备休息 memSecretKey999 /Users/private/notes.txt",
          createdAt: ts - 3000, updatedAt: ts - 3000, lastAccessedAt: ts - 3000, accessCount: 1,
        },
        {
          id: "ms-2", category: "preference", importance: 4, source: "manual",
          content: "平时喜欢喝温水或热茶",
          createdAt: ts - 2000, updatedAt: ts - 2000, lastAccessedAt: ts - 2000, accessCount: 1,
        },
        {
          id: "ms-3", category: "fact", importance: 2, source: "manual", avatar: "cat",
          content: "周末阳台晒太阳很舒服",
          createdAt: ts - 1000, updatedAt: ts - 1000, lastAccessedAt: ts - 1000, accessCount: 1,
        },
      ],
    });
  }, now);

  assert.equal(await copyBtn.isDisabled(), false);
  await p.getByRole("button", { name: /核心记忆\s*2/ }).click();
  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制摘要清单"]')?.getAttribute("data-copied") === "true");
  assert.match(await copyBtn.textContent(), /已复制/);

  const copied = await p.evaluate(() => window.__copiedMemorySummary.at(-1));
  assert.match(copied, /^Aeri 记忆摘要（全部伙伴 · 核心记忆 · 2 条）\n/);
  assert.match(copied, /每晚十一点半准备休息 【已隐藏】/);
  assert.match(copied, /平时喜欢喝温水或热茶/);
  assert.doesNotMatch(copied, /周末阳台晒太阳|memSecretKey999|\/Users\/private/);

  await copyBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P49A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p49a-memory-summary-day.png" });
  }

  // Changing filter resets copied state immediately.
  await p.getByRole("group", { name: "按归属筛选" }).getByRole("button", { name: /小边牧/ }).click();
  assert.equal(await copyBtn.getAttribute("data-copied"), "false");
  assert.match(await copyBtn.textContent(), /复制摘要/);

  // 390px night mode check + copied contrast >= 4.5:1.
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制摘要清单"]')?.getAttribute("data-copied") === "true");
  await copyBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const ratio = await copyBtn.evaluate((el) => {
    const parse = (color) => (color.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const style = getComputedStyle(el);
    const l1 = lum(parse(style.color));
    const l2 = lum(parse(style.backgroundColor));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  assert.ok(ratio >= 4.5, `expected >= 4.5 contrast, got ${ratio.toFixed(2)}`);
  if (process.env.AERI_P49A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p49a-memory-summary-night-390.png" });
  }
});

test("decor shop and wardrobe filter to affordable unowned items and recover cleanly when empty", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.evaluate(() => {
    localStorage.setItem("aeri_decor_v1", JSON.stringify({
      owned: ["frame", "books"],
      layouts: {},
      accessories: ["sakura_clip"],
      wearing: {},
      season: "auto",
      festive: true,
    }));
  });
  await p.goto(origin + "/#shirt");
  await p.reload();

  const workshop = p.getByRole("region", { name: "小屋装修" });
  await workshop.getByRole("button", { name: "布置小屋" }).click();
  await workshop.getByRole("button", { name: "商店", exact: true }).click();
  const filterBtn = workshop.getByRole("button", { name: /仅看可兑换 \(\d+\)/ });
  await filterBtn.waitFor();
  const ownedBefore = await workshop.locator("button[aria-label$='已拥有']").count();
  assert.equal(ownedBefore, 2);
  await filterBtn.click();
  assert.equal(await filterBtn.getAttribute("aria-pressed"), "true");
  assert.equal(await workshop.locator("button[aria-label$='已拥有']").count(), 0);
  assert.ok((await workshop.locator("button[aria-label^='兑换']").count()) > 0);
  await workshop.scrollIntoViewIfNeeded();
  if (process.env.AERI_P39B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p39b-decor-filter-day.png" });
  }

  await workshop.getByRole("button", { name: "配饰", exact: true }).click();
  const accFilter = workshop.getByRole("button", { name: /仅看可兑换 \(\d+\)/ });
  await accFilter.waitFor();
  assert.equal(await workshop.locator("button[aria-label^='佩戴']").count(), 1);
  await accFilter.click();
  assert.equal(await accFilter.getAttribute("aria-pressed"), "true");
  assert.equal(await workshop.locator("button[aria-label^='佩戴']").count(), 0);
  assert.ok((await workshop.locator("button[aria-label^='兑换']").count()) > 0);

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await workshop.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P39B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p39b-decor-filter-night-390.png" });
  }

  // Own every shop item for puppy so affordable filter shows empty state and recovers via 查看全部.
  await p.evaluate(() => {
    localStorage.setItem("aeri_decor_v1", JSON.stringify({
      owned: ["puppy", "frame", "books", "vine", "tea", "music", "rug", "lantern", "herbs", "moon", "wreath"],
      layouts: {},
      accessories: [],
      wearing: {},
      season: "auto",
      festive: true,
    }));
  });
  await p.reload();
  await workshop.getByRole("button", { name: "布置小屋" }).click();
  await workshop.getByRole("button", { name: "商店", exact: true }).click();
  await workshop.getByRole("button", { name: "仅看可兑换 (0)" }).click();
  await workshop.getByText(/当前暖星暂无可兑换家具/).waitFor();
  await workshop.getByRole("button", { name: "查看全部" }).click();
  await workshop.getByRole("button", { name: /已拥有/ }).first().waitFor();
});

test("room workshop shows live room summary, copies offline status and resets on layout change", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.evaluate(() => {
    localStorage.setItem("aeri_decor_v1", JSON.stringify({
      owned: ["rug", "books", "puppy"],
      layouts: { puppy: { rug: { x: 164, y: 128 }, books: { x: 48, y: 116 } } },
      accessories: ["red_scarf"],
      wearing: { puppy: "red_scarf" },
      season: "spring",
      festive: false,
    }));
  });
  await p.goto(origin + "/#shirt");
  await p.reload();
  await p.evaluate(() => {
    window.__copiedRoom = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedRoom.push(text); } },
    });
  });

  await p.getByRole("button", { name: "布置小屋" }).click();
  const copyBtn = p.getByRole("button", { name: "复制当前小屋概况" });
  await copyBtn.waitFor();
  await p.getByText("当前：已摆放 2/3 件 · 佩戴暖红小围巾 · 窗外春季", { exact: true }).waitFor();

  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制当前小屋概况"]')?.getAttribute("data-copied") === "true");
  assert.match(await copyBtn.textContent(), /已复制/);
  assert.equal(
    await p.evaluate(() => window.__copiedRoom.at(-1)),
    "小边牧的像素小屋（窗外春季）\n家具已摆放 2/3 件 · 配饰：暖红小围巾",
  );
  await copyBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P51A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p51a-room-summary-day.png" });
  }

  // Applying cozy layout updates placed count and immediately resets copied feedback.
  await p.getByRole("button", { name: "一键温馨布置" }).click();
  await p.getByText("当前：已摆放 3/3 件 · 佩戴暖红小围巾 · 窗外春季", { exact: true }).waitFor();
  assert.equal(await copyBtn.getAttribute("data-copied"), "false");

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await copyBtn.click();
  await p.waitForFunction(() => document.querySelector('[aria-label="复制当前小屋概况"]')?.getAttribute("data-copied") === "true");
  await copyBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const ratio = await copyBtn.evaluate((el) => {
    const parse = (color) => (color.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const style = getComputedStyle(el);
    const l1 = lum(parse(style.color));
    const l2 = lum(parse(style.backgroundColor));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  assert.ok(ratio >= 4.5, `expected >= 4.5 contrast, got ${ratio.toFixed(2)}`);
  if (process.env.AERI_P51A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p51a-room-summary-night-390.png" });
  }
});

test("quick jump mutes all audio and restores gentle sound directly via search", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#sound");
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  const input = dialog.getByLabel("搜索设置项");

  await p.keyboard.press("Meta+k");
  await input.waitFor();
  await input.fill("全部静音");
  const muteOption = dialog.getByRole("option", { name: /一键全部静音/ });
  await muteOption.waitFor();
  if (process.env.AERI_P39C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p39c-quickjump-mute-day.png" });
  }
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });

  const silentPreset = p.getByRole("button", { name: /夜间免打扰/ });
  assert.equal(await silentPreset.getAttribute("aria-pressed"), "true");

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await p.keyboard.press("Control+k");
  await input.waitFor();
  await input.fill("取消静音");
  const unmuteOption = dialog.getByRole("option", { name: /恢复轻柔音效/ });
  await unmuteOption.waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P39C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p39c-quickjump-mute-night-390.png" });
  }
  await unmuteOption.click();
  await dialog.waitFor({ state: "hidden" });

  const cozyPreset = p.getByRole("button", { name: /温柔陪伴/ });
  assert.equal(await cozyPreset.getAttribute("aria-pressed"), "true");
});

test("quick jump logs a drink and starts and stops focus in desktop day and 390px night", async (t) => {
  const { p } = await studio(t);
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  const input = dialog.getByLabel("搜索设置项");
  async function search(shortcut, query, title) {
    await p.keyboard.press(shortcut);
    await input.fill(query);
    const option = dialog.getByRole("option", { selected: true });
    await option.getByText(title, { exact: true }).waitFor();
    assert.equal(await dialog.getByRole("option").count(), 1);
  }
  async function activate() {
    await p.keyboard.press("Enter");
    await dialog.waitFor({ state: "hidden" });
  }
  async function layout(file) {
    await p.mouse.move(0, 0);
    const overflow = await dialog.evaluate(panel => {
      const nodes = [document.documentElement, document.querySelector("main"), panel, ...panel.querySelectorAll("*")];
      return nodes.filter(el => {
        if (!el.clientWidth) return false;
        const box = el.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth || el.scrollWidth > el.clientWidth;
      }).map(el => el.outerHTML.slice(0, 100));
    });
    assert.deepEqual(overflow, [], file + " horizontal overflow");
    if (process.env.AERI_P45C_SHOTS === "1")
      await p.screenshot({ animations: "disabled", path: "tmp/p45c-quickjump-action-" + file + ".png" });
  }

  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#water");
  await p.locator("html[data-night=false]").waitFor();
  await p.getByText("今日饮水 0 / 8 杯", { exact: true }).waitFor();
  await search("Meta+k", "记一杯", "记一杯喝水（今日 0/8）");
  await layout("day");
  await activate();
  await p.getByText("今日饮水 1 / 8 杯", { exact: true }).waitFor();

  await p.goto(origin + "/#paw");
  await p.getByRole("button", { name: "15 分钟", exact: true }).click();
  await search("Control+k", "开始专注", "开始 15 分钟专注");
  await activate();
  const timer = p.getByRole("timer");
  assert.match(await timer.innerText(), /^(15:00|14:5\d)$/);

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await timer.scrollIntoViewIfNeeded();
  await search("Control+k", "结束专注", "结束当前专注");
  await layout("night-390");
  await activate();
  await timer.waitFor({ state: "hidden" });
  await p.getByRole("button", { name: "开始陪伴" }).waitFor();
});

test("quick jump logs a stretch in desktop day and 390px night", async (t) => {
  const { p } = await studio(t);
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  const input = dialog.getByLabel("搜索设置项");
  async function search(shortcut, query, title) {
    await p.keyboard.press(shortcut);
    await input.fill(query);
    const option = dialog.getByRole("option", { selected: true });
    await option.getByText(title, { exact: true }).waitFor();
    assert.equal(await dialog.getByRole("option").count(), 1);
  }
  async function checkOverflow(file) {
    await p.mouse.move(0, 0);
    const overflow = await dialog.evaluate((panel) => {
      const nodes = [document.documentElement, document.querySelector("main"), panel, ...panel.querySelectorAll("*")];
      return nodes.filter((el) => {
        if (!el.clientWidth) return false;
        const box = el.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth || el.scrollWidth > el.clientWidth;
      }).map((el) => el.outerHTML.slice(0, 100));
    });
    assert.deepEqual(overflow, [], file + " horizontal overflow");
    if (process.env.AERI_P49C_SHOTS === "1") {
      await p.screenshot({ animations: "disabled", path: "tmp/p49c-quickjump-stretch-" + file + ".png" });
    }
  }

  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#water");
  await p.locator("html[data-night=false]").waitFor();
  await p.getByText("已舒展 0 次", { exact: true }).waitFor();
  await search("Meta+k", "记一次舒展", "记一次舒展（今日 0 次）");
  await checkOverflow("day");
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await p.getByText("已舒展 1 次", { exact: true }).waitFor();

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await search("Control+k", "伸个懒腰", "记一次舒展（今日 1 次）");
  await checkOverflow("night-390");
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await p.getByText("已舒展 2 次", { exact: true }).waitFor();
});

test("quick jump toggles automatic daylight schedule in desktop day and 390px night", async (t) => {
  const { p } = await studio(t);
  const dialog = p.getByRole("dialog", { name: "快速跳转" });
  const input = dialog.getByLabel("搜索设置项");
  async function checkOverflow(file) {
    await p.mouse.move(0, 0);
    const overflow = await dialog.evaluate((panel) => {
      const nodes = [document.documentElement, document.querySelector("main"), panel, ...panel.querySelectorAll("*")];
      return nodes.filter((el) => {
        if (!el.clientWidth) return false;
        const box = el.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth || el.scrollWidth > el.clientWidth;
      }).map((el) => el.outerHTML.slice(0, 100));
    });
    assert.deepEqual(overflow, [], file + " horizontal overflow");
    if (process.env.AERI_P53B_SHOTS === "1") {
      await p.screenshot({ animations: "disabled", path: "tmp/p53b-quickjump-daylight-" + file + ".png" });
    }
  }

  await p.setViewportSize({ width: 1080, height: 860 });
  await p.clock.install({ time: +new Date(2026, 11, 31, 10, 0) });
  await p.goto(origin + "/#gear");
  const autoToggle = p.getByRole("switch", { name: "按时间自动切换昼夜" });
  await autoToggle.waitFor();
  assert.equal(await autoToggle.getAttribute("aria-checked"), "false");

  await p.keyboard.press("Meta+k");
  await input.fill("开启自动昼夜");
  await dialog.getByRole("option", { selected: true }).getByText("开启按时间自动昼夜", { exact: true }).waitFor();
  await checkOverflow("day");
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await autoToggle.getAttribute("aria-checked"), "true");

  await p.setViewportSize({ width: 390, height: 844 });
  await p.clock.fastForward(10 * 3600 * 1000);
  await p.locator("html[data-night=true]").waitFor();
  await p.keyboard.press("Control+k");
  await input.fill("暂停自动昼夜");
  await dialog.getByRole("option", { selected: true }).getByText("暂停按时间自动昼夜", { exact: true }).waitFor();
  await checkOverflow("night-390");
  await p.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await autoToggle.getAttribute("aria-checked"), "false");
});

test("companion panel copies a two-line offline mood snapshot and fits 390px night mode", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#paw");
  await p.evaluate(() => {
    window.__copiedMood = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedMood.push(text); } },
    });
  });

  const panel = p.getByRole("region", { name: "和桌宠互动" });
  const copyBtn = panel.getByRole("button", { name: "复制当前心情" });
  await copyBtn.click();
  await copyBtn.getByText("已复制").waitFor();
  const copied = await p.evaluate(() => window.__copiedMood[0]);
  assert.match(copied, /^.+\s·\s.+（快乐 \d+% · 活力 \d+% · 好感 \d+%）\n「.+」$/);
  if (process.env.AERI_P41A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p41a-mood-copy-day.png" });
  }

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  await panel.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P41A_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p41a-mood-copy-night-390.png" });
  }
});

test("profile offers one-click canonical pet name fill and accessible preset avatars", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#user");

  const faces = p.getByRole("group", { name: "选择预设头像" });
  await faces.waitFor();
  assert.ok((await faces.getByRole("button").count()) >= 6);

  const nameInput = p.getByLabel("桌宠昵称");
  const fillBtn = p.getByRole("button", { name: "使用当前伙伴默认称呼" });
  await fillBtn.waitFor();
  assert.equal(await fillBtn.innerText(), "用「小边牧」");
  await fillBtn.scrollIntoViewIfNeeded();
  if (process.env.AERI_P41B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p41b-profile-name-day.png" });
  }

  await fillBtn.click();
  assert.equal(await nameInput.inputValue(), "小边牧");
  assert.equal(await fillBtn.count(), 0);

  // Switch active pet to cat and verify the button offers 用「橘子猫」 cleanly at 390px night.
  await p.evaluate(async () => {
    const { useProfileStore } = await import("/src/stores/useProfileStore.ts");
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useProfileStore.getState().updateProfile({ petAvatar: "cat" });
    useSettingsStore.getState().update({ night: true });
  });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("html[data-night=true]").waitFor();
  await fillBtn.waitFor();
  assert.equal(await fillBtn.innerText(), "用「橘子猫」");
  await fillBtn.scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P41B_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p41b-profile-name-night-390.png" });
  }
});

test("voice page shows live audio summary, updates on presets and copies profile offline", async (t) => {
  const { p } = await studio(t);
  await p.setViewportSize({ width: 1080, height: 860 });
  await p.goto(origin + "/#sound");
  await p.evaluate(() => {
    window.__copiedAudio = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copiedAudio.push(text); } },
    });
  });

  await p.getByText(/当前：音效 35% · 环境 关闭 · 朗读/).waitFor();
  const copyBtn = p.getByRole("button", { name: "复制当前声音配置" });
  await copyBtn.click();
  await copyBtn.getByText("已复制").waitFor();
  assert.match(await p.evaluate(() => window.__copiedAudio[0]), /^Aeri 声音配置（温柔陪伴）：音效 35% · 环境 关闭 · 朗读 /);
  if (process.env.AERI_P41C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p41c-voice-summary-day.png" });
  }

  await p.getByRole("button", { name: "专注沉浸" }).click();
  await p.getByText(/当前：音效 关闭 · 环境 跟随季节\(.+\) 28%（仅专注） · 朗读 关闭/).waitFor();

  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => {
    const { useSettingsStore } = await import("/src/stores/useSettingsStore.ts");
    useSettingsStore.getState().update({ night: true });
  });
  await p.locator("html[data-night=true]").waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.AERI_P41C_SHOTS === "1") {
    await p.screenshot({ animations: "disabled", path: "tmp/p41c-voice-summary-night-390.png" });
  }
});
