import { invoke } from "@tauri-apps/api/core";
import { useChatStore } from "../stores/useChatStore";
import { growthOf } from "../stores/useGrowthStore";
import { usePetStore } from "../stores/usePetStore";
import { usePresenceStore } from "../stores/usePresenceStore";
import { useProfileStore } from "../stores/useProfileStore";
import { useSettingsStore } from "../stores/useSettingsStore";
import { petId } from "../systems/animation/animations";
import { stage } from "../systems/companion/growth";
import { attention, quiet } from "../systems/ecosystem/cursor";
import { Perch, placement, snap, type Point, type Pose, type Scene } from "../systems/ecosystem/perch";
import { chatBusy } from "./motion";
import { desktop } from "./windows";

export type View = { pose: Pose; guide?: number; offsetX: number; offsetY: number };
export const initial: View = { pose: "free", offsetX: 0, offsetY: 0 };
export type Drag = (dx: number, dy: number) => boolean;

function blocked(reduced: boolean, allowFocus = false) {
  const { focus, noteOpen } = usePresenceStore.getState();
  const chat = useChatStore.getState();
  return quiet({
    state: usePetStore.getState().currentState,
    focus: !allowFocus && !!focus, note: !!noteOpen, reduced,
    chat: chatBusy() || chat.showInput || !!chat.currentReply || chat.isStreaming,
  });
}

