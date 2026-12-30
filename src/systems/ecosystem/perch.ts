// Points always refer to the centre of the paws, in global logical pixels.
export type Point = { x: number; y: number };
export type Rect = { left: number; right: number; top: number; bottom: number };
export type Ledge = Rect & { id: number; originLeft?: number };
export type Scene = {
  ledges: Ledge[];
  obstacles?: Ledge[];
  cursor: Point | null;
  workArea: Rect;
  petRect: Point & { width: number; height: number; scaleFactor: number };
};
export type Direction = 1 | -1;
export type Pose = "free" | "standing" | "perch_sit" | "charge" | "flight" | "land" | "fall";

const clamp = (v: number, min: number, max: number) => Math.round(Math.max(min, Math.min(v, max)));
const supports = (l: Ledge, x: number) => l.left + 16 <= x && x <= l.right - 16;
const origin = (l: Ledge) => l.originLeft ?? l.left;

export function snap(p: Point, ledges: Ledge[]) {
  return ledges.filter((l) => supports(l, p.x) && Math.abs(l.top - p.y) <= 28)
    .sort((a, b) => Math.abs(a.top - p.y) - Math.abs(b.top - p.y))[0];
}

export function below(p: Point, ledges: Ledge[], work: Rect): Ledge {
  return ledges.filter((l) => supports(l, p.x) && l.top > p.y && l.top <= work.bottom)
    .sort((a, b) => a.top - b.top)[0] ?? { ...work, top: work.bottom, id: -1 };
}

// Subtract any foreground intervals that cross this horizontal slice.
export function exposed(edge: Rect, covers: Rect[]) {
  let spans = [{ left: edge.left, right: edge.right }];
  for (const c of covers) {
    if (c.top > edge.top || c.bottom <= edge.top) continue;
    spans = spans.flatMap(({ left, right }) => [
      { left, right: Math.min(right, c.left) }, { left: Math.max(left, c.right), right },
    ]).filter((s) => s.left < s.right);
  }
  return spans;
}

export type Arc = { from: Point; to: Point; height: number; duration: number };
export function leapArc(from: Point, to: Point): Arc {
  const reach = Math.min(1, Math.abs(from.x - to.x) / 352);
  return { from, to, height: Math.round(28 + reach * 20), duration: Math.round(480 + reach * 160) };
}

export function sampleLeap({ from, to, duration, height }: Arc, elapsed: number, bounds: Rect): Point {
  const t = Math.min(1, Math.max(0, elapsed / duration));
  // Solve for a single quadratic with the desired vertex even on unequal ledges.
  const peak = Math.min(from.y, to.y) - height;
  const h = Math.sqrt(from.y - peak) * (1 - t) - Math.sqrt(to.y - peak) * t;
  return {
    x: clamp(from.x + t * (to.x - from.x), bounds.left, bounds.right),
    y: clamp(peak + h * h, bounds.top, bounds.bottom),
  };
}

export function leapTarget(source: Ledge, p: Point, dir: Direction, ledges: Ledge[], bounds: Rect, size: number, windows?: Ledge[]) {
  const gap = (l: Ledge) => dir === 1 ? l.left - source.right : source.left - l.right;
  const choices = ledges.filter((l) =>
    l.id !== source.id && gap(l) >= 36 && gap(l) <= 320 && Math.abs(l.top - p.y) <= 180 &&
    l.right - l.left >= 32,
  ).sort((a, b) => gap(a) - gap(b));
  for (const target of choices) {
    const x = dir === 1 ? target.left + 16 : target.right - 16;
    const arc = leapArc(p, { x, y: target.top });
    if (x < bounds.left || x > bounds.right || Math.min(p.y, target.top) - arc.height < bounds.top) continue;
    // CoreGraphics returns front-to-back geometry. A background window
    // behind both endpoints cannot obstruct the jump.
    const last = windows ? Math.max(windows.findIndex(l => l.id === source.id),
      windows.findIndex(l => l.id === target.id)) : -1;
    const front = windows && last >= 0 ? windows.slice(0, last) : ledges;
    const obstacles = front.filter((l) => l.id !== source.id && l.id !== target.id)
      .map((l) => ({ ...l, bottom: l.bottom + size }));
    // Sweep a paw-width corridor through the arc, including head clearance.
    let clear = true;
    for (let t = 0; t <= arc.duration && clear; t += 8) {
      const at = sampleLeap(arc, t, bounds);
      const slice = { left: at.x - 16, right: at.x + 16, top: at.y, bottom: at.y };
      clear = exposed(slice, obstacles).some((s) => s.left === slice.left && s.right === slice.right);
    }
    if (clear) return { arc, target };
  }
}

