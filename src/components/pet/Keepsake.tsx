import type { Pet } from "../../systems/animation/animations";
import { keepsakes } from "../../systems/companion/wishes";

// Small hand-drawn tiles. Each character occupies one pixel on the 16×16 grid.
type Item = (typeof keepsakes)[Pet][number];
const ink: Record<string, string> = {
  x: "#50344a",
  w: "#fffafa",
  c: "#ffe5ae",
  b: "#c18152",
  m: "#844541",
  y: "#ffca45",
  a: "#ff912d",
  o: "#e9592f",
  r: "#e54057",
  p: "#ff8891",
  l: "#ffc6bb",
  d: "#43486a",
  s: "#7680b1",
  t: "#77d7ed",
  u: "#398cce",
  h: "#cbf9fc",
  g: "#388064",
  v: "#84bf54",
  i: "#d1e675",
  e: "#7484a8",
};
const art: Record<Item, string[]> = {
  飞盘: [
    "......xxxxxx",
    "...xxxppppprxx",
    "..xppwxxxxpprrx",
    ".xpwxxrrrrxxprx",
    "xppxrrpppprrxrx",
    "xprrxxxxxxxrrrx",
    "xrrrrrrrrrrrxx",
    ".xmrrrrrrxxx",
    "..xxxxxxx",
  ],
  骨头: [
    "..........xxx",
    ".........xwwcx",
    ".........xwwcx",
    "........xwwcxx",
    ".......xwwcwwwx",
    "......xwwccwwcx",
    "..xxx.xwwcbcccx",
    ".xwwwxwwcbxxxx",
    "xwwwwwwcbx",
    "xcccwwcbx",
    ".xxwwccx",
    ".xwwccxx",
    ".xwccbxx",
    "..xxxx",
  ],
  铃铛: [
    ".....xxxx",
    "....xyccyx",
    "....xa..ax",
    "...xxxyyxxx",
    "..xyccyyyyax",
    ".xycwyyyyyaax",
    ".xywyyyyyyaax",
    ".xyyyyyyaaaax",
    ".xaaaaaaaaoox",
    "xyyyyyyyyyyaax",
    "xaaaaaaaaaaaox",
    ".xxxxxmmxxxxx",
    ".....xyax",
    "......xx",
  ],
  毛线球: [
    "....xxxxx",
    "..xxlppppxx",
    ".xplrrpppprx",
    ".xlprrxxpprx",
    "xlprrppprxprx",
    "xprpllpprrprx",
    "xprlppprrppmx",
    "xrppprrrpprmx",
    ".xrrrppprrmx",
    ".xmppprrrmrx..x",
    "..xxrrrmmx.rxrx",
    "....xxxxx...xx",
  ],
  小鱼干: [
    ".......xxxx",
    ".....xxcyyyxx",
    ".xx.xccyyyyyax",
    ".xyxcyyyayxyyax",
    ".xayyyayaayyyax",
    "..xayyayaaaaoxx",
    ".xayaaaaoooxx",
    ".xyxxooooxx",
    ".xx..xxxx",
  ],
  暖垫: [
    ".xxx......xxx",
    "xlpxxxxxxxplx",
    "xlppppppppplx",
    ".xprrppprrpx",
    ".xprpwwwprpx",
    ".xprpwwwprpx",
    ".xprrppprrpx",
    "xrppppppppprx",
    "xprrrrrrrrrpx",
    "xxxxxxxxxxxxx",
  ],
  胡萝卜: [
    "...........xx",
    ".......xx.xivx",
    "......xivxxvgx",
    "......xvgxvgxx",
    ".....xxxgvxxivx",
    "....xccaxxvvggx",
    "...xcayaaoxxxx",
    "...xaaoaaox",
    "..xcaayaaox",
    "..xyaoaaox",
    ".xcyaaaox",
    ".xyaooxx",
    "xyaaox",
    "xaoxx",
    "xxx",
  ],
  蒲公英: [
    ".....eee",
    "...eehwhee",
    "..ewwwhwwwe",
    ".ehwhwwwhewhe",
    ".ewwhyyyhwwhe",
    "..ehwyaywhee",
    ".ewwhyyyhwwe",
    "..eehwhwhee",
    "....eehee",
    "......gg",
    "..gg..gv",
    "..givggv.gg",
    "...ggvg.gvig",
    ".....ggvgg",
    "......gg",
  ],
  蝴蝶结: [
    ".xxx......xxx",
    "xlppxx..xxpplx",
    "xlppprxxrppplx",
    "xppprxxxxrpppx",
    "xprrxlpprxrrpx",
    "xppprxrrxrpppx",
    "xrrrxxxxxxrrrx",
    ".xxxrpprrrxxx",
    "...xprx.xrpx",
    "..xprrx.xrrpx",
    "..xxrx...xrxx",
    "....x.....x",
  ],
  竹笋: [
    ".......xx",
    "......xigx",
    ".....xvvx",
    "....xvivgx",
    "....xvgvgx",
    "...xivxvgx",
    "..xivgxxvgx",
    "..xvgxivvgx",
    ".xivxiiivvgx",
    ".xvgxvgxxvgx",
    "xvgxivvvgxggx",
    "xgviiiivvvggx",
    "xgycccyyyyaax",
    ".xxxxxxxxxxx",
  ],
  饭团: [
    ".....xxxx",
    "....xwwwwx",
    "...xwwwwwwx",
    "..xwwcwwwwwx",
    "..xwwwwwwcwx",
    ".xwwwwwcwwwwx",
    ".xwwwwwwwwwwx",
    "xwwwxxxxxxwwwx",
    "xwwcxdsddxwwwx",
    "xwwcxdssdxwccx",
    "xcccxdxddxcccx",
    ".xxxxxxxxxxxx",
  ],
  竹枕: [
    ".xxxxxxxxxxxx",
    "xiiiiviiiivivx",
    "xvvvvgvvvvgvvx",
    "xiiivgiiiigivx",
    "xvyvvgyvvvgvvx",
    "xvvvvgvvvvgvvx",
    "xiiivgiiiigivx",
    "xggggxggggxggx",
    ".xxxxxxxxxxxx",
  ],
  瓜子: [
    "........xx",
    ".......xsx",
    ".....xxsdx",
    "....xwsddx",
    "...xwdsddx",
    "..xwdssddx",
    ".xwsdsdddx",
    ".xwdsdddx",
    "xwdsdsddx",
    "xsddsddx",
    "xddssddx",
    ".xddxxx",
    "..xx",
  ],
  羽毛: [
    "........xxxx",
    "......xxwhhx",
    ".....xwhhtux",
    "....xwwhhtux",
    "....xwhhtux",
    "...xwhhtuuux",
    "..xwhhtttux",
    "..xhhtttux",
    ".xwhtutux",
    ".xhtuxxx",
    ".xtux",
    "xux",
    "xx",
  ],
  蛋壳帽: [
    ".....xxxx",
    "...xxwwwwxx",
    "..xwwwwwwwwx",
    ".xwwwwwwwwccx",
    ".xwwcwwwwwwcx",
    "xwwwwwwwcwwccx",
    "xwwwxwwwwwwccx",
    "xwwxcxwwwwxccx",
    "xwx..xcwwx.xcx",
    "xx....xcx...xx",
    ".......x",
  ],
};

