// Atlas rows in drawing order. Holds are milliseconds, shared by the studio and desktop.
const hold = (count: number, ms: number) => Array<number>(count).fill(ms);
export const CLIPS = {
  idle: {
    label: "待机",
    frames: [470, 220, 200, 280, 230, 100, 240, 260, 250, 210, 250, 350],
    cycles: Infinity,
  },
  walk: { label: "走路", frames: hold(8, 90), cycles: 3 },
  bounce: { label: "跳跃", frames: [80, 65, 55, 50, 60, 85, 70, 50, 45, 70, 80, 120], cycles: 1 },
  sleep: { label: "睡觉", frames: hold(12, 350), cycles: 3 },
  thinking: { label: "思考", frames: hold(12, 155), cycles: 2 },
  talking: { label: "说话", frames: [190, 130, 110, 140, 180, 100, 110, 130], cycles: 3 },
  happy: { label: "开心", frames: hold(12, 100), cycles: 1 },
  wag_tail: { label: "撒娇", frames: hold(12, 80), cycles: 2 },
  excited: { label: "兴奋", frames: hold(16, 75), cycles: 1 },
  curious_look: { label: "好奇", frames: hold(12, 140), cycles: 1 },
  ear_droop: { label: "委屈", frames: hold(10, 170), cycles: 1 },
  shiver: { label: "发抖", frames: hold(8, 70), cycles: 2 },
  stretch: { label: "伸懒腰", frames: [100, 90, 90, 120, 180, 280, 280, 180, 120, 90, 90, 100], cycles: 1 },
};

export const pets = ["puppy", "cat", "bunny", "panda", "chick"] as const;
export type Pet = (typeof pets)[number];
export type Action = keyof typeof CLIPS;
export const actions = Object.keys(CLIPS) as Action[];
export const quickActions = ["idle", "walk", "bounce", "happy", "wag_tail", "thinking", "stretch", "sleep"] as const satisfies readonly Action[];

export function pickRandomAction(current: Action, random = Math.random): Action {
  const candidates = actions.filter((id) => id !== "idle" && id !== current);
  const r = random();
  const value = Number.isFinite(r) ? Math.max(0, Math.min(r, 1 - Number.EPSILON)) : 0;
  return candidates[Math.floor(value * candidates.length)];
}

export const petId = (name: string): Pet => pets.find((id) => id === name) ?? "puppy";
export const cell = 48;
const overrides: Partial<Record<Pet, Partial<Record<Action, number[]>>>> = {
  puppy: { walk: hold(17, 75), bounce: hold(8, 80) },
  bunny: { walk: [95, 70, 65, 75, 80, 65, 65, 95] },
  panda: { walk: hold(8, 130), bounce: hold(12, 85) },
  chick: { walk: hold(8, 60), bounce: [70, 60, 60, 60, 90, 115, 105, 85, 55, 70, 70, 100] },
};
export function sequence(pet: Pet, action: Action) {
  const frames = overrides[pet]?.[action] ?? CLIPS[action].frames;
  const duration = frames.reduce((total, ms) => total + ms, 0);
  const cycles = pet === "puppy" && action === "walk" ? 2 : CLIPS[action].cycles;
  return { frames, duration, limit: action === "sleep" ? 10000 : duration * cycles };
}

export function sample(pet: Pet, action: Action, elapsed: number) {
  const { frames, duration, limit } = sequence(pet, action);
  let remainder = elapsed % duration;
  let frame = 0;
  while (frame < frames.length - 1 && remainder >= frames[frame]) {
    remainder -= frames[frame++];
  }
  return { frame, remaining: frames[frame] - remainder, finished: elapsed >= limit };
}
