// Offline production-bundle review. Real webviews are represented by iframes;
// only host geometry, Tauri events and the desktop behind them are simulated.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { PNG } from "pngjs";

mkdirSync("tmp", { recursive: true });
const origin = "https://aeri.invalid";
const browser = await (process.env.AERI_BROWSER === "webkit" ? webkit : chromium).launch({ headless: true });
const errors = [];
const capture = process.env.AERI_BROWSER !== "webkit";
const scale = 3;
async function open(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, serviceWorkers:"block" });
  page.setDefaultTimeout(5000);
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/stage") return route.fulfill({contentType:"text/html",body:"<!doctype html><body></body>"});
    return route.fulfill({path:"dist"+(url.pathname === "/" ? "/index.html" : url.pathname)});
  });
  return page;
}

async function settings(night) {
  const page = await open(night ? 390 : 940, 730);
  await page.addInitScript(night => localStorage.setItem("aeri_preferences",
    JSON.stringify({version:0,state:{night}})), night);
  await page.goto(origin + "/#paw");
  const toggle = page.getByRole("switch",{name:"多宠同屏"});
  assert.equal(await toggle.isChecked(),false);
  await toggle.click();
  const pills = page.getByRole("group",{name:"同伴点选"});
  assert.equal(await pills.getByRole("button",{pressed:true}).count(),4);
  assert.equal(await pills.getByRole("button",{name:"全员出场"}).isDisabled(),true);
  assert.equal(await pills.getByRole("button",{name:"暂回小屋"}).isEnabled(),true);
  const cat = pills.getByRole("button",{name:"橘子猫"});
  await cat.click();
  await pills.getByText("已出场 4 / 5").waitFor();
  if (!night) await cat.click();
  await page.getByRole("heading",{name:"桌面互动"}).evaluate(el=>{
    const main = el.closest("main");
    main.scrollTop += el.getBoundingClientRect().top - main.getBoundingClientRect().top - 22;
  });
  assert.ok(await pills.evaluate(el=> el.scrollWidth <= el.clientWidth && el.closest("main").scrollWidth <= el.closest("main").clientWidth));
  await page.waitForTimeout(300);
  const image = PNG.sync.read(await page.screenshot());
  await page.close();
  return image;
}

async function compare() {
  const day = await settings(false), night = await settings(true);
  const combined = new PNG({width:day.width+night.width+16*scale,height:day.height});
  combined.data.fill(255);
  PNG.bitblt(day,combined,0,0,day.width,day.height,0,0);
  PNG.bitblt(night,combined,0,0,night.width,night.height,day.width+16*scale,0);
  if (capture) writeFileSync("tmp/flock-settings.png",PNG.sync.write(combined));
  console.log("✓ switches, selection, desktop and narrow settings");
}

