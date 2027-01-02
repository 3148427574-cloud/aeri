import { companion, species } from "./growth.ts";

export type AppearanceSummaryInput = {
  petAvatar: string;
  indoors: boolean;
  night: boolean;
  accentLabel: string;
  size: number;
  opacity: number;
};

function clampInt(value: number, min: number, max: number, fallback: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function formatAppearanceSummary(input: AppearanceSummaryInput): string {
  const pet = companion(input.petAvatar);
  const petLabel = pet ? species[pet] : "自定义形象";
  const scene = input.indoors ? "室内小屋" : "樱花草地";
  const theme = input.night ? "深色" : "浅色";
  const accent = input.accentLabel.trim() || "默认主题";
  const size = clampInt(input.size, 50, 150, 100);
  const opacity = clampInt(input.opacity, 20, 100, 100);
  return `${petLabel} · ${scene} · ${theme} · ${accent} · 大小 ${size}% · 不透明度 ${opacity}%`;
}

export function formatAppearanceProfileText(input: AppearanceSummaryInput): string {
  const pet = companion(input.petAvatar);
  const petLabel = pet ? species[pet] : "自定义形象";
  const scene = input.indoors ? "室内小屋" : "樱花草地";
  const theme = input.night ? "深色模式" : "浅色模式";
  const accent = input.accentLabel.trim() || "默认主题";
  const size = clampInt(input.size, 50, 150, 100);
  const opacity = clampInt(input.opacity, 20, 100, 100);
  return `Aeri 外观配置（${petLabel}）\n场景：${scene} · 主题：${theme} / ${accent} · 大小 ${size}% · 不透明度 ${opacity}%`;
}
