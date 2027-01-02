import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { drawIdlePet, petSource, roomSource } from "./roomArt";
import { useDecorStore } from "../../stores/useDecorStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useWaterStore } from "../../stores/useWaterStore";
import { cell } from "../../systems/animation/animations";
import { puppySize } from "../../systems/animation/puppy";
import { species } from "../../systems/companion/growth";
import {
  buildPostcard, formatPostcardText, postcardFilename, postcardPalettes, postcardQuoteLimit, postcardThemes,
  type PostcardData, type PostcardInput, type PostcardTheme,
} from "../../systems/companion/postcard";
import { drawKeepsake } from "../pet/Keepsake";
import PetAccessory from "../pet/PetAccessory";
import { useLocalDay } from "../pet/useLocalDay";
import Icon from "./Icon";
import s from "./Postcard.module.css";

type Context = CanvasRenderingContext2D;
const face = '"Avenir Next", "PingFang SC", system-ui, sans-serif';
const sceneError = "小屋暂时没画好，收起后再试一次吧。";

function fit(ctx: Context, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  const chars = Array.from(text);
  while (chars.length && ctx.measureText(chars.join("") + "…").width > width) chars.pop();
  return chars.join("") + "…";
}

function scene(
  ctx: Context, data: PostcardData, room: HTMLImageElement, pet: HTMLImageElement, accessory?: HTMLCanvasElement,
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(36, 38, 384, 264, 14);
  ctx.clip();
  // Crop the wide room around the window and rug at exactly two screen pixels per tile pixel.
  ctx.drawImage(room, 60, 0, 192, 132, 36, 38, 384, 264);
  ctx.fillStyle = "#30234445";
  ctx.fillRect(158, 258, 140, 10);
  ctx.fillRect(172, 268, 112, 4);

  drawIdlePet(ctx, data.pet, pet, accessory, 228, 264, 5);
  ctx.restore();
}

function stamp(ctx: Context, data: PostcardData) {
  const colors = postcardPalettes[data.paperTheme];
  ctx.save();
  ctx.translate(736, 94);
  ctx.fillStyle = colors.tint;
  ctx.fillRect(-66, -54, 132, 108);
  ctx.fillStyle = colors.paper;
  for (const sign of [-1, 1]) {
    for (let x = -63; x <= 63; x += 12) ctx.fillRect(x, sign * 54 - 4, 6, 8);
    for (let y = -51; y <= 51; y += 12) ctx.fillRect(sign * 66 - 4, y, 8, 6);
  }
  ctx.strokeStyle = colors.seal;
  ctx.fillStyle = colors.sealText ?? colors.seal;
  ctx.lineWidth = 2;
  ctx.strokeRect(-57, -45, 114, 90);
  ctx.textAlign = "center";
  ctx.font = "bold 18px monospace";
  ctx.fillText(data.stamp.title, 0, -21);
  ctx.font = "bold 16px monospace";
  ctx.fillText(data.stamp.date, 0, 35);
  ctx.font = "700 28px " + face;
  ctx.fillText(data.stamp.seasonLabel, 0, 11);
  ctx.fillStyle = colors.seal;
  for (const sign of [-1, 1]) {
    const x = sign * 36;
    ctx.fillRect(x - 9, -2, 18, 4);
    ctx.fillRect(x - 5, -6, 10, 12);
    ctx.fillRect(x - 2, -10, 4, 20);
  }
  ctx.restore();
}

function metrics(data: PostcardData) {
  return [
    ["相伴", data.days, "天"], ["近7日互动", data.recentInteractions, "次"],
    ["专注", data.focusMinutes, "分钟"], ["近7日喝水", data.weekWaterCups, "杯"],
  ] as const;
}

