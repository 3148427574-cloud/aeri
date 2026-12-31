import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { Action, Pet } from "../../systems/animation/animations";
import { accessoryPose, type Accessory } from "../../systems/companion/accessories";
import { useDecorStore } from "../../stores/useDecorStore";

const palette: Record<string, string> = {
  "#": "#2A2220", p: "#ffb6ce", P: "#ed789e", w: "#fff1eb",
  g: "#ffd354", G: "#e3912f", y: "#fff4a2", h: "#ffffff",
  l: "#a7df69", L: "#53ae68", m: "#e2f8a2",
  r: "#e54d45", R: "#ad3440", s: "#ff9273", d: "#30304dbd",
};
const art: Record<Accessory, string[]> = {
  sakura_clip: [
    "...###...",
    "..#wpP#..",
    ".##ppp##.",
    "#wpPgPpp#",
    "#ppgygpp#",
    ".#ppgpp#.",
    ".#wpPpp#.",
    "..#####..",
  ],
  red_scarf: [
    "..###............",
    ".#ssr####....###.",
    ".#rrrssrr####sr#.",
    "..#RRrrrrrrrrr#..",
    ".#srR###RRRRR#...",
    "#srR#...#####....",
    "#rR#.............",
    ".##..............",
  ],
  clover: [
    "..##..##..",
    ".#ml##ml#.",
    ".#ll#llL#.",
    "..#lLlL#..",
    ".##LllL##.",
    "#mlLlLllL#",
    "#llL#LlLL#",
    ".##.#l###.",
    "....#l#...",
    ".....#....",
  ],
  shades: [
    "..#######.#######",
    "###dhddd##dhddd##",
    "..#hdddd#.#hddd#.",
    "...#ddd#...#dd#..",
    "....###.....##...",
  ],
  crown: [
    ".....#.....",
    "#...#y#...#",
    "#y#.#g#.#y#",
    "#gg#ygy#gg#",
    ".#ggggggg#.",
    ".#yGgPgyG#.",
    ".#GGGGGGG#.",
    "..#######..",
  ],
};

// Fold the scarf tail sideways when the chin rests on the paws.
const tucked = [
  "..###............",
  ".#srr####....###.",
  ".#Rrrssrr####sr#.",
  "#sr##RRrrrrrrr#..",
  ".##..#########...",
];

function draw(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, unit: number) {
  for (let j = 0; j < rows.length; j++) {
    for (let i = 0; i < rows[j].length; i++) {
      const color = rows[j][i];
      if (color === ".") continue;
      ctx.fillStyle = palette[color];
      ctx.fillRect(x + i * unit, y + j * unit, unit, unit);
    }
  }
}

export function AccessoryIcon({ id }: { id: Accessory }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.clearRect(0, 0, 36, 24);
    const rows = art[id], unit = 2;
    draw(ctx, rows, (36 - rows[0].length * unit) / 2, (24 - rows.length * unit) / 2, unit);
  }, [id]);
  return <canvas aria-hidden ref={ref} width={36} height={24} />;
}

type Props = {
  pet: Pet;
  action: Action;
  frame: number;
  size: number;
  style: CSSProperties;
  preview?: Accessory;
};
export default function PetAccessory({ pet, action, frame, size, style, preview }: Props) {
  const worn = useDecorStore((s) => s.data.wearing?.[pet]);
  const id = preview ?? worn;
  const ref = useRef<HTMLCanvasElement>(null);
  const pose = id && accessoryPose(pet, id, action, frame);
  useLayoutEffect(() => {
    if (!id || !pose) return;
    const ctx = ref.current!.getContext("2d")!;
    ctx.clearRect(0, 0, size, size);
    draw(ctx, pose.tuck ? tucked : art[id], pose.x, pose.y, pose.unit);
  }, [id, pose, size]);
  if (!pose) return null;
  return <canvas ref={ref} aria-hidden data-accessory={id} width={size} height={size}
    style={{ ...style, imageRendering: "pixelated" }} />;
}
