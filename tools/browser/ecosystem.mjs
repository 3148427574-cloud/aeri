// Run after npm run build. Only the native bridge and the desktop behind Aeri
// are simulated. All pet and settings captures come from the production bundle.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { pets } from "../../src/systems/animation/animations.ts";
import { species } from "../../src/systems/companion/growth.ts";
import { leapArc, sampleLeap } from "../../src/systems/ecosystem/perch.ts";

mkdirSync("tmp", { recursive: true });
const browser = await (process.env.AERI_BROWSER === "webkit" ? webkit : chromium).launch({ headless: true });
const origin = "https://aeri.invalid";
const errors = [];
const png = (data) => "data:image/png;base64," + data.toString("base64");
const shot = async (page, clip) => png(await page.screenshot({ clip, omitBackground: true }));
const wall = (phase) => png(readFileSync("src/assets/studio/" + phase + ".png"));

async function open(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: "block" });
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin ? route.fulfill({path:"dist" + (url.pathname === "/" ? "/index.html" : url.pathname)}) : route.abort();
  });
  page.setDefaultTimeout(4000);
  return page;
}

const from = { x: 324, y: 400 };
const to = { x: 616, y: 362 };
async function petPage(pet, cursor, roll = 0.1) {
  const page = await open(260, 280);
  await page.clock.install({ time: new Date("2026-09-20T10:00:00") });
  await page.clock.pauseAt(new Date("2026-09-20T10:00:01"));
  await page.addInitScript(({pet, cursor, roll, from, to}) => {
    Math.random = () => roll;
    localStorage.setItem("aeri_introduced", "1");
    const put = (key,state) => localStorage.setItem(key, JSON.stringify({version:0,state}));
    put("aeri_preferences", { size: 150, frequency: "off", proactive: false });
    put("aeri_user_profile", {petAvatar:pet});
    window.isTauri = true;
    window.samples = [];
    window.scene = {
      petRect: {x:from.x-130, y:from.y-220, width:260, height:280,scaleFactor:2},
      cursor: cursor ? {x:from.x+cursor, y:from.y-54} : {x:0,y:0},
      ledges: [
        {id:1, left:0, right:from.x+16, top:from.y, bottom:700},
        {id:2, left:to.x-16, right:980, top:to.y, bottom:700},
      ],
      workArea:{left:0,top:25,right:1080,bottom:800},
    };
    const callbacks = [], events = {};
    window.send = (event,payload) => callbacks[events[event]]({payload});
    window.__TAURI_INTERNALS__ = {
      metadata: {currentWindow:{label:"main"}},
      transformCallback: fn => callbacks.push(fn)-1,
      invoke: async (cmd, args) => {
        if (cmd === "plugin:event|listen") return events[args.event] = args.handler;
        if (cmd === "get_hardware_status") return {connected:false};
        if (cmd === "get_desktop_scene") {
          window.samples.push(performance.now());
          return structuredClone(window.scene);
        }
        if (cmd === "move_pet_window") Object.assign(window.scene.petRect,args);
        if (cmd === "open_settings") window.opened = true;
      },
    };
  }, { pet, cursor, roll, from, to });
  await page.goto(origin);
  await page.clock.runFor(330);
  await page.waitForSelector("canvas");
  return page;
}

async function drag(page, dy) {
  await page.mouse.move(130,166);
  await page.mouse.down();
  await page.mouse.move(130,166+dy);
  await page.clock.runFor(80);
  assert.equal(await page.locator(".perch-guide").count(),1);
  assert.equal(await page.locator(".toolbar").evaluate(el => getComputedStyle(el).opacity), "0");
}

async function sit(page) {
  await drag(page, 12);
  await page.mouse.up();
  await page.mouse.move(4,4);
  await page.clock.runFor(1610);
  assert.equal(await page.locator(".perch-guide").count(),0);
  assert.equal(await page.locator(".pet-body").getAttribute("data-pose"), "perch_sit");
  assert.equal(await page.evaluate(() => scene.petRect.y + document.querySelector(".pet-body").getBoundingClientRect().bottom),from.y);
  assert.ok(await page.evaluate(() => samples.length >= 7 && samples.every((t,i) => !i || t-samples[i-1] >= 250)));
}