function draw(
  canvas: HTMLCanvasElement, data: PostcardData, room: HTMLImageElement, pet: HTMLImageElement,
  accessory?: HTMLCanvasElement,
) {
  const ctx = canvas.getContext("2d")!;
  const colors = postcardPalettes[data.paperTheme];
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = colors.paper;
  ctx.fillRect(0, 0, 840, 520);
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 2;
  ctx.strokeRect(11, 11, 818, 498);
  scene(ctx, data, room, pet, accessory);
  stamp(ctx, data);

  ctx.textAlign = "left";
  ctx.fillStyle = colors.ink;
  ctx.font = "bold 42px " + face;
  ctx.fillText(fit(ctx, data.petName, 205), 454, 77);
  ctx.font = "600 23px " + face;
  ctx.fillText(species[data.pet] + "  /  " + data.stageLabel, 456, 114);
  ctx.fillStyle = colors.soft;
  ctx.font = "500 21px " + face;
  ctx.fillText(data.persona, 456, 148);
  ctx.fillText("纪念物  " + data.keepsakeCount + " / 3", 40, 359);
  for (let i = 0; i < 3; i++) {
    const x = 236 + i * 72;
    if (data.unlockedKeepsakes.includes(i)) drawKeepsake(ctx, data.pet, i, x - 24, 326, 3);
    else {
      ctx.fillStyle = colors.line;
      ctx.fillRect(x - 4, 346, 8, 8);
    }
  }

  ctx.fillStyle = colors.line;
  ctx.fillRect(454, 174, 350, 2);
  ctx.fillRect(454, 278, 350, 2);
  ctx.fillRect(628, 192, 2, 176);
  for (let x = 36; x < 804; x += 16) ctx.fillRect(x, 394, 9, 2);
  metrics(data).forEach(([label, value, unit], i) => {
    const x = 458 + (i % 2) * 198;
    const y = i < 2 ? 211 : 316;
    ctx.fillStyle = colors.soft;
    ctx.font = "500 21px " + face;
    ctx.fillText(label, x, y);
    ctx.fillStyle = colors.ink;
    ctx.font = "bold 38px " + face;
    const width = 142 - unit.length * 20;
    ctx.fillText(String(value), x, y + 48, width);
    const numberWidth = Math.min(ctx.measureText(String(value)).width, width);
    ctx.font = "500 20px " + face;
    ctx.fillText(unit, x + numberWidth + 7, y + 47);
  });

  ctx.fillStyle = colors.sealText ?? colors.seal;
  const quote = "“" + data.quote + "”";
  ctx.font = "600 27px " + face;
  const width = ctx.measureText(quote).width;
  if (width > 776) ctx.font = `600 ${Math.floor(27 * 776 / width)}px ` + face;
  ctx.fillText(quote, 32, 448, 776);
  ctx.textAlign = "right";
  ctx.fillStyle = colors.soft;
  ctx.font = "500 21px " + face;
  ctx.fillText("— 给 " + fit(ctx, data.userName, 300) + " · " + fit(ctx, data.petName, 300), 800, 484);
}

