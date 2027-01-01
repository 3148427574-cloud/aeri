import { petId, type Pet } from "../animation/animations.ts";
import { todayKey } from "../water/journal.ts";
import {
  catalog, fitsPet, items, layer, resolveSeason, safePlacement, seasons, type Decor, type Season,
} from "./decor.ts";
import { keepsakes } from "./wishes.ts";

export const SNAPSHOT_SCALE = 3;
export const ROOM_WIDTH = 320;
export const ROOM_HEIGHT = 132;

export function roomSnapshotFilename(pet: Pet, season: Exclude<Season, "auto">, now: Date) {
  const name = Object.keys(seasons).find((key) => key !== "auto" && key === season) ?? resolveSeason("auto", now);
  return `aeri-room-${petId(pet)}-${name}-${todayKey(now.getTime()).replace(/-/g, "")}.png`;
}

export function snapshotPieces(pet: Pet, decor: Decor) {
  const layout = decor.layouts[pet];
  return items.flatMap((id) => {
    const point = layout?.[id];
    if (!point || !decor.owned.includes(id) || !fitsPet(id, pet) || !safePlacement(id, point)) return [];
    return [{ id, point }];
  }).sort((a, b) => layer(a.id, a.point) - layer(b.id, b.point) || a.point.y - b.point.y)
    .map(({ id, point }) => {
      // The editor stores bottom centres. Canvas draws from the top left.
      const { width, height } = catalog[id];
      return { id, x: point.x - width / 2, y: point.y - height, width, height };
    });
}

// Bottom centres from Room.module.css, snapped once before enlarging the room.
const slots = [[62, 32], [26, 83], [74, 52]].map(([left, top]) => ({
  x: Math.round(ROOM_WIDTH * left / 100), y: Math.round(ROOM_HEIGHT * top / 100),
}));

export function snapshotKeepsakes(pet: Pet, counts: readonly number[] | undefined, layout: readonly number[]) {
  return keepsakes[pet].flatMap((_, index) => {
    const slot = layout[index];
    return (counts?.[index] ?? 0) > 0 && slots[slot] ? [{ index, slot, ...slots[slot] }] : [];
  });
}
