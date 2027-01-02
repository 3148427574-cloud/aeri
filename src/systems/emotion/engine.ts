import type { EmotionState, EmotionEvent, EmotionLabel, DecayConfig } from "./types";

/** 各维度衰减配置：向中性值靠拢的速率 */
const DECAY: Record<keyof EmotionState, DecayConfig> = {
  joy:       { neutral: 0.5, lambda: 0.01 },
  sadness:   { neutral: 0.0, lambda: 0.02 },
  energy:    { neutral: 0.5, lambda: 0.005 },
  boredom:   { neutral: 1.0, lambda: 0.003 },
  curiosity: { neutral: 0.0, lambda: 0.05 },
  affection: { neutral: 0.5, lambda: 0.0005 },
};

/** 事件对情绪向量的修正量 */
const EVENT_MODIFIERS: Record<EmotionEvent["type"], Partial<EmotionState>> = {
  user_interaction: { joy: 0.15, affection: 0.02, boredom: -0.3 },
  play:             { joy: 0.12, energy: -0.08, affection: 0.03, curiosity: 0.1, boredom: -0.4 },
  chat_positive:    { joy: 0.1 },
  chat_negative:    { sadness: 0.08 },
  weather_sunny:    { joy: 0.05, energy: 0.05 },
  weather_rainy:    { sadness: 0.05, energy: -0.05 },
  sleep:            { energy: 0.3, boredom: -0.1 },
  file_dropped:     { curiosity: 0.2 },
  long_idle:        {}, // 特殊处理：由 dt 驱动 boredom 增长
};

function clamp(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * 指数衰减：newValue = target + (current - target) * e^(-lambda * dt)
 * dt 单位为毫秒，内部转换为秒。
 */
export function decayEmotion(state: EmotionState, dt: number): EmotionState {
  const dtSec = dt / 1000;
  const next: Record<string, number> = {};

  for (const [key, value] of Object.entries(state)) {
    const dim = key as keyof EmotionState;
    const cfg = DECAY[dim];
    const decayed = cfg.neutral + (value - cfg.neutral) * Math.exp(-cfg.lambda * dtSec);
    next[dim] = clamp(decayed);
  }

  return next as unknown as EmotionState;
}

/**
 * 应用情绪事件，返回新的情绪状态（不修改原对象）。
 * long_idle 事件根据 dt 累加 boredom 和 sadness。
 */
export function applyEmotionEvent(state: EmotionState, event: EmotionEvent, sensitivity = 1): EmotionState {
  const modifier = EVENT_MODIFIERS[event.type];
  const next = { ...state };

  for (const [key, delta] of Object.entries(modifier)) {
    const k = key as keyof EmotionState;
    next[k] = clamp(next[k] + (delta as number) * sensitivity);
  }

  if (event.type === "long_idle") {
    const dtSec = event.dt / 1000;
    next.boredom = clamp(next.boredom + 0.01 * dtSec);
    next.sadness = clamp(next.sadness + 0.005 * dtSec);
  }

  return next;
}

export const playThreshold = 0.25;

export function needsRest(energy: number) {
  return energy < playThreshold;
}

// Keep a tired pet's gauge below the advertised threshold even at 24.99%.
export function energyPercent(energy: number) {
  return needsRest(energy) ? Math.floor(energy * 100) : Math.round(energy * 100);
}

/**
 * 计算当前主导情绪标签。
 * 高值优先，多个高值共存时按优先级裁决。
 */
export function getDominantEmotion(state: EmotionState): EmotionLabel {
  if (needsRest(state.energy)) return "sleepy";
  if (state.boredom > 0.7) return "bored";
  if (state.sadness > 0.6) return "sad";
  if (state.curiosity > 0.6) return "curious";
  if (state.joy > 0.7) return "happy";
  if (state.energy > 0.7) return "energetic";
  return "neutral";
}

/** 创建默认情绪状态（中性起点） */
export function createDefaultEmotion(): EmotionState {
  return {
    joy: 0.5,
    sadness: 0.0,
    energy: 0.5,
    boredom: 0.0,
    curiosity: 0.0,
    affection: 0.5,
  };
}

/** 根据当前情绪与专注/睡眠状态，生成一句简短的实时心情小语 */
export function moodWhisper(
  emotion: EmotionState,
  options: { sleeping?: boolean; focus?: boolean } = {},
): string {
  if (options.sleeping) return "呼吸轻轻的，正在暖暖地补觉，醒来就有精神啦。";
  if (options.focus) return "安静趴在一旁陪你专注，不打扰你的节奏。";
  if (needsRest(emotion.energy)) return "眼皮有点打架啦，先哄它睡一会儿补充活力吧。";
  if (emotion.joy >= 0.72 && emotion.affection >= 0.7) return "心情亮晶晶，最喜欢黏在你身边摇尾巴！";
  if (emotion.joy >= 0.7) return "今天心情超好，摸摸或抛个小玩具会更开心。";
  if (emotion.energy >= 0.75) return "精力满满，正期待你抛玩具一起蹦两下！";
  if (emotion.boredom > 0.7) return "有点发呆啦，摸摸它或陪它玩一会儿吧。";
  if (emotion.affection >= 0.75) return "和你在一起就很安心，随时等你互动。";
  return "状态平平稳稳，摸摸、逗玩或哄睡都可以哦。";
}

/** 格式化当前伙伴的离线心情卡片（两行纯文本，便于一键复制分享） */
export function formatMoodSnapshot(
  name: string,
  emotion: EmotionState,
  status: string,
  whisper: string,
): string {
  const cleanName = name.replace(/[\r\n]+/g, " ").trim() || "Aeri";
  const cleanStatus = status.replace(/[\r\n]+/g, " ").trim() || "陪伴中";
  const cleanWhisper = whisper.replace(/[\r\n]+/g, " ").trim();
  const joy = Math.round(clamp(emotion.joy) * 100);
  const energy = energyPercent(clamp(emotion.energy));
  const affection = Math.round(clamp(emotion.affection) * 100);
  return [
    `${cleanName} · ${cleanStatus}（快乐 ${joy}% · 活力 ${energy}% · 好感 ${affection}%）`,
    `「${cleanWhisper}」`,
  ].join("\n");
}
