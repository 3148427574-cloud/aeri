import { useEffect, useState } from "react";
import { useConnectionStore, useKeyStatus, useSettingsStore } from "../../stores/useSettingsStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { pets, type Pet } from "../../systems/animation/animations";
import {
  cleanPassportOwner,
  passportCardSpec,
  passportFilename,
  type buildFamilyPassport,
} from "../../systems/companion/passport";
import { dateLabel } from "../../systems/markdown";
import { drawIdlePet, petSource } from "./roomArt";
import Icon from "./Icon";
import s from "./FamilyPassport.module.css";
import studio from "./Studio.module.css";

type PassportData = ReturnType<typeof buildFamilyPassport>;

const dayPalette = {
  paper: "#fdf8f0",
  card: "#fffdf9",
  activeCard: "#f4f1ff",
  border: "#e5d8c3",
  activeBorder: "#8c77e8",
  ink: "#3a2d2b",
  soft: "#7a665a",
  accent: "#5e4dc7",
  pillBg: "#ffe9be",
  pillInk: "#76431c",
  shadow: "rgba(63, 47, 74, 0.14)",
};

const nightPalette = {
  paper: "#202034",
  card: "#2a2b43",
  activeCard: "#333156",
  border: "#3e4060",
  activeBorder: "#9f90ff",
  ink: "#f6efe4",
  soft: "#b9b4cf",
  accent: "#b9adff",
  pillBg: "#493b2f",
  pillInk: "#ffd99a",
  shadow: "rgba(8, 8, 18, 0.42)",
};

const font = '"Avenir Next", "PingFang SC", system-ui, sans-serif';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = src;
  });
}