async function settings(night) {
  const page = await open(night ? 390 : 940, 650);
  await page.addInitScript((night) => localStorage.setItem("aeri_preferences",JSON.stringify({version:0,state:{night}})),night);
  await page.goto(origin + "/#paw");
  const switches = ["爬上应用窗口","鼠标靠近反应"].map(name => page.getByRole("switch",{name}));
  for (const button of switches) {
    assert.ok(await button.isChecked());
    await button.click();
    assert.ok(!await button.isChecked());
    await button.click();
    const hint = button.locator("../div/small");
    assert.ok(await hint.evaluate(el => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1), await hint.innerText());
  }
  await page.getByRole("heading",{name:"桌面互动"}).evaluate(el => {
    const main = el.closest("main");
    main.scrollTop += el.getBoundingClientRect().top - main.getBoundingClientRect().top - 16;
  });
  const image = await shot(page);
  await page.close();
  return image;
}

const css = `
* { box-sizing:border-box }
body { margin:0; font:500 15px -apple-system,"PingFang SC",sans-serif; color:#35334d; background:#e8e7fa }
section { position:relative; overflow:hidden; background: url(${wall("day")}) center 45%/cover; image-rendering:pixelated }
section.dark { background-image:url(${wall("night")}); color:#eeebff }
img { position:absolute; image-rendering:auto; }
.panel { position:absolute; background:#fcfcff; border-radius:14px 14px 0 0; box-shadow:0 4px 24px #24243d28; bottom:0; }
.panel::before { content:""; display:block; height:35px; border-bottom:1px solid #dedeea; background:#ebebf6; border-radius:14px 14px 0 0 }
.panel::after { content:""; position:absolute; width:9px; height:9px; border-radius:50%; background:#ff7469; box-shadow:15px 0 #f8ba51,30px 0 #66c994; left:15px; top:14px; }
.dark .panel { background:#28293d }
.dark .panel::before { background:#37394f; border-color:#47495f }
.label { position:absolute; bottom:14px; transform:translateX(-50%); white-space:nowrap }
h2 { position:absolute; top:20px; left:24px; margin:0; background:#ffffffde; font-weight:600; font-size:15px; padding:8px 16px; border-radius:10px; }
.dark h2 { background:#262741dc }
`;
const frame = (left,top,width) => `<div class="panel" style="left:${left}px;top:${top}px;width:${width}px"></div>`;
const label = (x,text) => `<div class="label" style="left:${x}px">${text}</div>`;
const sprite = (src,x,y) => `<img src="${src}" style="left:${x-100}px;top:${y-150}px;width:200px">`;
const pointer = (x,y) => `<svg style="position:absolute;left:${x}px;top:${y}px;filter:drop-shadow(1px 2px 2px #13112752)" width="28" height="32"><path fill="#252231" stroke="white" stroke-width="2" d="M2 2L23 18H14L19 28L14 30L9 20L2 26Z"/></svg>`;
const clip = {x:30,y:70,width:200,height:182};
async function save(name,width,height,html) {
  const page = await open(width,height);
  await page.setContent("<style>"+css+"</style>"+html);
  await page.screenshot({path:"tmp/eco-"+name+".png"});
  await page.close();
  console.log("✓",name);
}