type Props = Pick<PostcardInput, "pet" | "growth" | "diary">;
function Preview({ pet, growth, diary, close }: Props & { close: () => void }) {
  const day = useLocalDay();
  const now = useMemo(() => new Date(), [day]);
  const petName = useProfileStore((state) => state.petName);
  const userName = useProfileStore((state) => state.userName);
  const season = useDecorStore((state) => state.data.season);
  const accessoryId = useDecorStore((state) => state.data.wearing?.[pet]);
  const waterDays = useWaterStore((state) => state.journal.history);
  const night = useSettingsStore((state) => state.night);
  const [theme, setTheme] = useState<PostcardTheme>("auto");
  const [customQuote, setCustomQuote] = useState("");
  const [quoteOffset, setQuoteOffset] = useState(0);
  const [copyStatus, setCopyStatus] = useState<"writing" | "copied" | "failed">();
  const data = useMemo(() => buildPostcard({
    pet, growth, diary, petName, userName, season, night, accessoryId, waterDays, quoteOffset, customQuote, theme, now,
  }), [pet, growth, diary, petName, userName, season, night, accessoryId, waterDays, quoteOffset, customQuote, theme, now]);
  const nightScene = data.paperTheme === "starry";
  const lit = useSettingsStore((state) => nightScene ? state.nightLamp : state.dayLamp);
  const roomUrl = roomSource(data.season, nightScene, lit);
  const card = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const [art, setArt] = useState<{ roomUrl: string; room: HTMLImageElement; sprite: HTMLImageElement }>();
  const ready = !!art && art.roomUrl === roomUrl;
  const [error, setError] = useState("");
  const copied = copyStatus === "copied";

  useLayoutEffect(() => {
    setCopyStatus(undefined);
  }, [data.quote]);

  useEffect(() => {
    if (copyStatus !== "copied" && copyStatus !== "failed") return;
    const timer = window.setTimeout(() => setCopyStatus(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  async function copyQuote() {
    setCopyStatus("writing");
    try {
      await navigator.clipboard.writeText(formatPostcardText(data));
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }

  useLayoutEffect(() => {
    card.current?.scrollIntoView({ block: "nearest" });
  }, []);

  useLayoutEffect(() => {
    const room = new Image();
    const sprite = new Image();
    let cancelled = false;
    setArt(undefined);
    setError("");
    room.src = roomUrl;
    sprite.src = petSource(pet);
    Promise.all([room.decode(), sprite.decode()]).then(() => {
      if (!cancelled) setArt({ roomUrl, room, sprite });
    }).catch(() => {
      if (!cancelled) setError(sceneError);
    });
    return () => {
      cancelled = true;
      room.removeAttribute("src");
      sprite.removeAttribute("src");
    };
  }, [roomUrl, pet]);

  // Typing and changing light papers reuse the decoded scene.
  useLayoutEffect(() => {
    if (!ready) return;
    try {
      draw(canvas.current!, data, art.room, art.sprite, overlay.current?.querySelector("canvas") ?? undefined);
      setError("");
    } catch {
      setArt(undefined);
      setError(sceneError);
    }
  }, [ready, art, data]);

  function save() {
    const target = canvas.current!;
    const fail = () => setError("明信片暂时没能保存，请再试一次。");
    setError("");
    try {
      target.toBlob((blob) => {
        if (canvas.current !== target) return;
        if (!blob) return fail();
        try {
          const link = document.createElement("a");
          const url = URL.createObjectURL(blob);
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          link.href = url;
          link.download = postcardFilename(pet, now);
          link.click();
        } catch {
          fail();
        }
      }, "image/png");
    } catch {
      fail();
    }
  }

  const summary = metrics(data).map((row) => row.join(" ")).join("，");
  return (
    <section ref={card} className={s.card} aria-label="陪伴明信片">
      {accessoryId && (
        <div hidden ref={overlay}>
          <PetAccessory pet={pet} action="idle" frame={0} preview={accessoryId}
            size={pet === "puppy" ? puppySize : cell} style={{}} />
        </div>
      )}
      <canvas className={s.preview} ref={canvas} width={840} height={520} role="img" hidden={!ready && !!error}
        aria-label={`${data.petName} · ${species[pet]} · ${data.stamp.seasonLabel}，${summary}。${data.quote}`}
        aria-busy={!ready} data-night={nightScene} />
      {error && <p role="alert">{error}</p>}
      <div className={s.themes} role="group" aria-label="明信片纸张画风">
        {postcardThemes.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)}>
            {id === "auto" ? <Icon name={night ? "moon" : "sun"} size={14} /> : (
              <i aria-hidden="true" style={{ background: postcardPalettes[id].tint, borderColor: postcardPalettes[id].seal }} />
            )}
            {label}
          </button>
        ))}
      </div>
      <div className={s.quote}>
        <input type="text" aria-label="自定义明信片寄语" maxLength={postcardQuoteLimit}
          placeholder="写一句想印在明信片上的话（留空用伙伴寄语）"
          value={customQuote} onChange={(event) => setCustomQuote(event.target.value)} />
        <span>{Array.from(customQuote).length}/{postcardQuoteLimit}</span>
        {customQuote && <button type="button" onClick={() => setCustomQuote("")}>清空</button>}
      </div>
      <div className={s.actions}>
        <button type="button" onClick={save} disabled={!ready}>保存 PNG</button>
        <button type="button" disabled={!ready} onClick={() => {
          setCustomQuote("");
          setQuoteOffset((n) => n + 1);
        }}>
          <Icon name="swap" size={15} />
          换一句寄语
        </button>
        <button
          type="button"
          className={s.copy}
          aria-label="复制明信片寄语"
          data-copied={copied}
          disabled={!ready || copyStatus === "writing"}
          onClick={copyQuote}
        >
          <Icon name={copied ? "check" : "copy"} size={15} />
          <span role="status">{copied ? "已复制" : copyStatus === "failed" ? "无法复制" : "复制寄语"}</span>
        </button>
        <button type="button" onClick={close}>收起</button>
      </div>
    </section>
  );
}

export default function Postcard(props: Props) {
  const [open, setOpen] = useState(false);
  return open ? <Preview key={props.pet} {...props} close={() => setOpen(false)} /> : (
    <button type="button" className={s.entry} onClick={() => setOpen(true)}>
      <Icon name="heart" size={16} /> 生成陪伴明信片
    </button>
  );
}
