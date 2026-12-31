import type { Season } from "../companion/decor";

export const ambientLabels = {
  off: "关闭", auto: "跟随季节", breeze: "微风落叶", rain: "窗外细雨", hearth: "冬夜壁炉", crickets: "夏夜虫鸣",
};
export type AmbientMode = keyof typeof ambientLabels;
export type AmbientScene = Exclude<AmbientMode, "off" | "auto">;
export type AmbientPreferences = {
  ambientMode: AmbientMode;
  ambientVolume: number;
  ambientFocusOnly: boolean;
};
export const ambientDefaults: AmbientPreferences = {
  ambientMode: "off", ambientVolume: .35, ambientFocusOnly: true,
};
export const isAmbientMode = (v: unknown): v is AmbientMode =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(ambientLabels, v);
export const isAmbientVolume = (v: unknown): v is number =>
  typeof v === "number" && v >= 0 && v <= 1;

export function resolveAmbientScene(mode: AmbientMode, season: Season, night: boolean): AmbientScene | null {
  if (mode === "off") return null;
  if (mode !== "auto") return mode;
  if (season === "summer") return night ? "crickets" : "rain";
  return season === "winter" ? "hearth" : "breeze";
}

type State = AmbientPreferences & {
  season: Season;
  night: boolean;
  focus: boolean;
  sleeping: boolean;
  preview: boolean;
};

// A white noise loop has no boundary transient. Colour it downstream so the
// filters retain their history across the wrap, even in a throttled webview.
function noise(ctx: AudioContext) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
}

// A second, independent loop of sparse grains, silent at both ends. A short
// raised-cosine attack keeps even the smallest ember from starting with a step.
function grains(ctx: AudioContext, insects: boolean) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.floor(rate * 17.3), rate);
  const samples = buffer.getChannelData(0);
  for (let at = .35; at < buffer.duration - .6; at += .8 + Math.random() * 2.2) {
    const count = insects ? 3 + Math.floor(Math.random() * 3) : 1;
    const hz = 3000 + Math.random() * 750;
    const length = Math.floor(rate * (insects ? .047 : .018 + Math.random() * .035));
    const peak = (.45 + Math.random() * .55) * (insects ? .035 : .16);
    for (let n = 0; n < count; n++) {
      const offset = Math.floor((at + n * .079) * rate);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const wave = insects ? Math.sin(2 * Math.PI * hz * i / rate) : (Math.random() * 2 - 1) * (1 - t);
        samples[offset + i] = peak * wave * Math.sin(Math.PI * t) ** 2;
      }
    }
  }
  return buffer;
}

const fade = .35;

