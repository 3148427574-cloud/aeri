import puppy from "../../assets/images/puppy.png";
import { cell, type Pet } from "../../systems/animation/animations";
import { puppyPose, puppySize } from "../../systems/animation/puppy";
import type { Season } from "../../systems/companion/decor";

const images = import.meta.glob<string>(["../../assets/studio/room-*.png", "../../assets/motion/*.png"], {
  eager: true, import: "default",
});

export function roomSource(season: Exclude<Season, "auto">, night: boolean, lit: boolean) {
  const prefix = season === "spring" ? "" : season + "-";
  const light = night ? (lit ? "night" : "night-off") : (lit ? "day-on" : "day");
  return images["../../assets/studio/room-" + prefix + light + ".png"];
}

export function petSource(pet: Pet) {
  return pet === "puppy" ? puppy : images["../../assets/motion/" + pet + ".png"];
}

// Both layers share the native pose origin. Reduce the 494×505 master uniformly
// by three, or enlarge a single 48px atlas cell by a whole number.
export function drawIdlePet(
  ctx: CanvasRenderingContext2D, pet: Pet, sprite: HTMLImageElement, accessory: HTMLCanvasElement | undefined,
  center: number, baseline: number, atlasScale: number,
) {
  ctx.save();
  if (pet === "puppy") {
    const pose = puppyPose("idle", 0);
    ctx.translate(center - puppySize / 6, baseline - pose.baseline / 3);
    ctx.scale(1 / 3, 1 / 3);
    ctx.drawImage(sprite, pose.x, pose.y);
  } else {
    ctx.translate(center - cell * atlasScale / 2, baseline - 44 * atlasScale);
    ctx.scale(atlasScale, atlasScale);
    ctx.drawImage(sprite, 0, 0, cell, cell, 0, 0, cell, cell);
  }
  if (accessory) ctx.drawImage(accessory, 0, 0);
  ctx.restore();
}
