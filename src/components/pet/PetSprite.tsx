import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  actions,
  cell,
  pets,
  sample,
  sequence,
  type Action,
  type Pet,
} from "../../systems/animation/animations";

const sources = import.meta.glob<string>("../../assets/motion/*.png", { eager: true, import: "default" });
const sheets = new Map(
  pets.map((pet) => {
    const image = new Image();
    image.src = sources["../../assets/motion/" + pet + ".png"];
    return [pet, image];
  }),
);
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
  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    const sheet = sheets.get(pet)!;
    const draw = () => {
      ctx.clearRect(0, 0, cell, cell);
      ctx.drawImage(sheet, frame * cell, actions.indexOf(action) * cell, cell, cell, 0, 0, cell, cell);
    };
    if (sheet.complete && sheet.naturalWidth) draw();
    else sheet.addEventListener("load", draw);
    return () => sheet.removeEventListener("load", draw);
  }, [pet, action, frame]);
  return (
    <canvas
      ref={canvas}
      width={cell}
      height={cell}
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
        imageRendering: "pixelated",
      }}
    />
  );
}

// The picker owns a local clock and never moves the desktop window.
export function PreviewSprite({ pet, action, name, onDone }: Props & { onDone: () => void }) {
  const [frame, setFrame] = useState(0);
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    if (reduce && action === "idle") return;
    let elapsed = 0;
    let last = performance.now();
    const { limit, duration } = sequence(pet, action);
    const end = reduce || action === "sleep" ? duration : limit;
    const timer = window.setInterval(() => {
      const now = performance.now();
      elapsed += Math.min(200, now - last);
      last = now;
      if (elapsed >= end) {
        clearInterval(timer);
        onDone();
      } else if (!reduce) setFrame(sample(pet, action, elapsed).frame);
    }, 1000 / 30);
    return () => clearInterval(timer);
  }, [pet, action, reduce, onDone]);
  return <PetSprite pet={pet} action={action} name={name} frame={reduce ? 0 : frame} />;
}