function bridge({poses,ledges,night}) {
  if (window === top) {
    localStorage.setItem("aeri_introduced","1");
    localStorage.setItem("aeri_preferences",JSON.stringify({version:0,state:{
      multiPet:true,night,frequency:ledges.length?"off":"rare",cursorReaction:false,proactive:false,
      petsAtHome:["cat","chick","bunny","panda"].filter(id=>!poses[id]),
    }}));
    window.bus = {};
    window.sent = {};
    window.commands = [];
    return;
  }
  const id = window.name;
  const label = id === "puppy" ? "main" : id === "settings" ? "settings" : "companion-"+id;
  const [x,y] = id === "settings" ? [130,220] : poses[id];
  const main = label === "main";
  const rect = {x:x-(main?130:74),y:y-(main?220:110),width:main?260:148,height:main?280:148,scaleFactor:2};
  const place = () => Object.assign(frameElement.style,{left:rect.x+"px",top:rect.y+"px"});
  place();
  Math.random = ()=>0.45;
  window.isTauri=true;
  const callbacks = [];
  const handlers = top.bus[label] = {};
  top.sent[label]=[];
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener(){}};
  window.__TAURI_INTERNALS__={
    metadata:{currentWindow:{label}},
    transformCallback:fn=>callbacks.push(fn)-1,
    invoke:async (cmd,args)=>{
      if (cmd==="plugin:event|listen") {
        handlers[args.event]=callbacks[args.handler];
        return args.handler;
      }
      if (cmd==="plugin:event|emit_to" || cmd==="plugin:event|emit") {
        const {target,event,payload} = args;
        if (event.startsWith("flock-")) top.sent[label].push(Date.now());
        for (const [to,bus] of Object.entries(top.bus)) {
          if (!target || target.label===to) bus[event]?.({payload:structuredClone(payload)});
        }
        return;
      }
      if (cmd==="get_hardware_status") return {connected:false};
      if (cmd==="sync_companion_windows") top.commands.push(args);
      if (cmd==="sync_tray_state") top.trayState=args;
      if (cmd==="get_desktop_scene") return {
        petRect:{...rect},workArea:{left:0,right:top.innerWidth,top:0,bottom:top.innerHeight},
        cursor:null,ledges:args.includeLedges ? ledges : [],
      };
      if (cmd==="move_pet_window" || cmd==="move_companion_window") {
        Object.assign(rect,args);
        place();
      }
    },
  };
}

async function stage(poses,edges=[],night=false) {
  const page = await open(900,408);
  const ledges=edges.map(([left,top,width],i)=>({id:i+1,left,right:left+width,top,bottom:500}));
  const time = "2026-09-20T"+(night?"22":"10")+":00:";
  await page.clock.install({time:new Date(time+"00")});
  await page.clock.pauseAt(new Date(time+"01"));
  await page.addInitScript(bridge,{poses,ledges,night});
  await page.goto(origin+"/stage");
  const wall=readFileSync("src/assets/studio/"+(night?"night":"day")+".png").toString("base64");
  await page.addStyleTag({content:`
    :root{color-scheme:${night?"dark":"light"}}
    body{margin:0;overflow:hidden}
    body:before{content:"";position:fixed;inset:0;background:url(data:image/png;base64,${wall}) center/cover;image-rendering:pixelated}
    section{position:absolute;bottom:0;box-shadow:0 8px 32px #23244140;border-radius:12px 12px 0 0;
      background:${night?"#24243b":"#fffefd"}}
    header{height:31px;border-radius:12px 12px 0 0;background:${night?"#373954":"#eeedf7"};
      border-bottom:1px solid #79759433}
    header:before{content:"";display:block;position:relative;top:11px;left:12px;width:9px;height:9px;
      border-radius:100%;background:#ff736e;box-shadow:15px 0 #ffbf53,30px 0 #5fcc8f}
    iframe{position:absolute;border:none;background:transparent}
  `});
  await page.evaluate(({edges,poses,origin})=>{
    for (const [left,top,width] of edges) {
      const panel=document.createElement("section");
      panel.innerHTML="<header></header>";
      Object.assign(panel.style,{left:left+"px",top:top+"px",width:width+"px"});
      document.body.append(panel);
    }
    for (const id of Object.keys(poses)) {
      const frame=document.createElement("iframe");
      frame.name=id;
      frame.width=id==="puppy"?260:148;
      frame.height=id==="puppy"?280:148;
      frame.src=origin+(id==="puppy"?"/":"/?window=companion&pet="+id);
      document.body.append(frame);
    }
  },{edges,poses,origin});
  for (const name of Object.keys(poses)) await page.frameLocator('[name="'+name+'"]').locator("canvas").waitFor();
  await page.clock.runFor(350);
  assert.equal(await page.evaluate(()=>commands.at(-1).pets.length),Object.keys(poses).length-1);
  return page;
}

