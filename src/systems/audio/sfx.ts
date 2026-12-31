// Frequency, onset and duration (ms), peak before the user's volume, waveform.
type Tone = [number, number, number, number, OscillatorType?];
const tones = {
  pat: [[587, 0, 98, .13], [740, 48, 108, .09]],
  play: [[440, 0, 75, .11, "triangle"], [659, 45, 82, .12], [880, 95, 94, .08]],
  note: [[523, 0, 120, .1], [659, 48, 122, .1], [784, 96, 120, .09]],
  place: [[294, 0, 85, .16, "triangle"], [740, 0, 38, .06]],
  lamp: [[830, 0, 28, .07, "triangle"], [494, 19, 35, .05]],
  focus_done: [[392, 0, 138, .09], [494, 0, 134, .07], [523, 73, 146, .08], [659, 73, 146, .065]],
  flock: [[659, 0, 90, .065], [784, 60, 115, .055]],
} satisfies Record<string, Tone[]>;
export type Sfx = keyof typeof tones;
type State = { enabled: boolean; volume: number; focus: boolean; sleeping: boolean };

export function createSfx(read: () => State) {
  let context: AudioContext | undefined;
  const last = new Map<Sfx, number>();

  // Only trusted input may open/resume the device. Never queue a sound to
  // play later if the OS or autoplay policy keeps the context suspended.
  function unlock(event: Event) {
    if (!event.isTrusted || !read().enabled || typeof AudioContext === "undefined") return;
    try {
      if (!context || context.state === "closed") context = new AudioContext();
      if (context.state !== "running") void context.resume().catch(() => {});
    } catch {
      // Audio output may be unavailable even with a constructor present.
    }
  }

  function canPlay() {
    const { enabled, volume, focus, sleeping } = read();
    return context?.state === "running" && enabled && Number.isFinite(volume) && volume > 0 && !focus && !sleeping;
  }

  function play(id: Sfx) {
    if (!context || !canPlay()) return;
    const { volume } = read();
    const now = performance.now();
    if (now - (last.get(id) ?? -Infinity) < 120) return;
    last.set(id, now);
    try {
      const start = context.currentTime;
      for (const [hz, delay, duration, peak, type = "sine"] of tones[id]) {
        const at = start + delay / 1000, end = at + duration / 1000;
        const osc = context.createOscillator(), env = context.createGain();
        osc.type = type;
        osc.frequency.value = hz;
        env.gain.setValueAtTime(0, at);
        env.gain.linearRampToValueAtTime(peak * Math.min(volume, 1), at + .006);
        env.gain.exponentialRampToValueAtTime(.0001, end - .004);
        env.gain.linearRampToValueAtTime(0, end);
        osc.connect(env);
        env.connect(context.destination);
        osc.start(at);
        osc.stop(end);
      }
    } catch {
      // Losing the device must never interrupt a gesture or a save.
    }
  }
  return { unlock, play, canPlay, ready: () => context?.state === "running" };
}