// The transparent host is taller and wider than the pet. Move the host first,
// then consume its spare padding near monitor edges to keep the paws exact.
export function placement(p: Point, scene: Scene, foot: Point) {
  const { workArea: r, petRect: w } = scene;
  const x = clamp(p.x - foot.x, r.left, r.right - w.width);
  const y = clamp(p.y - foot.y, r.top, r.bottom - w.height);
  return { x, y, offsetX: p.x - x - foot.x, offsetY: p.y - y - foot.y };
}

type Flight = { arc: Arc; target: Ledge; elapsed: number };
export class Perch {
  point: Point;
  pose: Pose = "free";
  anchor?: { ledge: Ledge; offset: number };
  flight?: Flight;
  private rest = 0;
  private cooldown = 0;
  private dropping = false;
  private settling = false;

  constructor(point: Point) {
    this.point = point;
  }

  attach(l: Ledge, x = this.point.x) {
    this.anchor = { ledge: l, offset: x - origin(l) };
    this.rest = 0;
    this.settling = true;
    this.pose = "standing";
  }

  // Re-resolve the original window-relative position, never the first remaining
  // fragment. Losing support under the paws starts a downward search.
  private resolve(ledges: Ledge[], bounds: Rect) {
    const a = this.anchor!;
    const ledge = a.ledge.id === -1 ? { ...bounds, top: bounds.bottom, id: -1 } :
      ledges.find((l) => l.id === a.ledge.id && supports(l, origin(l) + a.offset));
    if (!ledge || ledge.top < bounds.top || ledge.top > bounds.bottom ||
        origin(ledge) + a.offset < bounds.left || origin(ledge) + a.offset > bounds.right) {
      const x = clamp(this.point.x, bounds.left, bounds.right);
      this.attach(below({ ...this.point, x }, ledges, bounds), x);
      this.dropping = true;
    } else a.ledge = ledge;
  }

  step(dt: number, ledges: Ledge[], bounds: Rect, size: number, dir: Direction, dx: number, roll: number, windows?: Ledge[]) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    const f = this.flight;
    if (f) {
      if (!ledges.some((l) => l.id === f.target.id && supports(l, origin(l) + f.arc.to.x - origin(f.target)))) {
        this.flight = undefined;
        this.attach(below(this.point, ledges, bounds));
        this.dropping = true;
        this.pose = "fall";
        return dir;
      }
      f.elapsed += dt;
      const t = f.elapsed - 133;
      if (t < 0) return dir;
      this.pose = t < f.arc.duration ? "flight" : "land";
      this.point = sampleLeap(f.arc, t, bounds);
      if (t >= f.arc.duration + 100) {
        this.flight = undefined;
        this.attach(f.target);
        this.resolve(ledges, bounds);
      }
      return dir;
    }
    if (!this.anchor) return dir;
    this.resolve(ledges, bounds);
    const { ledge, offset } = this.anchor;
    const target = { x: origin(ledge) + offset, y: ledge.top };
    const p = this.point;
    if (target.x !== p.x || target.y !== p.y) {
      const approach = (v: number, goal: number) => v + Math.sign(goal - v) *
        Math.min(Math.abs(goal - v), Math.ceil(Math.abs(goal - v) * Math.min(1, dt / 110)));
      this.point = { x: approach(p.x, target.x), y: approach(p.y, target.y) };
      this.pose = this.dropping ? "fall" : "standing";
      return dir;
    }
    this.dropping = this.settling = false;
    this.rest = dx ? 0 : this.rest + dt;
    this.pose = this.rest >= 900 && ledge.id !== -1 ? "perch_sit" : "standing";
    if (!dx) return dir;
    const left = Math.max(bounds.left, ledge.left + 16);
    const right = Math.min(bounds.right, ledge.right - 16);
    if (left >= right) return dir;
    const x = clamp(p.x + dx * dir, left, right);
    this.point = { x, y: p.y };
    this.anchor.offset = x - origin(ledge);
    if (dir === 1 ? x < right : x > left) return dir;
    if (ledge.id !== -1 && !this.cooldown && roll < 0.18) {
      const jump = leapTarget(ledge, this.point, dir, ledges, bounds, size, windows);
      if (jump) {
        this.flight = { ...jump, elapsed: 0 };
        this.cooldown = 12000;
        this.pose = "charge";
        return dir;
      }
    }
    return dir === 1 ? -1 : 1;
  }

  get busy() {
    return !!this.flight || this.settling || this.dropping;
  }
}
