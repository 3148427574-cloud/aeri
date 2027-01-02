import type { Pet } from "../animation/animations";
import { companions } from "./flock.ts";

export type BehaviorSnapshot = {
  roam: boolean;
  windowPerch: boolean;
  cursorReaction: boolean;
  multiPet: boolean;
  frequency: "often" | "normal" | "rare" | "off";
  growthNotes: boolean;
};

export const desktopPresets = [
  {
    id: "lively",
    title: "元气满屋",
    description: "多宠同屏漫游、爬窗并频繁互动，桌面热热闹闹",
    patch: { roam: true, windowPerch: true, cursorReaction: true, multiPet: true, frequency: "often", growthNotes: true },
  },
  {
    id: "gentle",
    title: "轻量相伴",
    description: "主宠独自漫游与轻度互动，保留成长纸条",
    patch: { roam: true, windowPerch: true, cursorReaction: true, multiPet: false, frequency: "normal", growthNotes: true },
  },
  {
    id: "quiet",
    title: "安静勿扰",
    description: "安静守在角落，不漫游、不弹纸条，专注无打扰",
    patch: { roam: false, windowPerch: false, cursorReaction: false, multiPet: false, frequency: "off", growthNotes: false },
  },
] as const satisfies readonly {
  id: string;
  title: string;
  description: string;
  patch: BehaviorSnapshot;
}[];

export type DesktopPresetId = typeof desktopPresets[number]["id"];

export function activeDesktopPreset(state: BehaviorSnapshot): DesktopPresetId | null {
  return desktopPresets.find(({ patch }) =>
    Object.entries(patch).every(([key, value]) => state[key as keyof BehaviorSnapshot] === value)
  )?.id ?? null;
}

const frequencyLabels = { often: "活泼", normal: "适中", rare: "安静", off: "关闭" };

function desktopLabels(state: BehaviorSnapshot, activePetsCount: number) {
  const id = activeDesktopPreset(state);
  const count = state.multiPet ? Math.min(5, Math.max(1, Math.trunc(activePetsCount) || 1)) : 1;
  return {
    preset: desktopPresets.find(preset => preset.id === id)?.title ?? "自定义",
    roam: state.roam ? "开" : "关",
    perch: state.windowPerch ? "开" : "关",
    cursor: state.cursorReaction ? "开" : "关",
    pets: state.multiPet ? `多宠（${count}/5）` : "独宠",
    frequency: frequencyLabels[state.frequency],
    notes: state.growthNotes ? "开" : "关",
  };
}

export function formatDesktopSummary(state: BehaviorSnapshot, activePetsCount: number): string {
  const { preset, roam, perch, cursor, pets, frequency, notes } = desktopLabels(state, activePetsCount);
  return `${preset} · 漫游${roam} · 爬窗${perch} · 指针反应${cursor} · ${pets} · 动作${frequency} · 纸条${notes}`;
}

export function formatDesktopProfileText(state: BehaviorSnapshot, activePetsCount: number): string {
  const { preset, roam, perch, cursor, pets, frequency, notes } = desktopLabels(state, activePetsCount);
  return `Aeri 桌面互动配置（${preset}）\n` +
    `漫游 ${roam} · 爬窗 ${perch} · 指针反应 ${cursor} · 同屏 ${pets} · 动作频次 ${frequency} · 成长纸条 ${notes}`;
}

export function captureDesktopSnapshot(state: BehaviorSnapshot): BehaviorSnapshot {
  const { roam, windowPerch, cursorReaction, multiPet, frequency, growthNotes } = state;
  return { roam, windowPerch, cursorReaction, multiPet, frequency, growthNotes };
}

export function buildDesktopPresetPatch(id: DesktopPresetId): BehaviorSnapshot {
  return { ...desktopPresets.find(preset => preset.id === id)!.patch };
}

export function allGuestsHome(petAvatar: string, allPets: readonly Pet[]): Pet[] {
  return companions(petAvatar, allPets);
}