try {
  const gestures = await petPage("puppy");
  await gestures.mouse.click(130,166,{button:"right"});
  assert.ok(await gestures.evaluate(()=>window.opened));
  await gestures.mouse.dblclick(130,166);
  await gestures.clock.runFor(260);
  assert.equal(await gestures.locator("canvas").getAttribute("data-action"),"wag_tail");
  assert.equal(await gestures.locator(".chat-input-overlay").count(),0);
  await gestures.mouse.move(130,166);
  await gestures.mouse.down();
  await gestures.mouse.move(134,166);
  await gestures.mouse.up();
  await gestures.clock.runFor(300);
  assert.equal(await gestures.locator(".chat-input-overlay").count(),1);
  await gestures.close();

  const quiet = await petPage("puppy");
  await quiet.evaluate(()=>window.send("pet-touch",{avatar:"puppy",minutes:25}));
  await drag(quiet,5);
  await quiet.mouse.up();
  await quiet.mouse.move(4,4);
  await quiet.clock.runFor(750);
  assert.equal(await quiet.evaluate(()=>scene.petRect.y+220),from.y);
  await quiet.evaluate((from)=>{ scene.ledges[0].top+=60; scene.cursor={x:from.x-50,y:from.y-54}; },from);
  await quiet.clock.runFor(1200);
  assert.equal(await quiet.evaluate(()=>scene.petRect.y+220),from.y);
  assert.equal(await quiet.locator("canvas").getAttribute("data-action"),"idle");
  await quiet.close();

  const reduced = await petPage("chick");
  await reduced.emulateMedia({reducedMotion:"reduce"});
  await reduced.evaluate((from)=>{scene.cursor={x:from.x-50,y:from.y-54}},from);
  await reduced.mouse.move(130,166);
  await reduced.mouse.down();
  await reduced.mouse.move(130,178);
  await reduced.clock.runFor(150);
  assert.equal(await reduced.locator(".perch-guide").count(),0);
  await reduced.mouse.up();
  await reduced.mouse.move(4,4);
  await reduced.clock.runFor(1000);
  assert.equal(await reduced.evaluate(()=>scene.petRect.y+220),from.y+12);
  assert.equal(await reduced.locator("canvas").getAttribute("data-action"),"idle");
  await reduced.close();
  console.log("✓ gestures, focus, reduced motion");

  const day = await settings(false), night = await settings(true);
  await save("settings",1346,650,`<img src="${day}" width="940"><img src="${night}" width="390" style="left:956px">`);
  const sitting = [];
  for (const pet of pets) {
    const page = await petPage(pet);
    await sit(page);
    sitting.push(await shot(page,clip));
    await page.close();
  }
  await save("perch-five",1080,560,["","dark"].map(theme => `
    <section class="${theme}" style="height:280px">
      ${frame(40,196,1000)}
      ${sitting.map((im,i) => sprite(im,140+200*i,196) + label(140+200*i,species[pets[i]])).join("")}
    </section>`).join(""));
  const leap = await petPage("puppy");
  await sit(leap);
  await leap.evaluate(() => window.send("pet-motion","walk"));
  await leap.clock.runFor(433);
  assert.equal(await leap.locator(".pet-body").getAttribute("data-pose"),"flight");
  const air = await shot(leap,clip);
  const mid = await leap.evaluate(() => ({x:scene.petRect.x+130,y:scene.petRect.y+220}));
  await leap.mouse.move(130,166);
  await leap.clock.runFor(350);
  assert.equal(await leap.evaluate(() => scene.petRect.x+130),mid.x);
  await leap.mouse.move(4,4);
  await leap.clock.runFor(800);
  assert.equal(await leap.evaluate(() => scene.petRect.y+220),to.y);
  await leap.evaluate(() => {scene.ledges[1].top += 40});
  await leap.clock.runFor(1000);
  assert.equal(await leap.evaluate(() => scene.petRect.y+220),to.y+40);
  await leap.evaluate(() => {scene.ledges=[]});
  await leap.clock.runFor(1200);
  assert.equal(await leap.evaluate(() => scene.petRect.y+document.querySelector(".pet-body").getBoundingClientRect().bottom),800);
  await leap.close();

  const held = await petPage("puppy");
  await drag(held,-18);
  const guide = await shot(held,clip);
  await held.close();
  const arc = leapArc(from,to);
  const dots = Array.from({length:21},(_,i)=>sampleLeap(arc,arc.duration*i/20,{left:0,right:1080,top:0,bottom:800}))
    .map(p => `<circle cx="${p.x-140}" cy="${p.y-120}" r="3" />`).join("");
  await save("leap-demo",1080,364,`
    <section style="height:364px;width:680px;float:left">
      <h2>跨窗跳跃 · ${arc.duration} ms</h2>
      ${frame(0,280,200)}${frame(460,242,220)}
      <svg width="680" height="364" style="position:absolute;fill:#fff9e5;filter:drop-shadow(0 1px 2px #43345199)">${dots}</svg>
      ${sprite(air,mid.x-140,mid.y-120)}${label(100,"起跳")}${label(570,"落脚")}
    </section>
    <section class="dark" style="height:364px">
      <h2>拖动靠近窗沿</h2>${frame(32,280,336)}
      ${sprite(guide,200,262)}${pointer(199,208)}${label(200,"松手吸附 · 相距 18 px")}
    </section>`);

  const reactions = [];
  for (const [pet,x,roll,action,caption] of [
    ["puppy",-110,0.7,"idle","外圈 · 转向"],
    ["puppy",62,0.2,"wag_tail","近圈 · 摇尾"],
    ["bunny",-68,0.2,"curious_look","近圈 · 张望"],
    ["chick",64,0.2,"bounce","近圈 · 轻跳"],
  ]) {
    const page = await petPage(pet,x,roll);
    await page.clock.runFor(Math.abs(x) > 68 ? 400 : 200);
    assert.equal(await page.locator("canvas").getAttribute("data-action"),action);
    assert.equal(await page.locator(".pet-body > div").evaluate(el=>el.style.transform), x < 0 ? "scaleX(-1)" : "scaleX(1)");
    reactions.push([await shot(page,clip),x,caption]);
    await page.close();
  }
  await save("cursor-demo",1120,314,`<section style="height:314px">${frame(24,228,1072)}
    ${reactions.map(([im,x,title],i) => {
      const cx = 165+264*i;
      return sprite(im,cx,228)+pointer(cx+x,174)+label(cx,title+" · "+Math.abs(x)+" px");
    }).join("")}</section>`);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
