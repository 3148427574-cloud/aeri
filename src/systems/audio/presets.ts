import type { AmbientPreferences } from "./ambient";

export type AudioSnapshot = AmbientPreferences & {
  sfxEnabled: boolean;
  sfxVolume: number;
  ttsEnabled: boolean;
};

export const audioPresets = [
  {
    id: "cozy",
    title: "温柔陪伴",
    description: "轻柔交互音效，开启朗读，平时不播环境音",
    patch: { sfxEnabled: true, sfxVolume: 0.35, ambientMode: "off", ambientFocusOnly: false, ttsEnabled: true },
  },
  {
    id: "focus",
    title: "专注沉浸",
    description: "专注期间自动轻响四季环境音，静默交互音效与朗读",
    patch: { sfxEnabled: false, ambientMode: "auto", ambientFocusOnly: true, ambientVolume: 0.28, ttsEnabled: false },
  },
  {
    id: "silent",
    title: "夜间免打扰",
    description: "一键关闭全部音效、环境音与朗读，保持彻底安静",
    patch: { sfxEnabled: false, ambientMode: "off", ttsEnabled: false },
  },
] as const satisfies readonly {
  id: string;
  title: string;
  description: string;
  patch: Partial<AudioSnapshot>;
}[];

export type AudioPresetId = typeof audioPresets[number]["id"];

export function buildPresetPatch(id: AudioPresetId) {
  return { ...audioPresets.find((preset) => preset.id === id)!.patch };
}

export function captureAudioSnapshot(state: AudioSnapshot): AudioSnapshot {
  const { sfxEnabled, sfxVolume, ambientMode, ambientFocusOnly, ambientVolume, ttsEnabled } = state;
  return { sfxEnabled, sfxVolume, ambientMode, ambientFocusOnly, ambientVolume, ttsEnabled };
}

// Include decimal endpoints even when subtraction rounds up by a fraction of an ulp.
const near = (value: number, target: number) => Math.abs(value - target) <= 0.015 + Number.EPSILON;

export function activeAudioPreset(state: AudioSnapshot): AudioPresetId | null {
  const { sfxEnabled, sfxVolume, ambientMode, ambientFocusOnly, ambientVolume, ttsEnabled } = state;
  if (!sfxEnabled && !ttsEnabled) {
    if (ambientMode === "off") return "silent";
    if (ambientMode === "auto" && ambientFocusOnly && near(ambientVolume, 0.28)) return "focus";
  }
  if (sfxEnabled && ttsEnabled && ambientMode === "off" && near(sfxVolume, 0.35)) return "cozy";
  return null;
}
