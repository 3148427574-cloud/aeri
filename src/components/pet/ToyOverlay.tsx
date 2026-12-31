import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { playSfx } from "../../stores/useAudioStore";
import { usePetStore } from "../../stores/usePetStore";
import { usePresenceStore } from "../../stores/usePresenceStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { clampStageLanding, sampleToyArc, signatureToy } from "../../systems/companion/toy";
import { needsRest } from "../../systems/emotion/engine";
import { listenForToss, type Toss } from "../../tauri/companion";
import Keepsake from "./Keepsake";
import { useReducedMotion } from "./PetSprite";

type Actor = RefObject<HTMLButtonElement | null>;
type Flight = Toss & { from?: number; reduced: boolean };
const sparkleMs = 360;

export function useToyPlay(visible = true, actor?: Actor) {
  const avatar = useProfileStore(s => s.petAvatar);
  const idle = usePetStore(s => s.currentState === "IDLE");
  const id = usePetStore(s => s.interactionId);
  const focus = usePresenceStore(s => !!s.focus);
  const reduced = useReducedMotion();
  const [flight, setFlight] = useState<Flight>();
  const [caught, setCaught] = useState(false);

  useLayoutEffect(() => {
    if (!visible) return;
    return listenForToss(toss => {
      const el = actor?.current;
      const box = el?.getBoundingClientRect();
      const stage = el?.parentElement?.getBoundingClientRect();
      const from = box && stage ? box.left + box.width / 2 - stage.left : undefined;
      setCaught(false);
      setFlight({ ...toss, from, reduced });
    });
  }, [visible, actor, reduced]);

  const active = flight && visible && idle && !focus && flight.pet === avatar &&
    flight.id === id && reduced === flight.reduced;
  useLayoutEffect(() => {
    if (!flight) return;
    const cancel = () => setFlight(undefined);
    if (!active) return cancel();
    const hide = () => { if (document.hidden) cancel(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("resize", cancel);
    const stopLayout = useSettingsStore.subscribe((next, prev) => {
      if (actor ? next.indoors !== prev.indoors : next.size !== prev.size) cancel();
    });
    // Spending energy on an accepted play may itself take the meter below 25%.
    const stop = usePetStore.subscribe((next, prev) => {
      if (next.interactionId === flight.id && needsRest(next.emotion.energy) && !needsRest(prev.emotion.energy))
        cancel();
    });
    return () => {
      stop();
      stopLayout();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("resize", cancel);
    };
  }, [active, flight, actor]);

  if (!flight || !active) return;
  const toy = signatureToy(flight.pet);
  return {
    action: caught ? toy.celebrateAction : toy.catchAction,
    overlay: <ToyOverlay key={flight.id} flight={flight} actor={actor} catchToy={setCaught} finish={setFlight} />,
  };
}

function trajectory(area: DOMRect, actor: HTMLButtonElement | null, flight: Flight) {
  const { width: w, height: h } = area;
  const center = w / 2;
  if (actor) {
    const from = flight.from ?? center;
    const size = actor.offsetWidth;
    const { x, y } = clampStageLanding(
      flight.target?.x ?? w * 0.7, flight.target?.y ?? h * (flight.pet === "cat" ? 0.81 : 0.66), w, h,
    );
    const face = x < from ? -1 : 1;
    const dest = Math.max(size / 2, Math.min(w - size / 2, x - face * size * 0.39));
    return {
      from, face, dest,
      startX: center + face * (center - 34), startY: Math.max(58, h * 0.38),
      endX: flight.reduced ? center + size * 0.55 : x,
      endY: flight.reduced ? h * 0.64 : y,
      floor: Math.max(y + 10, h * 0.85),
    };
  }
  const face = usePetStore.getState().facingDirection;
  return {
    startX: center + face * (center + 40), startY: -22,
    endX: center + face * (w * 0.37 + 5), endY: h * 0.43, floor: h - 7,
  };
}

const sparks = [
  { x: -14, y: -11, color: "#ffca45" },
  { x: 3, y: -20, color: "#ff8891" },
  { x: 15, y: -5, color: "#fffafa" },
];

function ToyOverlay({ flight, actor, catchToy, finish }: {
  flight: Flight;
  actor?: Actor;
  catchToy: (value: boolean) => void;
  finish: (value: undefined) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<{
    x: number; y: number; floor: number; angle: number; width: number; burst?: number;
  }>();
  const { pet, reduced, sound } = flight;
  const toy = signatureToy(pet);
  useLayoutEffect(() => {
    const surface = layer.current!;
    const bounds = surface.getBoundingClientRect();
    const { style, ms } = signatureToy(pet);
    const el = actor?.current ?? null;
    const path = trajectory(bounds, el, flight);
    const duration = reduced ? 300 : ms * 0.85;
    const started = performance.now();
    let animation: Animation | undefined;
    if (el && !reduced && path.dest !== undefined) {
      const pose = (x: number) => ({ left: Math.round(x) + "px", scale: path.face + " 1" });
      const home = bounds.width / 2;
      const total = duration + sparkleMs;
      animation = el.animate([
        { ...pose(path.from), offset: 0 },
        { ...pose(path.dest), offset: duration / total },
        { ...pose(path.dest), offset: (duration + 130) / total },
        { ...pose(home), offset: 1 },
      ], total);
    }
    let raf = 0;
    let caught = false;
    // A rotated 24px tile needs 17px on either side. The highest spark rises 20px.
    const bound = (n: number, origin: number, length: number, inset = 18) =>
      Math.round(Math.max(inset - origin, Math.min(length - origin - 18, n)));
    function draw(now: number) {
      const elapsed = Math.max(0, now - started);
      const t = reduced ? 1 : Math.min(1, elapsed / duration);
      const point = sampleToyArc(style, t, path.startX, path.startY, path.endX, path.endY);
      // Account for native window offsets when perched at a monitor edge.
      const rect = actor ? bounds : surface.getBoundingClientRect();
      const x = actor ? bound(point.x, 0, rect.width) : bound(point.x, rect.left, innerWidth);
      const y = actor ? bound(point.y, 0, rect.height, 21) : bound(point.y, rect.top, innerHeight, 21);
      if (elapsed >= duration && !caught) {
        caught = true;
        if (sound) playSfx("play");
        catchToy(true);
      }
      if (elapsed >= duration + (reduced ? 0 : sparkleMs)) {
        finish(undefined);
        return;
      }
      setFrame({
        x, y, angle: point.rotateDeg,
        floor: Math.round(actor ? path.floor : Math.min(path.floor, innerHeight - rect.top - 5)),
        width: 2 * Math.round(10 * point.shadowScale),
        burst: caught ? (elapsed - duration) / sparkleMs : undefined,
      });
      if (!reduced) raf = requestAnimationFrame(draw);
    }
    draw(started);
    const timer = reduced ? window.setTimeout(() => draw(started + duration), duration) : undefined;
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      animation?.cancel();
    };
  }, [flight, actor, pet, reduced, sound, catchToy, finish]);

  return (
    <div className="toy-layer" aria-hidden="true" ref={layer}>
      {frame && (frame.burst === undefined ? (
        <>
          <i className="toy-shadow" style={{ left: frame.x - frame.width / 2, top: frame.floor, width: frame.width }} />
          <div className="toy-piece" data-toy={actor ? toy.name : undefined}
            data-desktop-toy={actor ? undefined : toy.name}
            style={{ left: frame.x - 12, top: frame.y - 12, rotate: frame.angle + "deg" }}>
            <Keepsake pet={pet} index={toy.item} size={24} />
          </div>
        </>
      ) : sparks.map(({ x, y, color }) => {
        const progress = frame.burst!;
        const spread = 0.35 + 0.65 * progress;
        return <i className="toy-spark" key={color} style={{
          left: frame.x + Math.round(x * spread), top: frame.y + Math.round(y * spread),
          background: color, opacity: Math.min(1, 3 * (1 - progress)),
        }} />;
      }))}
    </div>
  );
}
