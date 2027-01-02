import type { Pet } from "../animation/animations";
import { ambientLabels, type AmbientPreferences } from "./ambient.ts";

export type AudioSnapshot = AmbientPreferences & {
  sfxEnabled: boolean;
  sfxVolume: number;
  ttsEnabled: boolean;
};

export type PcVoiceSettings = {
  voiceURI: string;
  volume: number;
  rate: number;
  pitch: number;
};

export const pcVoiceDefaults: PcVoiceSettings = {
  voiceURI: "",
  volume: 1.0,
  rate: 1.08,
  pitch: 1.3,
};

export function capturePcVoice(state: PcVoiceSettings): PcVoiceSettings {
  const { voiceURI, volume, rate, pitch } = state;
  return { voiceURI, volume, rate, pitch };
}

export function isPcVoiceDefault(state: PcVoiceSettings): boolean {
  return (
    state.voiceURI === pcVoiceDefaults.voiceURI &&
    Math.abs(state.volume - pcVoiceDefaults.volume) <= 0.005 + Number.EPSILON &&
    Math.abs(state.rate - pcVoiceDefaults.rate) <= 0.005 + Number.EPSILON &&
    Math.abs(state.pitch - pcVoiceDefaults.pitch) <= 0.005 + Number.EPSILON
  );
}

const previewLines: Record<Pet | "custom", (name: string) => string> = {
  puppy: (name) => `汪！你好呀，我是${name}，尾巴摇得啪啪响，随时陪你出发！`,
  cat: (name) => `喵～我是${name}，窗台晒得刚刚好，今天也慢慢来吧。`,
  bunny: (name) => `竖起长耳朵啦！我是${name}，你说的每件小事我都会认真听。`,
  panda: (name) => `唔，我是${name}，嚼一口甜竹笋，稳稳陪你度过今天。`,
  chick: (name) => `啾啾！我是${name}，扑扑小翅膀，给你送来元气好心情！`,
  custom: (name) => `你好呀，我是${name}，很高兴见到你！`,
};

export function voicePreviewLine(pet: Pet | undefined, petName: string): string {
  const clean = petName
    .replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}\u200b\u206a-\u206f\ufeff]/gu, "")
    .trim();
  const chars = Array.from(clean);
  const name = chars.length ? chars.slice(0, 16).join("") : "Aeri";
  return previewLines[pet ?? "custom"](name);
}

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

export function formatAudioSummary(
  state: AudioSnapshot & { outputChannel: "pc" | "hardware" },
  seasonal: string,
): string {
  const sfx = state.sfxEnabled && state.sfxVolume > 0
    ? `音效 ${Math.round(Math.min(1, Math.max(0, state.sfxVolume)) * 100)}%`
    : "音效 关闭";
  const ambPct = Math.round(Math.min(1, Math.max(0, state.ambientVolume)) * 100);
  const ambLabel = state.ambientMode === "auto"
    ? `跟随季节(${seasonal})`
    : ambientLabels[state.ambientMode];
  const amb = state.ambientMode === "off" || ambPct === 0
    ? "环境 关闭"
    : `环境 ${ambLabel} ${ambPct}%${state.ambientFocusOnly ? "（仅专注）" : ""}`;
  const tts = state.ttsEnabled
    ? `朗读 ${state.outputChannel === "pc" ? "电脑扬声器" : "硬件模块"}`
    : "朗读 关闭";
  return `${sfx} · ${amb} · ${tts}`;
}

export function formatAudioProfileText(
  state: AudioSnapshot & { outputChannel: "pc" | "hardware" },
  seasonal: string,
): string {
  const id = activeAudioPreset(state);
  const title = id ? audioPresets.find((p) => p.id === id)!.title : "自定义";
  return `Aeri 声音配置（${title}）：${formatAudioSummary(state, seasonal)}`;
}
