import { playSfx } from "../stores/useAudioStore";
import { invoke } from "@tauri-apps/api/core";
import { emit, emitTo, listen } from "@tauri-apps/api/event";
import { useProfileStore } from "../stores/useProfileStore";
import { useSettingsStore } from "../stores/useSettingsStore";
import { usePresenceStore } from "../stores/usePresenceStore";
import { pets, type Pet } from "../systems/animation/animations";
import { advanceFlock, emptyFlock, includesPet, roster, samplePair,
  type Member, type Pair } from "../systems/ecosystem/flock";
import { desktop, role } from "./windows";

const query = new URLSearchParams(location.search);
export const guest = pets.find(id => desktop ? role === "companion-" + id :
  role === "companion" && query.get("pet") === id);

export function sendHome(id: Pet) {
  const { update, petsAtHome } = useSettingsStore.getState();
  if (!petsAtHome.includes(id)) update({ petsAtHome: [...petsAtHome, id] });
}

type Packet = { report: Pet; members: Member[]; pairs: Pair[]; focus: boolean; at: number };
let guestQuiet = desktop;
export const quietGuest = () => guestQuiet;
let pending = Promise.resolve();

// Serialize native changes even when several pills are toggled during webview startup.
function sync(mainPet: string, ids: Pet[]) {
  pending = pending.then(() => invoke<void>("sync_companion_windows", { mainPet, pets: ids })).catch(console.error);
}

export function connectFlock(read: () => Member | undefined, reduce: MediaQueryList) {
  let state = emptyFlock();
  let packet: Packet | undefined;
  let ids: Pet[] = [];
  let main = "";
  let timer: number | undefined;
  let listeners: Promise<() => void>[] = [];
  const reports = new Map<Pet, { member: Member; at: number }>();
  let turn = 0;
  let nextMeeting = 0;

  function publish() {
    const now = Date.now();
    const self = read();
    if (!self || !ids.length) return;
    const members: Member[] = main === "custom" ? [] : [self];
    for (const id of ids) {
      const entry = reports.get(id);
      if (entry && now - entry.at < 2500) members.push(entry.member);
    }
    const { frequency, night, roam } = useSettingsStore.getState();
    const focus = !!usePresenceStore.getState().focus;
    const muted = focus || reduce.matches || frequency === "off" || !roam;
    if (state.pairs.length || (now >= nextMeeting && members.length === ids.length + Number(main !== "custom"))) {
      const hour = new Date(now).getHours();
      state = advanceFlock(state, members, now, night || hour >= 18 || hour < 6, Math.random(), muted);
      if (state.pairs.some((pair) => pair.start === now && pair.kind !== "snuggle")) playSfx("flock");
      nextMeeting = now + (frequency === "often" ? 1200 : frequency === "rare" ? 9000 : 3500);
    }
    // One plan and at most one rotating response per 250ms across all windows.
    packet = { report: ids[turn++ % ids.length], members, pairs: state.pairs, focus, at: now };
    void emit("flock-plan", packet).catch(console.error);
  }

  function stop() {
    clearInterval(timer);
    for (const off of listeners) void off.then(f => f());
    listeners = [];
    reports.clear();
    state = emptyFlock();
    packet = undefined;
  }

  function configure() {
    const { multiPet, petsAtHome } = useSettingsStore.getState();
    const avatar = useProfileStore.getState().petAvatar;
    const next = roster(avatar, multiPet, petsAtHome);
    if (main === avatar && ids.join() === next.join()) return;
    const active = ids.length > 0;
    if (main !== avatar) {
      state = emptyFlock();
      packet = undefined;
    }
    main = avatar;
    ids = next;
    if (!active && !ids.length) return;
    sync(main, ids);
    if (!ids.length) return stop();
    for (const id of reports.keys()) if (!ids.includes(id)) reports.delete(id);
    if (active) return;
    listeners = [
      listen<Member>("flock-member", ({ payload }) => {
        if (ids.includes(payload.id)) reports.set(payload.id, { member: payload, at: Date.now() });
      }),
      listen<Pet>("flock-home", ({ payload }) => { if (ids.includes(payload)) sendHome(payload); }),
    ];
    timer = window.setInterval(publish, 250);
  }

  let cleanup: (() => void)[] = [];
  if (guest) {
    ids = [guest];
    listeners.push(listen<Packet>("flock-plan", ({ payload }) => {
      if (packet && packet.at >= payload.at) return;
      packet = payload;
      guestQuiet = payload.focus || payload.pairs.some((p) => p.kind === "snuggle" && includesPet(p, guest));
      if (payload.report !== guest) return;
      const member = read();
      if (member) void emitTo("main", "flock-member", member).catch(console.error);
    }));
  } else {
    configure();
    cleanup = [useSettingsStore.subscribe(configure), useProfileStore.subscribe(configure)];
  }
  return {
    get active() { return !!ids.length; },
    get focused() { return !!packet?.focus; },
    step(id: Pet) {
      if (!packet || packet.focus || reduce.matches || Date.now() - packet.at > 1200) return;
      const pair = packet.pairs.find(p => includesPet(p, id));
      return pair && samplePair(pair, id, Date.now());
    },
    stop() { stop(); cleanup.forEach(f => f()); },
  };
}
