import { create } from "zustand";
import type { DrinkWaterConfig, DrinkWaterState } from "../systems/water/types";
import { evaluateDistance, evaluateVibrationWithCup } from "../systems/water/engine";
import {
  allowHealth, checkIn, rollJournal, todayKey, undoDrink, validJournal, waterDefaults, waterKey, type Health, type Journal,
} from "../systems/water/journal";
import { companion } from "../systems/companion/growth";
import { recordEntry } from "../systems/companion/presence";
import { usePetStore } from "./usePetStore";
import { useProfileStore } from "./useProfileStore";
import { saveDiary, usePresenceStore } from "./usePresenceStore";
import { useChatStore } from "./useChatStore";
import { playSfx } from "./useAudioStore";
import { useHardwareStore } from "./useHardwareStore";
import { LedMode, BeepPattern } from "../systems/hardware/types";
import { chatBusy } from "../tauri/motion";

interface WaterStore extends DrinkWaterState {
  journal: Journal;
  error: boolean;
  updateDistance: (distanceCm: number) => void;
  handleVibrationImpact: () => boolean;
  record: (action: Health | number, sound?: (cue: "pat" | "play") => void, source?: "preset") => void;
  undoDrink: (day?: string) => boolean;
  tickWater: (dtMs: number) => void;
  setConfig: (cfg: DrinkWaterConfig) => void;
  dismissReminder: (kind: Health) => void;
}

function write(journal: Journal) {
  if (!validJournal(journal)) throw Error("Invalid water journal");
  localStorage.setItem(waterKey, JSON.stringify(journal));
}

function read(persistRollover = false, at = Date.now()) {
  const raw = localStorage.getItem(waterKey);
  const journal = raw === null ? undefined : JSON.parse(raw);
  if (journal !== undefined && !validJournal(journal)) throw Error("Invalid water journal");
  const current = rollJournal(journal, at);
  if (persistRollover && current !== journal) write(current);
  return current;
}

function load(persistRollover = false) {
  try {
    return { journal: read(persistRollover), error: false };
  } catch {
    return { journal: rollJournal(), error: true };
  }
}

export function syncWater(key: string | null, persistRollover = false) {
  if (key !== null && key !== waterKey) return;
  const next = load(persistRollover);
  const prev = useWaterStore.getState().journal;
  const { day, history, stretchToday } = next.journal;
  const drank = prev.day === day && (history[day] ?? 0) > (prev.history[day] ?? 0);
  const stretched = prev.day === day && prev.stretchToday !== stretchToday;
  useWaterStore.setState({
    ...next,
    ...(!key || drank ? { secondsSinceLastDrink: 0 } : {}),
    ...(!key || stretched ? { secondsSinceStretch: 0 } : {}),
  });
}

export function dueReminder(s: WaterStore): Health | undefined {
  if (s.enabled && s.secondsSinceLastDrink >= s.intervalSeconds) return "drink";
  if (s.stretchEnabled && s.secondsSinceStretch >= s.stretchIntervalSeconds) return "stretch";
}

export const useWaterStore = create<WaterStore>((set, get) => ({
  ...waterDefaults,
  ...load(),
  currentDistance: null,
  filteredDistance: null,
  cupPresent: true,
  wasDrinking: false,
  lastDrinkTime: Date.now(),
  secondsSinceLastDrink: 0,
  secondsSinceStretch: 0,
  historySamples: [],

  updateDistance: (distanceCm) => {
    if (!get().enabled) return;
    const { nextState, drankWater } = evaluateDistance(get(), distanceCm);
    set(nextState);
    if (drankWater) get().record("drink");
  },

  handleVibrationImpact: () => {
    if (!get().enabled) return false;
    const { nextState, drankWater } = evaluateVibrationWithCup(get());
    if (drankWater) {
      // Placement can precede the median window catching up with the cup.
      set({ ...nextState, historySamples: [] });
      get().record("drink");
    }
    return drankWater;
  },

  record: (action, sound = playSfx, source) => {
    const at = Date.now();
    let journal: Journal;
    let previous: Journal;
    try {
      previous = read(false, at);
      // Lowering a preset goal must never award stars or add a day to the history.
      journal = source === "preset" && typeof action === "number"
        ? { ...previous, dailyGoal: action }
        : checkIn(previous, action, at);
      write(journal);
    } catch {
      set({ error: true });
      return;
    }
    set({ journal, error: false });
    const pet = companion(useProfileStore.getState().petAvatar);
    if (pet && journal.bonus > previous.bonus) {
      saveDiary(pet, (d) => recordEntry(d, action === "stretch"
        ? { at, kind: "stretch" }
        : { at, kind: "water", cups: journal.dailyGoal }));
    }
    if (typeof action === "number") return;
    get().dismissReminder(action);
    if (action === "drink") set({ lastDrinkTime: at, wasDrinking: false });

    const p = usePetStore.getState();
    const chat = useChatStore.getState();
    const busy = chatBusy() || chat.showInput || chat.isStreaming || !!chat.currentReply;
    if (!allowHealth(p.currentState, !!usePresenceStore.getState().focus, busy, false)) return;
    p.emitEmotionEvent({ type: "user_interaction" });
    p.playAnimation(action === "drink" ? "happy" : "stretch");
    sound(action === "drink" ? "pat" : "play");
    if (action === "drink") {
      const hw = useHardwareStore.getState();
      void hw.setLedMode(LedMode.HAPPY).catch(() => {});
      void hw.playBeepPattern(BeepPattern.HAPPY).catch(() => {});
    }
  },

  undoDrink: (day = todayKey()) => {
    const at = Date.now();
    try {
      const previous = read(false, at);
      if (previous.day !== day) return false;
      const journal = undoDrink(previous, at);
      if (journal === previous) return false;
      write(journal);
      set({ journal, error: false });
      return true;
    } catch {
      set({ error: true });
      return false;
    }
  },

  tickWater: (dtMs) => {
    const s = get();
    if (s.journal.day !== todayKey()) syncWater(waterKey, true);
    if (!s.enabled && !s.stretchEnabled) return;
    set((current) => ({
      secondsSinceLastDrink: s.enabled ? current.secondsSinceLastDrink + dtMs / 1000 : 0,
      secondsSinceStretch: s.stretchEnabled ? current.secondsSinceStretch + dtMs / 1000 : 0,
    }));
  },

  setConfig: (cfg) => {
    const prev = get();
    set({
      ...cfg,
      ...(cfg.baselineDistance !== prev.baselineDistance || cfg.enabled !== prev.enabled
        ? { cupPresent: true, wasDrinking: false, historySamples: [] } : {}),
      ...(cfg.enabled !== prev.enabled || cfg.intervalSeconds !== prev.intervalSeconds
        ? { secondsSinceLastDrink: 0 } : {}),
      ...(cfg.stretchEnabled !== prev.stretchEnabled || cfg.stretchIntervalSeconds !== prev.stretchIntervalSeconds
        ? { secondsSinceStretch: 0 } : {}),
    });
  },

  // If the two schedules coincide, leave at least a minute between notes.
  dismissReminder: (kind) => set((s) => ({
    secondsSinceLastDrink: kind === "drink" ? 0 : Math.min(s.secondsSinceLastDrink, s.intervalSeconds - 60),
    secondsSinceStretch: kind === "stretch" ? 0 : Math.min(s.secondsSinceStretch, s.stretchIntervalSeconds - 60),
  })),
}));
