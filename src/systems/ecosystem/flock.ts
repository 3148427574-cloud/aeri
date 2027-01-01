import { pets, sample, type Action, type Pet } from "../animation/animations.ts";
import type { Direction, Point } from "./perch";

// Store exclusions so switching the lead automatically frees its previous slot.
export function companions(main: string, requested: readonly string[]): Pet[] {
  return pets.filter(id => id !== main && requested.includes(id)).slice(0, 4);
}

export function roster(main: string, enabled: boolean, home: readonly Pet[]) {
  // Fix the four selectable slots before exclusions so a custom lead gets no hidden substitute.
  return enabled ? companions(main, pets).filter(id => !home.includes(id)) : [];
}

// Coordinates are paw centres, never host origins. Bounds describe the usable
// interval of a single visible ledge fragment (or the monitor for free pets).
export type Member = Point & {
  id: Pet; facing: Direction; action: Action; surface: number; left: number; right: number;
  energy: number; lively: boolean; busy: boolean; dragging: boolean; chat: boolean;
  focus: boolean; sleeping: boolean;
};
export type Pair = {
  kind: "play" | "chase" | "snuggle";
  a: Member; b: Member; start: number; duration: number;
  direction: Direction; travel: number; gap: number; approach: number;
};
export type Flock = { pairs: Pair[]; until: number };
export type Step = Point & {
  action: Action; facing: Direction; frame: number; heart?: number; kind: Pair["kind"]; sizeLimit: number;
};
export const cooldown = 20_000;
export const emptyFlock = (): Flock => ({ pairs: [], until: 0 });
const available = (m: Member, napping = false) =>
  !m.busy && !m.dragging && !m.chat && !m.focus && (!m.sleeping || napping);
const energetic = (m: Member) => m.lively || m.id === "puppy" || m.id === "chick";
export const includesPet = (p: Pair, id: Pet) => p.a.id === id || p.b.id === id;

function encounter(a: Member, b: Member, all: Member[], now: number, night: boolean, roll: number): Pair | undefined {
  const distance = b.x - a.x;
  if (a.id === b.id || distance < 48 || distance > 240 || a.surface !== b.surface ||
      Math.abs(a.y - b.y) > 24 || !available(a) || !available(b)) return;
  let left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
  // Reserve the corridor before choosing a leader. Never run through a third pet.
  for (const other of all) {
    if (other === a || other === b || Math.abs(other.y - a.y) > 72) continue;
    // Split empty space so two simultaneous chases cannot meet head-on.
    if (other.x < a.x) left = Math.max(left, Math.ceil((other.x + a.x + 84) / 2));
    else if (other.x > b.x) right = Math.min(right, Math.floor((b.x + other.x - 84) / 2));
    else return;
  }
  if (a.x < left || b.x > right) return;
  const direction = right - b.x >= a.x - left ? 1 : -1;
  const room = direction === 1 ? right - b.x : a.x - left;
  const sleepy = night || Math.min(a.energy, b.energy) <= 0.4;
  const chase = roll < (energetic(a) || energetic(b) ? 0.82 : 0.28) * (distance <= 72 ? 0.25 : 1);
  const kind = sleepy ? "snuggle" : room >= 90 && chase ? "chase" : "play";
  const gap = kind === "chase" ? 84 : kind === "play" ? 72 : 50;
  if (kind !== "chase" && distance < gap && (a.x - left < (gap-distance)/2 || right - b.x < (gap-distance)/2)) return;
  const approach = Math.max(320, Math.round(Math.abs(distance - gap) * 7));
  const run = 3000 + Math.round(2000 * roll);
  const duration = kind === "chase" ? run + 1100 : approach * 2 + (sleepy ? 10300 : 3300);
  return { a, b, kind, direction, start: now, duration, gap, approach, travel: Math.min(room, Math.round(run * 0.083)) };
}

// Only the main window schedules. All windows sample the same immutable plan
// locally, so timer jitter cannot accumulate into a shrinking chase gap.
export function advanceFlock(state: Flock, members: Member[], now: number, night: boolean,
  roll: number, quiet = false): Flock {
  const muted = quiet || members.some(m => m.focus);
  const valid = (initial: Member, pair: Pair) => members.some(m => m.id === initial.id &&
    available(m, pair.kind === "snuggle" && m.action === "sleep") &&
    m.surface === initial.surface && m.left === initial.left && m.right === initial.right &&
    Math.abs(m.y - initial.y) <= 24);
  const pairs = state.pairs.filter(p => !muted && now < p.start + p.duration && valid(p.a, p) && valid(p.b, p));
  if (pairs.length < state.pairs.length) return { pairs, until: now + cooldown };
  if (muted || pairs.length || now < state.until) return state;
  const sorted = [...members].sort((a,b) => a.x - b.x);
  for (const a of sorted) {
    if (pairs.some(p => includesPet(p, a.id))) continue;
    for (const b of sorted) {
      if (pairs.some(p => includesPet(p, b.id))) continue;
      const plan = encounter(a, b, members, now, night, roll);
      if (plan) {
        pairs.push(plan);
        break;
      }
    }
  }
  return { pairs, until: state.until };
}

export function samplePair(p: Pair, id: Pet, now: number): Step | undefined {
  const t = now - p.start;
  if (t < 0 || t >= p.duration || !includesPet(p, id)) return;
  const { a, b, kind, direction, gap, approach } = p;
  const first = a.id === id;
  const self = first ? a : b;
  let facing: Direction = first ? 1 : -1;
  let action: Action = "walk";
  let elapsed = t, heart: number | undefined;
  const run = p.duration - 1100;
  const progress = kind === "chase" ? Math.min(1, t / (run * 0.6))
    : Math.min(1, t / approach, (p.duration - t) / approach);
  const separation = b.x - a.x + (gap - (b.x - a.x)) * progress;
  let x: number;
  if (kind === "chase") {
    facing = direction;
    const following = first === (direction === 1);
    const closing = following ? b.x - a.x - separation : 0;
    x = self.x + direction * (p.travel * Math.min(1, t / run) + closing);
    if (t >= run) {
      action = "happy";
      elapsed -= run;
    }
  } else {
    const remaining = p.duration - t;
    const delta = (b.x - a.x - gap) / 2;
    x = self.x + facing * delta * progress;
    if (progress < 1) {
      if ((remaining < approach) !== (delta < 0)) facing = first ? -1 : 1;
    } else {
      elapsed = t - approach;
      if (kind === "play") {
        if (elapsed < 1000) action = "wag_tail";
        else if (elapsed < 2000) { action = "bounce"; elapsed -= 1000; }
        else { action = "happy"; elapsed -= 2000; }
        if (first) heart = gap / 2;
      } else {
        elapsed -= first ? 0 : 360;
        action = elapsed < 0 ? "idle" : elapsed < 1720 ? "stretch" : "sleep";
        if (action === "sleep") elapsed -= 1720;
      }
    }
  }
  const y = self.y + ((a.y + b.y) / 2 - self.y) * Math.min(1, t / 400);
  const sizeLimit = Math.min(80, Math.round(separation * (kind === "snuggle" ? 1.06 : 0.98)));
  return { x: Math.round(x), y: Math.round(y), action, facing, heart, kind, sizeLimit,
    frame: sample(id, action, Math.max(0, elapsed)).frame };
}