function drawCard(
  canvas: HTMLCanvasElement,
  data: PassportData,
  sprites: Record<Pet, HTMLImageElement>,
  owner: string,
  night: boolean,
  now: Date,
) {
  const { width, height } = passportCardSpec;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const c = night ? nightPalette : dayPalette;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = c.paper;
  ctx.fillRect(0, 0, width, height);

  // Outer warm postcard frame
  ctx.strokeStyle = c.border;
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, width - 28, height - 28);
  ctx.strokeRect(20, 20, width - 40, height - 40);

  // Header
  ctx.fillStyle = c.ink;
  ctx.font = `700 26px ${font}`;
  ctx.textAlign = "left";
  ctx.fillText("Aeri · 五宠全家福护照", 42, 66);

  ctx.fillStyle = c.soft;
  ctx.font = `500 15px ${font}`;
  ctx.fillText(`${owner} 与五只伙伴的日常陪伴记录`, 42, 92);

  ctx.textAlign = "right";
  ctx.font = `600 15px monospace`;
  ctx.fillStyle = c.accent;
  ctx.fillText(dateLabel(now).replace(/-/g, "."), width - 42, 66);
  ctx.fillStyle = c.soft;
  ctx.font = `500 13px ${font}`;
  ctx.fillText("五宠独立存档 · 离线纪念版", width - 42, 90);

  // Five pet portrait bays
  const bayWidth = 166;
  const bayGap = 12;
  const bayTop = 114;
  const bayHeight = 294;
  const startX = (width - (bayWidth * 5 + bayGap * 4)) / 2;

  data.members.forEach((m, index) => {
    const x = startX + index * (bayWidth + bayGap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, bayTop, bayWidth, bayHeight, 16);
    ctx.fillStyle = m.active ? c.activeCard : c.card;
    ctx.fill();
    ctx.lineWidth = m.active ? 2 : 1.5;
    ctx.strokeStyle = m.active ? c.activeBorder : c.border;
    ctx.stroke();

    // Soft ground shadow
    const cx = x + bayWidth / 2;
    const baseline = bayTop + 172;
    ctx.fillStyle = c.shadow;
    ctx.beginPath();
    ctx.ellipse(cx, baseline + 2, 42, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Match Border Collie's uniform master scale to the 3x pixel atlases (~102px visual height).
    ctx.save();
    if (m.pet === "puppy") {
      ctx.translate(cx, baseline);
      ctx.scale(0.62, 0.62);
      ctx.imageSmoothingEnabled = true;
      drawIdlePet(ctx, m.pet, sprites[m.pet], undefined, 0, 0, 5);
    } else {
      ctx.imageSmoothingEnabled = false;
      drawIdlePet(ctx, m.pet, sprites[m.pet], undefined, cx, baseline, 3);
    }
    ctx.restore();
    ctx.imageSmoothingEnabled = false;

    // Active star pill
    if (m.active) {
      ctx.fillStyle = c.activeBorder;
      ctx.font = `700 12px ${font}`;
      ctx.textAlign = "right";
      ctx.fillText("当前陪伴", x + bayWidth - 12, bayTop + 24);
    }

    // Species & stage
    ctx.textAlign = "center";
    ctx.fillStyle = c.ink;
    ctx.font = `700 17px ${font}`;
    ctx.fillText(m.species, cx, bayTop + 216);

    // Stage badge
    ctx.font = `600 12px ${font}`;
    const pillW = 54;
    ctx.beginPath();
    ctx.roundRect(cx - pillW / 2, bayTop + 226, pillW, 22, 11);
    ctx.fillStyle = c.pillBg;
    ctx.fill();
    ctx.fillStyle = c.pillInk;
    ctx.fillText(m.stageLabel, cx, bayTop + 241);

    // Days & keepsakes
    ctx.fillStyle = c.soft;
    ctx.font = `500 12.5px ${font}`;
    ctx.fillText(`相伴 ${m.days} 天 · 纪念物 ${m.keepsakesCount}/3`, cx, bayTop + 274);
    ctx.restore();
  });

  // Bottom KPI summary bar
  const barTop = 428;
  const barHeight = 90;
  const barX = startX;
  const barW = bayWidth * 5 + bayGap * 4;
  ctx.beginPath();
  ctx.roundRect(barX, barTop, barW, barHeight, 16);
  ctx.fillStyle = c.card;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = c.border;
  ctx.stroke();

  const stats = [
    ["累计成长点", `${data.totals.totalPoints}`],
    ["累计专注", `${data.totals.totalFocusMinutes} 分钟`],
    ["像素纪念物", `${data.totals.totalKeepsakes} / 15`],
    ["可用暖星", `${data.totals.availableStars} ★`],
  ] as const;
  const colW = barW / stats.length;
  stats.forEach(([label, val], i) => {
    const cx = barX + colW * i + colW / 2;
    if (i > 0) {
      ctx.strokeStyle = c.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(barX + colW * i, barTop + 18);
      ctx.lineTo(barX + colW * i, barTop + barHeight - 18);
      ctx.stroke();
    }
    ctx.textAlign = "center";
    ctx.fillStyle = c.soft;
    ctx.font = `500 13px ${font}`;
    ctx.fillText(label, cx, barTop + 34);
    ctx.fillStyle = c.ink;
    ctx.font = `700 23px ${font}`;
    ctx.fillText(val, cx, barTop + 68);
  });
}

export default function FamilyPortrait({ data }: { data: PassportData }) {
  const night = useSettingsStore((st) => st.night);
  const keyStatus = useKeyStatus((st) => st.status);
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const blocked = keyStatus === "loading" || keyStatus === "failed";

  useEffect(() => {
    if (state !== "saved") return;
    const timer = window.setTimeout(() => setState("idle"), 2800);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function save() {
    if (blocked || state === "busy") return;
    setState("busy");
    try {
      const loaded = await Promise.all(pets.map(async (pet) => [pet, await loadImage(petSource(pet))] as const));
      const sprites = Object.fromEntries(loaded) as Record<Pet, HTMLImageElement>;
      const now = new Date();
      const owner = cleanPassportOwner(
        useProfileStore.getState().userName,
        useConnectionStore.getState().config.apiKey,
      );
      const canvas = document.createElement("canvas");
      drawCard(canvas, data, sprites, owner, night, now);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("encode failed");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = passportFilename(now);
      link.href = url;
      try {
        link.click();
        setState("saved");
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setState("failed");
    }
  }

  return (
    <div className={s.portraitAction}>
      {state === "saved" && <span className={s.savedHint} role="status">已保存全家福</span>}
      {state === "failed" && <span className={s.errorHint} role="alert">全家福暂时没能保存</span>}
      <button
        type="button"
        className={studio.secondary}
        disabled={blocked || state === "busy"}
        onClick={() => void save()}
      >
        <Icon name={state === "saved" ? "check" : "download"} size={15} />
        {state === "busy" ? "生成中…" : "保存全家福"}
      </button>
    </div>
  );
}
