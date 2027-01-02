export type WaterPresetId = "care" | "work" | "quiet";

export type WaterPresetSnapshot = {
  enabled: boolean;
  intervalSeconds: number;
  stretchEnabled: boolean;
  stretchIntervalSeconds: number;
  dailyGoal: number;
};

type Rhythm = Omit<WaterPresetSnapshot, "dailyGoal">;

export const waterPresets = [
  {
    id: "care", title: "轻松护眼", description: "每 30 分钟喝水、45 分钟舒展，目标 8 杯",
    water: { enabled: true, intervalSeconds: 1800, stretchEnabled: true, stretchIntervalSeconds: 2700 },
    dailyGoal: 8,
  },
  {
    id: "work", title: "专注办公", description: "每 60 分钟喝水与舒展，目标 6 杯",
    water: { enabled: true, intervalSeconds: 3600, stretchEnabled: true, stretchIntervalSeconds: 3600 },
    dailyGoal: 6,
  },
  {
    id: "quiet", title: "静默免扰", description: "暂停饮水与久坐提醒，随时手动打卡",
    water: { enabled: false, stretchEnabled: false },
    dailyGoal: undefined,
  },
] as const satisfies readonly {
  id: WaterPresetId;
  title: string;
  description: string;
  water: Partial<Rhythm>;
  dailyGoal: number | undefined;
}[];

export function detectWaterPreset(water: Rhythm, dailyGoal: number): WaterPresetId | null {
  return waterPresets.find(preset =>
    (preset.dailyGoal === undefined || preset.dailyGoal === dailyGoal) &&
    Object.entries(preset.water).every(([key, value]) => water[key as keyof Rhythm] === value)
  )?.id ?? null;
}

function intervalText(seconds: number) {
  const minutes = Number.isFinite(seconds) ? Math.max(1, Math.round(seconds / 60)) : 1;
  return `每 ${minutes} 分钟`;
}

function waterLabels(water: Rhythm, dailyGoal: number, sensorReady?: boolean) {
  const id = detectWaterPreset(water, dailyGoal);
  return {
    preset: waterPresets.find(preset => preset.id === id)?.title ?? "自定义",
    drink: water.enabled ? intervalText(water.intervalSeconds) : null,
    stretch: water.stretchEnabled ? intervalText(water.stretchIntervalSeconds) : null,
    goal: Number.isFinite(dailyGoal) ? Math.max(1, Math.trunc(dailyGoal)) : 1,
    sensor: sensorReady && water.enabled ? "STC-B 感应开" : "手动打卡",
  };
}

export function formatWaterSummary(water: Rhythm, dailyGoal: number, sensorReady?: boolean): string {
  const { preset, drink, stretch, goal, sensor } = waterLabels(water, dailyGoal, sensorReady);
  return `${preset} · 喝水${drink ?? "提醒关"} · 舒展${stretch ?? "提醒关"} · 目标 ${goal} 杯 · ${sensor}`;
}

export function formatWaterProfileText(water: Rhythm, dailyGoal: number, sensorReady?: boolean): string {
  const { preset, drink, stretch, goal, sensor } = waterLabels(water, dailyGoal, sensorReady);
  return `Aeri 健康节律（${preset}）\n` +
    `饮水提醒 ${drink ?? "关"} · 久坐舒展 ${stretch ?? "关"} · 每日目标 ${goal} 杯 · 记录方式 ${sensor}`;
}

export function snapshotWaterPreset(water: Rhythm, dailyGoal: number): WaterPresetSnapshot {
  const { enabled, intervalSeconds, stretchEnabled, stretchIntervalSeconds } = water;
  return { enabled, intervalSeconds, stretchEnabled, stretchIntervalSeconds, dailyGoal };
}

export function applyWaterPreset<T extends Rhythm>(currentWater: T, currentGoal: number, id: WaterPresetId) {
  const preset = waterPresets.find(p => p.id === id)!;
  return {
    water: { ...currentWater, ...preset.water },
    dailyGoal: preset.dailyGoal ?? currentGoal,
    changed: detectWaterPreset(currentWater, currentGoal) !== id,
  };
}
