import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { actions, cell, sample, sequence, type Action, type Pet } from "../../systems/animation/animations";

import { usePageVisible } from "./usePageVisible";
import puppy from "../../assets/images/puppy.png";
import { paintPuppy, puppySize } from "../../systems/animation/puppy";

const sources = import.meta.glob<string>(["../../assets/motion/*.png", "../../assets/sprites/walk/*.png"], {
  eager: true,
  import: "default",
});
const cache = new Map<string, HTMLImageElement>();
function image(src: string) {
  if (!cache.has(src)) {
    const img = new Image();
    img.src = src;
    cache.set(src, img);
  }
  return cache.get(src)!;
}
// Have the five silhouettes ready before a rapid switch. Load the larger gait
// sequence only when walking, starting with the paw frame needed right now.
image(puppy);
for (const [path, src] of Object.entries(sources)) {
  if (path.includes("/motion/")) image(src);
}
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
function subscribe(onChange: () => void) {
  reduced.addEventListener("change", onChange);
  return () => reduced.removeEventListener("change", onChange);
}
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => reduced.matches);
}

type Props = { pet: Pet; action: Action; name: string };

// Crop at native resolution before scaling. Fractional CSS sizes cannot leak neighbouring cels.
export default function PetSprite({ pet, action, name, frame }: Props & { frame: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = pet === "puppy" ? puppySize : cell;
  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    const dog = pet === "puppy";
    const sheet = image(dog ? puppy : sources["../../assets/motion/" + pet + ".png"]);
    const paws =
      dog && action === "walk"
        ? image(sources["../../assets/sprites/walk/walk_" + frame + ".png"])
        : undefined;
    if (paws && frame === 0) {
      for (const [path, src] of Object.entries(sources)) {
        if (path.includes("/walk/")) image(src);
      }
    }
    const draw = () => {
      if (!sheet.naturalWidth) return;
      ctx.clearRect(0, 0, size, size);
      if (dog) paintPuppy(ctx, sheet, paws?.naturalWidth ? paws : undefined, action, frame);
      else ctx.drawImage(sheet, frame * cell, actions.indexOf(action) * cell, cell, cell, 0, 0, cell, cell);
    };
    draw();
    sheet.addEventListener("load", draw);
    paws?.addEventListener("load", draw);
    return () => {
      sheet.removeEventListener("load", draw);
      paws?.removeEventListener("load", draw);
    };
  }, [pet, action, frame, size]);
  return (
    <canvas
      ref={canvas}
      width={size}
      height={size}
      role="img"
      aria-label={name}
      data-pet={pet}
      data-action={action}
      data-frame={frame}
      style={{
        position: "absolute",
        pointerEvents: "none",
        width: "150%",
        height: "150%",
        left: "-25%",
        bottom: "-9.375%",
        imageRendering: pet === "puppy" ? "auto" : "pixelated",
      }}
    />
  );
}

// The picker owns a local clock and never moves the desktop window.
export function PreviewSprite({ pet, action, name, onDone }: Props & { onDone?: () => void }) {
  const [frame, setFrame] = useState(0);
  const reduce = useReducedMotion();
  const visible = usePageVisible();
  // Both preview hosts key the sprite by pet and action. Preserve the local
  // playhead while hidden, but never count background time toward a clip.
  const elapsed = useRef(0);
  useLayoutEffect(() => {
    if (!visible || (reduce && (!onDone || action === "idle"))) return;
    let last = performance.now();
    const { limit, duration } = sequence(pet, action);
    const end = reduce || action === "sleep" ? duration : limit;
    const timer = window.setInterval(() => {
      const now = performance.now();
      elapsed.current += Math.min(200, now - last);
      last = now;
      if (onDone && elapsed.current >= end) {
        clearInterval(timer);
        onDone();
      } else if (!reduce) setFrame(sample(pet, action, elapsed.current).frame);
    }, 1000 / 30);
    return () => clearInterval(timer);
  }, [pet, action, reduce, onDone, visible]);
  return <PetSprite pet={pet} action={action} name={name} frame={reduce ? 0 : frame} />;
}