function tile(rows: string[]) {
  const height = rows.length;
  const top = Math.floor((16 - height) / 2);
  const width = Math.max(...rows.map((r) => r.length));
  const paths: Record<string, string> = {};
  rows.forEach((row, y) =>
    [...row].forEach((color, x) => {
      if (color === ".") return;
      paths[color] =
        (paths[color] ?? "") + "M" + (x + Math.floor((16 - width) / 2)) + " " + (y + top) + "h1v1h-1z";
    }),
  );
  return {
    outlines: Object.entries(paths),
    paths: Object.entries(paths).map(([color, d]) => <path key={color} d={d} fill={ink[color]} />),
    // Leave one pixel below the art for a shadow when placed in the room.
    drop: 15 - (top + height),
  };
}
const tiles = new Map(Object.entries(art).map(([name, rows]) => [name, tile(rows)]));

export function drawKeepsake(
  ctx: CanvasRenderingContext2D, pet: Pet, index: number, x: number, y: number, scale: number, grounded = false,
) {
  const icon = tiles.get(keepsakes[pet][index])!;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (grounded) ctx.translate(0, icon.drop);
  for (const [color, d] of icon.outlines) {
    ctx.fillStyle = ink[color];
    ctx.fill(new Path2D(d));
  }
  ctx.restore();
}

type Props = { pet: Pet; index: number; size?: number; grounded?: boolean };
export default function Keepsake({ pet, index, size = 32, grounded = false }: Props) {
  const icon = tiles.get(keepsakes[pet][index])!;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {grounded ? <g transform={`translate(0 ${icon.drop})`}>{icon.paths}</g> : icon.paths}
    </svg>
  );
}