// One owner of window movement. Polling never runs on the animation clock.
export function ecosystem(hover: { current: boolean }, render: (view: View) => void) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let scene: Scene | undefined;
  let engine: Perch | undefined;
  let view = initial;
  let dragStart: Point | undefined;
  let manualSnap = false;
  let lastReaction = -Infinity;
  let previousCursor: Point | undefined;
  let inRange = false;
  let moving = false;
  let polling = false;
  let disposed = false;
  let lastMove: Point | undefined;

  function show(next: View) {
    if (view.pose === next.pose && view.guide === next.guide &&
        view.offsetX === next.offsetX && view.offsetY === next.offsetY) return;
    view = next;
    render(view);
  }

  function geometry(s: Scene) {
    const { size, showName } = useSettingsStore.getState();
    const body = Math.round(size * 0.72);
    // .pet-layout padding + toolbar + .pet-area inset, independent of clip.
    const foot = { x: Math.round(s.petRect.width / 2), y: s.petRect.height - 14 - 38 - 8 - (showName ? 12 : 0) };
    const bounds = { ...s.workArea, top: s.workArea.top + body + 6,
      left: s.workArea.left + Math.ceil(body / 2), right: s.workArea.right - Math.ceil(body / 2) };
    const ledges = s.ledges.filter((l) => l.top >= bounds.top && l.top <= bounds.bottom);
    return { foot, bounds, ledges, body };
  }

  function measured(s: Scene) {
    const { foot } = geometry(s);
    return { x: s.petRect.x + foot.x + view.offsetX, y: s.petRect.y + foot.y + view.offsetY };
  }

  async function poll() {
    const { windowPerch, cursorReaction } = useSettingsStore.getState();
    if (polling || dragStart && !windowPerch) return;
    if (!windowPerch && !cursorReaction) {
      scene = undefined;
      return;
    }
    polling = true;
    try {
      const next = await invoke<Scene>("get_desktop_scene", { includeLedges: windowPerch, includeCursor: cursorReaction });
      if (disposed) return;
      scene = next;
      const pet = usePetStore.getState();
      const cursor = next.cursor;
      if (!cursorReaction || !cursor || engine?.busy || blocked(reduce.matches) || pet.currentClipName !== "idle") {
        inRange = false;
        return;
      }
      const point = engine?.point ?? measured(next);
      const delta = { x: cursor.x - point.x, y: cursor.y - point.y + geometry(next).body / 2 };
      const distance = Math.hypot(delta.x, delta.y);
      const now = performance.now();
      if (distance > 140) {
        previousCursor = undefined;
        inRange = false;
        return;
      }
      // A pointer travelling inward gets one sample to reach the near ring
      // before a glance consumes the same eight-second cooldown.
      if (distance > 68 && !inRange) {
        inRange = true;
        return;
      }
      if (previousCursor && Math.hypot(cursor.x - previousCursor.x, cursor.y - previousCursor.y) < 6) return;
      const id = petId(useProfileStore.getState().petAvatar);
      const result = attention(id, stage(growthOf(id).points) > 0, delta, pet.facingDirection,
        now, lastReaction, Math.random(), false);
      if (result) {
        previousCursor = cursor;
        lastReaction = now;
        pet.setFacingDirection(result.direction);
        if (result.action) pet.playAnimation(result.action, true);
      }
    } catch {
      // A transient monitor change must not turn a captured drag into an OS drag.
      if (scene) scene = { ...scene, ledges: [], cursor: null };
    } finally {
      polling = false;
    }
  }

  function place(point: Point, pose: Pose, guide?: number) {
    if (!scene || moving) return;
    const { foot, bounds } = geometry(scene);
    const { workArea: work } = scene;
    const outside = point.x < work.left || point.x > work.right || point.y < work.top || point.y > work.bottom;
    const target = outside && !engine?.anchor ?
      { x: point.x - foot.x, y: point.y - foot.y, offsetX: 0, offsetY: 0 } :
      placement({ x: Math.max(bounds.left, Math.min(point.x, bounds.right)),
        y: Math.max(bounds.top, Math.min(point.y, bounds.bottom)) }, scene, foot);
    const { x, y, offsetX, offsetY } = target;
    show({ pose, guide, offsetX, offsetY });
    if (lastMove?.x === x && lastMove.y === y) return;
    lastMove = { x, y };
    moving = true;
    void invoke("move_pet_window", { x, y }).catch(() => { lastMove = undefined; })
      .finally(() => { moving = false; });
  }

  // Pointer capture gives a real release event. Native startDragging can resolve
  // as soon as the OS accepts the request, long before the button is released.
  const drag: Drag = (dx, dy) => {
    const mac = navigator.platform.startsWith("Mac") || scene?.cursor != null;
    if (!scene || (!dragStart && (!mac || !useSettingsStore.getState().windowPerch))) return false;
    if (!dragStart) {
      dragStart = engine?.point ?? measured(scene);
      lastMove = undefined;
      usePetStore.getState().changeState("DRAGGED");
    }
    engine = new Perch({ x: Math.round(dragStart.x + dx), y: Math.round(dragStart.y + dy) });
    return true;
  };

  function release() {
    if (!dragStart) return;
    dragStart = undefined;
    show({ ...view, guide: undefined });
    usePetStore.getState().changeState("IDLE");
    if (!scene || !engine) return;
    const { bounds, ledges } = geometry(scene);
    const l = engine.point.x >= bounds.left && engine.point.x <= bounds.right && snap(engine.point, ledges);
    manualSnap = !!l && !reduce.matches && useSettingsStore.getState().windowPerch;
    if (manualSnap && l) engine.attach(l);
    place(engine.point, "free");
  }

  function tick(dt: number) {
    if (!desktop) return false;
    const pet = usePetStore.getState();
    const { windowPerch, roam, size } = useSettingsStore.getState();
    const idle = pet.currentClipName === "idle";
    const walking = roam && pet.currentClipName === "walk";
    const id = petId(useProfileStore.getState().petAvatar);
    const speed = { puppy: 2.6, cat: 2, bunny: 2.8, panda: 1.4, chick: 3 }[id];
    const dx = walking ? Math.max(1, Math.round(speed * size / 100)) : 0;
    const direction = pet.facingDirection;
    const paused = blocked(reduce.matches) || hover.current;
    if (dragStart && engine && scene) {
      const l = !reduce.matches && snap(engine.point, geometry(scene).ledges);
      place(engine.point, "free", l ? l.top - engine.point.y : undefined);
      return true;
    }
    if (!windowPerch || pet.currentState === "DRAGGED") {
      engine = undefined;
      manualSnap = false;
      if (view.pose !== "free") show({ ...view, pose: "free" });
    }
    if (scene && windowPerch) {
      const { ledges, bounds, body } = geometry(scene);
      if (!engine && walking && !paused && !moving) {
        const p = measured(scene);
        const l = snap(p, ledges);
        if (l && p.x >= bounds.left && p.x <= bounds.right && Math.abs(l.top - p.y) <= 4) {
          engine = new Perch(p);
          engine.attach(l);
        }
      }
      if (engine) {
        if (!engine.anchor) {
          if (moving) return true;
          place(engine.point, "free");
          engine = undefined;
          lastMove = undefined;
          return true;
        }
        if (paused && !(manualSnap && idle && !blocked(reduce.matches, true))) return true;
        const facing = engine.step(dt, ledges, bounds, body, direction, paused ? 0 : dx, Math.random(), scene.obstacles);
        if (!engine.busy) manualSnap = false;
        if (facing !== direction) pet.setFacingDirection(facing);
        place(engine.point, engine.pose);
        return engine.busy;
      }
    }
    if (!paused && dx && !moving) {
      moving = true;
      lastMove = undefined;
      void invoke<{ direction: 1 | -1 }>("step_pet_window", { dx, dy: 0, direction })
        .then((res) => pet.setFacingDirection(res.direction)).catch(console.error)
        .finally(() => { moving = false; });
    }
    return false;
  }

  const timer = desktop ? window.setInterval(poll, 250) : undefined;
  return { tick, drag, release, stop() { disposed = true; clearInterval(timer); } };
}
