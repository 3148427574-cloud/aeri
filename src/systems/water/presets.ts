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
