import { useEffect, useRef, useState } from "react";
import { playSfx } from "../../stores/useAudioStore";
import { useDecorStore } from "../../stores/useDecorStore";
import { useGrowthStore } from "../../stores/useGrowthStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { cell, type Pet } from "../../systems/animation/animations";
import { puppySize } from "../../systems/animation/puppy";
import { catalog, festival, festivalSpot, resolveSeason } from "../../systems/companion/decor";
import { readLayout } from "../../systems/companion/room";
import {
  ROOM_WIDTH, ROOM_HEIGHT, SNAPSHOT_SCALE, roomSnapshotFilename, snapshotKeepsakes, snapshotPieces,
} from "../../systems/companion/roomSnapshot";
import { drawKeepsake } from "../pet/Keepsake";
import PetAccessory from "../pet/PetAccessory";
import { drawIdlePet, petSource, roomSource } from "./roomArt";
import s from "./Studio.module.css";

const art = import.meta.glob<string>("../../assets/studio/decor-*.png", { eager: true, import: "default" });
const extras = {
  wreath: { id: "lights", x: 166, y: 0 },
  lantern: { id: "fu", x: 248, y: 75 },
  moon: { id: "cakes", x: 77, y: 62 },
  herbs: undefined,
};

function capture(pet: Pet) {
  const now = new Date();
  const { data } = useDecorStore.getState();
  const { night, dayLamp, nightLamp, layouts } = useSettingsStore.getState();
  const counts = useGrowthStore.getState()[pet].data.wish?.counts;
  const season = resolveSeason(data.season, now);
  const holiday = data.festive ? festival(now) : undefined;
  return {
    pet, night, holiday, season, lit: night ? nightLamp : dayLamp,
    filename: roomSnapshotFilename(pet, season, now),
    spot: festivalSpot(holiday, data.layouts[pet] ?? {}),
    pieces: snapshotPieces(pet, data),
    keepsakes: snapshotKeepsakes(pet, counts, readLayout(layouts?.[pet])),
    accessory: data.wearing?.[pet],
  };
}
type Shot = ReturnType<typeof capture>;

async function load(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

async function render(shot: Shot, accessory?: HTMLCanvasElement) {
  const { pet, night, lit, holiday, spot, pieces } = shot;
  const extra = holiday && extras[holiday];
  const decor = (id: string) => load(art["../../assets/studio/decor-" + id + ".png"]);
  const [room, sprite, ornament, hanging, furniture] = await Promise.all([
    load(roomSource(shot.season, night, lit)), load(petSource(pet)),
    extra && decor(extra.id), holiday && spot && decor(holiday),
    Promise.all(pieces.map(({ id }) => decor(id))),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = ROOM_WIDTH * SNAPSHOT_SCALE;
  canvas.height = ROOM_HEIGHT * SNAPSHOT_SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  ctx.imageSmoothingEnabled = false;
  ctx.save();
  ctx.scale(SNAPSHOT_SCALE, SNAPSHOT_SCALE);
  ctx.drawImage(room, 0, 0, ROOM_WIDTH, ROOM_HEIGHT);

  if (holiday === "moon") {
    // Stepped edge of the full moon in Room.module.css.
    ctx.fillStyle = "#fff2b7";
    ctx.fillRect(129, 13, 7, 15);
    ctx.fillRect(127, 14, 11, 13);
    ctx.fillRect(126, 15, 13, 11);
    ctx.fillRect(125, 17, 15, 7);
  }
  if (ornament && extra) {
    if (night && extra.id !== "lights") ctx.filter = "brightness(0.78)";
    ctx.drawImage(ornament, extra.x, extra.y);
  }
  if (night) ctx.filter = "brightness(0.78) saturate(0.84)";
  if (hanging && spot) ctx.drawImage(hanging, spot.x - hanging.width / 2, spot.y - hanging.height);
  if (night && lit) ctx.filter = "brightness(0.91) saturate(0.9)";
  pieces.forEach(({ id, x, y, width, height }, i) => {
    if (catalog[id].zone === "floor") {
      ctx.fillStyle = "#492b373d";
      ctx.fillRect(x + 1, y + height - 1, width - 2, 2);
    }
    ctx.drawImage(furniture[i], x, y, width, height);
  });
  ctx.filter = "none";
  for (const { index, x, y } of shot.keepsakes) {
    ctx.fillStyle = night ? "#100f2470" : "#42283f42";
    ctx.fillRect(x - 6, y - 1, 12, 1);
    drawKeepsake(ctx, pet, index, x - 8, y - 16, 1, true);
  }
  const center = ROOM_WIDTH / 2;
  const baseline = Math.round(ROOM_HEIGHT * 0.84);
  ctx.fillStyle = "#26363940";
  ctx.fillRect(center - 24, baseline - 2, 48, 3);
  ctx.fillRect(center - 19, baseline + 1, 38, 1);
  ctx.restore();
  drawIdlePet(ctx, pet, sprite, accessory, center * SNAPSHOT_SCALE, baseline * SNAPSHOT_SCALE, 6);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(Error("PNG unavailable")), "image/png");
  });
}

export default function RoomSnapshot({ pet }: { pet: Pet }) {
  const [shot, setShot] = useState<Shot>();
  const [failed, setFailed] = useState(false);
  const overlay = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shot) return;
    let cancelled = false;
    async function save(current: Shot) {
      try {
        const blob = await render(current, overlay.current?.querySelector("canvas") ?? undefined);
        if (cancelled) return;
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        link.href = url;
        link.download = current.filename;
        link.click();
        playSfx("note");
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setShot(undefined);
      }
    }
    save(shot);
    return () => { cancelled = true; };
  }, [shot]);

  return (
    <>
      <button
        type="button"
        className={s.day + " " + s.snapshot}
        aria-label="保存小屋合影"
        title="保存小屋合影 (PNG)"
        disabled={!!shot}
        onClick={() => {
          setFailed(false);
          setShot(capture(pet));
        }}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <path fill="currentColor" fillRule="evenodd"
            d="M5 2h6v2h4v1h1v8h-1v1H1v-1H0V5h1V4h4zM2 6v6h12V6h-4V4H6v2z" />
          <path fill="currentColor" fillRule="evenodd" d="M6 6h4v1h1v4h-1v1H6v-1H5V7h1zM7 8v2h2V8zM12 7h1v1h-1z" />
        </svg>
      </button>
      {shot?.accessory && (
        <div hidden ref={overlay}>
          <PetAccessory pet={pet} action="idle" frame={0} preview={shot.accessory}
            size={pet === "puppy" ? puppySize : cell} style={{}} />
        </div>
      )}
      {failed && <span role="alert" className={s.snapshotError}>合影暂时没能保存，请再试一次。</span>}
    </>
  );
}
