import PetAccessory from "./PetAccessory";
import type { Accessory } from "../../systems/companion/accessories";
import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { actions, cell, sample, sequence, type Action, type Pet } from "../../systems/animation/animations";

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

type Props = { preview?: Accessory; pet: Pet; action: Action; name: string };

// Crop at native resolution before scaling. Fractional CSS sizes cannot leak neighbouring cels.
const PetSprite = memo(function PetSprite({ pet, action, name, frame, preview }: Props & { frame: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const painted = useRef("");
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
      if (!sheet.naturalWidth || document.hidden) return;
      // Include late paw-sheet readiness so the first walk frame can finish loading.
      const signature = [pet, action, frame, size, reduced.matches, !!paws?.naturalWidth].join("/");
      if (painted.current === signature) return;
      painted.current = signature;
      ctx.clearRect(0, 0, size, size);
      if (dog) paintPuppy(ctx, sheet, paws?.naturalWidth ? paws : undefined, action, frame);
      else ctx.drawImage(sheet, frame * cell, actions.indexOf(action) * cell, cell, cell, 0, 0, cell, cell);
    };
    draw();
    document.addEventListener("visibilitychange", draw);
    sheet.addEventListener("load", draw);
    paws?.addEventListener("load", draw);
    return () => {
      document.removeEventListener("visibilitychange", draw);
      sheet.removeEventListener("load", draw);
      paws?.removeEventListener("load", draw);
    };
  }, [pet, action, frame, size]);
  const style = {
    position: "absolute",
    pointerEvents: "none",
    width: "150%",
    height: "150%",
    left: "-25%",
    bottom: "-9.375%",
  } as const;
  return (
    <>
      <canvas
        ref={canvas}
        width={size}
        height={size}
        role="img"
        aria-label={name}
        data-pet={pet}
        data-action={action}
        data-frame={frame}
        style={{ ...style, imageRendering: pet === "puppy" ? "auto" : "pixelated" }}
      />
      <PetAccessory {...{ pet, action, frame, size, style, preview }} />
    </>
  );
});
export default PetSprite;

// The picker owns a local clock and never moves the desktop window.
type PreviewProps = Props & { visible: boolean; onDone?: () => void };
export function PreviewSprite({ pet, action, name, visible, onDone, preview }: PreviewProps) {
  const [frame, setFrame] = useState(0);
  const reduce = useReducedMotion();
  // Both preview hosts key the sprite by pet and action. Preserve the local
  // playhead while hidden, but never count background time toward a clip.
  const elapsed = useRef(0);
  useLayoutEffect(() => {
    if (!visible || (reduce && (!onDone || action === "idle"))) return;
    const started = performance.now() - elapsed.current;
    const { limit, duration } = sequence(pet, action);
    const end = reduce || action === "sleep" ? duration : limit;
    let timer: number;
    // Wake only at a frame boundary. Measuring from the start absorbs late
    // callbacks without stretching the gait or drifting from room movement.
    function tick() {
      const position = performance.now() - started;
      if (onDone && position >= end) {
        onDone();
        return;
      }
      const { frame, remaining } = sample(pet, action, position);
      if (!reduce) setFrame(frame);
      timer = window.setTimeout(tick, Math.ceil(reduce ? end - position : remaining));
    }
    tick();
    return () => {
      window.clearTimeout(timer);
      elapsed.current = performance.now() - started;
    };
  }, [pet, action, reduce, onDone, visible]);
  return <PetSprite preview={preview} pet={pet} action={action} name={name} frame={reduce ? 0 : frame} />;
}