const inspect = page => page.evaluate(()=>Object.fromEntries(Array.from(document.querySelectorAll("iframe"),f=>{
  const doc=f.contentDocument,body=doc.querySelector(".pet-body"),r=body.getBoundingClientRect();
  return [f.name,{action:doc.querySelector("canvas").dataset.action,pose:body.dataset.pose,
    x:Math.round(f.offsetLeft+r.x+r.width/2),y:Math.round(f.offsetTop+r.bottom),
    hearts:doc.querySelectorAll(".flock-heart").length}];
})));

async function sit(page, ids) {
  for (const id of ids) {
    const {x,y}=(await inspect(page))[id];
    await page.locator('[name="'+id+'"]').evaluate(el=>el.style.zIndex="2");
    await page.mouse.move(x,y-32);
    await page.mouse.down();
    await page.mouse.move(x,y-20);
    await page.clock.runFor(300);
    await page.mouse.up();
    await page.mouse.move(1,1);
    await page.locator('[name="'+id+'"]').evaluate(el=>el.style.zIndex="");
  }
  for (let i=0;i<20;i++) await page.clock.runFor(100);
}

async function save(page,name) {
  if (capture) await page.screenshot({path:"tmp/flock-"+name+".png"});
  assert.ok(await page.evaluate(()=>Object.values(sent).every(times=>times.every((t,i)=>!i||t-times[i-1]>=100))));
  const events = await page.evaluate(()=>Object.values(sent).flat().sort((a,b)=>a-b));
  assert.ok(events.every((t,i)=>i<10 || t-events[i-10]>=1000),"aggregate sync exceeds 10 Hz");
  console.log("✓",name);
}