// Parallel low-pass bands approximate pink noise (equal energy per octave).
// The hearth uses a single, steeper brown bed. Remove sub-bass in all scenes.
function voice(ctx: AudioContext, scene: AmbientScene, autumn: boolean, level: number) {
  const nodes: AudioNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  function track<T extends AudioNode>(node: T) {
    nodes.push(node);
    return node;
  }
  function gain(value: number) {
    const g = track(ctx.createGain());
    g.gain.value = value;
    return g;
  }
  function filter(type: BiquadFilterType, hz: number) {
    const f = track(ctx.createBiquadFilter());
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = -3;
    return f;
  }
  function loop(buffer: AudioBuffer) {
    const source = track(ctx.createBufferSource());
    sources.push(source);
    source.buffer = buffer;
    source.loop = true;
    return source;
  }
  function dispose() {
    for (const source of sources) {
      source.onended = null;
      try { source.stop(); } catch { /* construction failed before start */ }
    }
    for (const node of nodes) node.disconnect();
    nodes.length = sources.length = 0;
  }

  try {
    const output = gain(0);
    output.connect(ctx.destination);
    const bed = loop(noise(ctx));
    const high = filter("highpass", scene === "hearth" ? 50 : 100);
    bed.connect(high);
    const cutoff = scene === "rain" ? 5500 : scene === "hearth" ? 1200 : autumn ? 740 : 1050;
    const low = filter("lowpass", cutoff);
    low.connect(output);
    if (scene === "hearth") {
      // Leaky integration gives brown noise its 6 dB/octave roll-off.
      const pole = Math.exp(-2 * Math.PI * 70 / ctx.sampleRate);
      const brown = track(ctx.createIIRFilter([1 - pole], [1, -pole]));
      high.connect(brown).connect(gain(3.5)).connect(low);
    } else {
      const depth = scene === "crickets" ? .35 : 1;
      for (const [hz, weight] of [[180, 1.25], [720, .62], [2880, .31]]) {
        high.connect(filter("lowpass", hz)).connect(gain(weight * depth)).connect(low);
      }
      if (scene === "rain") high.connect(gain(.22)).connect(low);
    }
    if (scene === "breeze" || scene === "rain") {
      const wind = track(ctx.createOscillator());
      sources.push(wind);
      wind.frequency.value = .045 + Math.random() * .035;
      wind.connect(gain(cutoff * .23)).connect(low.frequency);
    } else {
      loop(grains(ctx, scene === "crickets")).connect(filter("lowpass", 4300)).connect(output);
    }

    let start = ctx.currentTime, from = 0, target = 0;
    function ramp(next: number) {
      if (target === next) return;
      const now = ctx.currentTime;
      // Preserve the instantaneous value when the slider moves mid-ramp,
      // including WebKit versions without cancelAndHoldAtTime.
      from += (target - from) * Math.min(1, (now - start) / fade);
      start = now;
      target = next;
      output.gain.cancelScheduledValues(now);
      output.gain.setValueAtTime(from, now);
      output.gain.linearRampToValueAtTime(next, now + fade);
    }
    for (const source of sources) source.start(start);
    ramp(level);
    return {
      scene, autumn, ramp, dispose,
      stop(done: () => void) {
        ramp(0);
        bed.onended = () => { dispose(); done(); };
        for (const source of sources) source.stop(start + fade);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

export function createAmbient(read: () => State) {
  let context: AudioContext | undefined;
  let active: ReturnType<typeof voice> | undefined;
  const fading = new Set<ReturnType<typeof voice>>();

  function clear() {
    active?.dispose();
    active = undefined;
    for (const v of fading) v.dispose();
    fading.clear();
  }

  function sync() {
    if (context?.state !== "running") return clear();
    const { ambientMode, ambientVolume, ambientFocusOnly, focus, sleeping, preview, season, night } = read();
    const scene = !sleeping && (preview || focus || !ambientFocusOnly) &&
      isAmbientVolume(ambientVolume) && ambientVolume > 0 && isAmbientMode(ambientMode)
      ? resolveAmbientScene(ambientMode, season, night) : null;
    const autumn = scene === "breeze" && season === "autumn";
    const level = .18 * ambientVolume;
    try {
      if (active && active.scene === scene && active.autumn === autumn) return active.ramp(level);
      if (active) {
        const old = active;
        fading.add(old);
        active = undefined;
        old.stop(() => fading.delete(old));
      }
      if (scene) active = voice(context, scene, autumn, level);
    } catch {
      clear();
    }
  }

  function unlock(event: Event) {
    if (!event.isTrusted || typeof AudioContext === "undefined") return;
    try {
      if (!context || context.state === "closed") {
        clear();
        context = new AudioContext();
        context.onstatechange = sync;
      }
      if (context.state === "running") sync();
      else void context.resume().then(sync).catch(() => {});
    } catch { /* No output device. Retry on the next trusted gesture. */ }
  }
  function dispose() {
    clear();
    if (context) {
      context.onstatechange = null;
      try { void context.close().catch(() => {}); } catch { /* already closed */ }
      context = undefined;
    }
  }
  return { unlock, sync, dispose };
}