try {
  await compare();
  const day = await stage({puppy:[138,289],chick:[275,289],cat:[615,289],bunny:[684,289]});
  for (let i=0;i<16;i++) await day.clock.runFor(100);
  const d=await inspect(day);
  assert.equal(d.puppy.action,"walk",JSON.stringify(d));
  assert.ok(d.chick.x-d.puppy.x>=44);
  assert.equal(d.cat.action,"wag_tail");
  assert.equal(d.bunny.x-d.cat.x,72);
  assert.equal(d.cat.hearts+d.bunny.hearts,1);
  await save(day,"chase-play");
  await day.evaluate(()=>bus.main["pet-touch"]({payload:{avatar:"puppy",minutes:25}}));
  await day.clock.runFor(400);
  assert.ok(Object.values(await inspect(day)).every(p=>p.action==="idle" && !p.hearts));
  await day.close();
  console.log("✓ focus interrupts both pairs");

  const night=await stage({puppy:[244,254],cat:[360,254],chick:[462,254],bunny:[603,304],panda:[723,304]},
    [[68,254,449],[459,304,396]],true);
  await sit(night,["puppy","cat","bunny","panda","chick"]);
  await night.evaluate(()=>{
    const prefs=JSON.parse(localStorage.aeri_preferences);
    prefs.state.frequency="normal";
    localStorage.setItem("aeri_preferences",JSON.stringify(prefs));
  });
  // Playwright advances each iframe clock separately. Interleave ticks so that
  // no host can pass its peers' heartbeat expiry before they get their turn.
  for (let i=0;i<52;i++) await night.clock.runFor(100);
  const n=await inspect(night);
  assert.equal(Object.values(n).filter(p=>p.action==="sleep").length,4,JSON.stringify(n));
  assert.equal(n.chick.pose,"perch_sit",JSON.stringify(n));
  assert.equal(n.cat.x-n.puppy.x,50);
  await save(night,"snuggle-night");
  await night.close();

  const all=await stage({puppy:[155,242],cat:[371,242],panda:[569,310],bunny:[763,310],chick:[456,392]},
    [[28,242,396],[500,310,359]]);
  await sit(all,["puppy","cat","panda","bunny"]);
  const a=await inspect(all);
  assert.equal(Object.values(a).filter(p=>p.pose==="perch_sit").length,4,JSON.stringify(a));
  await save(all,"five-all");
  const cat=all.frame({name:"cat"});
  assert.equal(await cat.locator(".toolbar,input").count(),0);
  await all.mouse.click(a.cat.x,a.cat.y-35);
  await all.clock.runFor(160);
  assert.equal((await inspect(all)).cat.action,"wag_tail");
  assert.equal(await all.evaluate(()=>JSON.parse(localStorage.aeri_growth_v1_cat).counts.pat),1);
  assert.equal(await all.evaluate(()=>localStorage.aeri_growth_v1_puppy),undefined);
  assert.equal(await all.evaluate(()=>JSON.parse(localStorage.aeri_growth_v1_cat).wish),undefined);
  await cat.getByRole("button",{name:"送回小屋"}).click();
  await all.clock.runFor(300);
  assert.equal(await all.evaluate(()=>commands.at(-1).pets.includes("cat")),false);
  assert.equal(await cat.locator("canvas").count(),0);
  console.log("✓ independent pat, no toolbar, send home and stop");
  await all.evaluate(()=>localStorage.setItem("aeri_user_profile",JSON.stringify({version:0,state:{petAvatar:"panda"}})));
  await all.clock.runFor(500);
  assert.deepEqual(await all.evaluate(()=>commands.at(-1).pets),["puppy","bunny","chick"]);
  assert.equal(await all.frame({name:"panda"}).locator("canvas").count(),0);
  assert.equal(await all.frame({name:"puppy"}).locator("canvas").getAttribute("data-pet"),"panda");
  await all.evaluate(()=>{
    const prefs=JSON.parse(localStorage.aeri_preferences);
    prefs.state.multiPet=false;
    localStorage.setItem("aeri_preferences",JSON.stringify(prefs));
  });
  await all.clock.runFor(400);
  assert.deepEqual(await all.evaluate(()=>commands.at(-1).pets),[]);
  const counts = await all.evaluate(()=>sent);
  await all.clock.runFor(1200);
  assert.deepEqual(await all.evaluate(()=>sent),counts);
  console.log("✓ lead switch, multi-pet off and no residual sync");
  assert.deepEqual(await all.evaluate(()=>trayState),
    {pet:"panda",visible:true,multiPet:false,focusActive:false,ambientOn:false});
  // Let React finish the lazy settings import before stepping all clocks together.
  await all.clock.resume();
  await all.evaluate(()=>{
    const frame=document.createElement("iframe");
    frame.name="settings";
    frame.width=900;
    frame.height=408;
    frame.src="/#paw";
    document.body.append(frame);
  });
  const settings=all.frameLocator('[name="settings"]');
  const toggle=settings.getByRole("switch",{name:"多宠同屏"});
  await toggle.waitFor();
  await all.clock.pauseAt(await all.evaluate(()=>Date.now()+500));
  assert.equal(await toggle.isChecked(),false);
  const tray=async (...actions)=>{
    await all.evaluate(keys=>keys.forEach(payload=>bus.main["tray-action"]({payload})),actions);
    await all.clock.runFor(350);
    return all.evaluate(()=>({menu:trayState,windows:commands.at(-1)}));
  };
  let state=await tray("visibility","multi","pet-bunny","focus");
  assert.deepEqual(state.menu,{pet:"bunny",visible:false,multiPet:true,focusActive:true,ambientOn:false});
  assert.deepEqual(state.windows.pets,[]);
  assert.equal(state.windows.visible,false);
  assert.equal(await all.evaluate(()=>JSON.parse(localStorage.aeri_focus_v1).minutes),25);
  assert.equal(await toggle.isChecked(),true);
  await settings.getByRole("button",{name:"结束专注"}).waitFor();
  for(const frame of all.frames().slice(1)) {
    if(frame.name()!=="settings") assert.equal(await frame.locator("canvas").count(),0,frame.name());
  }
  state=await tray("visibility");
  assert.equal(state.windows.visible,true);
  assert.deepEqual(state.windows.pets,["puppy","panda","chick"]);
  assert.equal(await all.frame({name:"bunny"}).locator("canvas").count(),0);
  assert.equal(await all.frame({name:"puppy"}).locator("canvas").getAttribute("data-pet"),"bunny");
  assert.equal((await tray("focus")).menu.focusActive,false);
  assert.equal(await all.evaluate(()=>localStorage.getItem("aeri_focus_v1")),null);
  assert.equal((await tray("focus","pet-panda")).menu.focusActive,false);
  console.log("✓ tray hide, switch while hidden, recall and focus");
  await toggle.evaluate(el=>el.click());
  await all.clock.runFor(350);
  assert.equal(await all.evaluate(()=>trayState.multiPet),false);
  assert.deepEqual(await all.evaluate(()=>commands.at(-1).pets),[]);
  await settings.getByRole("button",{name:"元气满屋"}).evaluate(el=>el.click());
  await all.clock.runFor(350);
  assert.equal(await all.evaluate(()=>trayState.multiPet),true);
  assert.deepEqual(await all.evaluate(()=>commands.at(-1).pets),["puppy","bunny","chick"]);
  await settings.getByRole("button",{name:"撤销模式"}).evaluate(el=>el.click());
  await all.clock.runFor(350);
  assert.equal(await all.evaluate(()=>trayState.multiPet),false);
  assert.deepEqual(await all.evaluate(()=>commands.at(-1).pets),[]);
  console.log("✓ desktop preset and undo sync the tray and preserve the guest list");
  await tray("visibility","focus");
  await all.frame({name:"puppy"}).goto(origin+"/");
  await all.clock.runFor(350);
  assert.deepEqual(await all.evaluate(()=>trayState),
    {pet:"panda",visible:false,multiPet:false,focusActive:true,ambientOn:false});
  assert.equal((await tray("visibility","focus")).menu.focusActive,false);
  console.log("✓ settings update the tray and a reload preserves hidden focus");
  const main=all.frame({name:"puppy"});
  const plays=()=>all.evaluate(()=>JSON.parse(localStorage.aeri_growth_v1_panda ?? "{}").counts?.play ?? 0);
  const before=await plays();
  await tray("visibility","play");
  await tray("visibility","focus","play");
  assert.equal(await plays(),before);
  await tray("focus","play");
  assert.equal(await plays(),before+1);
  assert.equal(await main.locator("[data-desktop-toy]").count(),1);
  console.log("✓ tray play tosses once and ignores hidden or focused clicks");
  await all.frame({name:"settings"}).evaluate(()=>{location.hash="sound";});
  const mode=settings.getByLabel("声景",{exact:true});
  await mode.waitFor();
  assert.equal((await tray("ambient")).menu.ambientOn,true);
  assert.equal(await mode.inputValue(),"auto");
  await mode.selectOption("rain");
  await all.clock.runFor(350);
  assert.equal((await tray("ambient")).menu.ambientOn,false);
  assert.equal(await mode.inputValue(),"off");
  assert.equal((await tray("ambient")).menu.ambientOn,true);
  assert.equal(await mode.inputValue(),"rain");
  await mode.selectOption("off");
  await all.clock.runFor(350);
  assert.equal(await all.evaluate(()=>trayState.ambientOn),false);
  console.log("✓ tray recalls the selected soundscape and follows Settings");
  await all.frame({name:"settings"}).evaluate(()=>{location.hash="water";});
  await settings.getByText(/今日饮水/).waitFor();
  await tray(...Array(9).fill("drink"));
  assert.equal(await settings.getByText(/今日饮水/).locator("strong").innerText(),"9");
  const journal=await all.evaluate(()=>JSON.parse(localStorage.aeri_water_v1));
  assert.equal(journal.history[journal.day],9);
  assert.equal(journal.bonus,6);
  console.log("✓ tray drinks credit the daily goal once");
  await all.close();
  assert.deepEqual(errors,[]);
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
