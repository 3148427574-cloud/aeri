import { useEffect, useRef, useState } from "react";
import { needsRest } from "../../systems/emotion/engine";
import { useDecorStore } from "../../stores/useDecorStore";
import { furnitureTrip, items, type PieceId } from "../../systems/companion/decor";
import { useStageVisibility } from "./useStageVisibility";
import { useReducedMotion } from "../pet/PetSprite";
import { companion } from "../../systems/companion/growth";
import { sequence, type Pet } from "../../systems/animation/animations";
import {
  center,
  readLayout,
  routine,
  travelTime,
  visit,
  type Stop,
  type Trip,
} from "../../systems/companion/room";
import { growthOf } from "../../stores/useGrowthStore";
import { usePresenceStore } from "../../stores/usePresenceStore";
import { usePetStore } from "../../stores/usePetStore";
import { useSettingsStore } from "../../stores/useSettingsStore";

type Route = Trip & { pet: Pet; automatic: boolean; from: number };
const home = { ...center, duration: 0 };
const delays = { often: 2400, normal: 4600, rare: 14000 };

export function useRoomVisit(avatar: string, enabled: boolean) {
  const pet = companion(avatar);
  const furniture = useDecorStore((s) => pet && s.data.layouts[pet]);
  const actor = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const frequency = useSettingsStore((s) => s.frequency);
  const focus = usePresenceStore((s) => !!s.focus);
  const roam = useSettingsStore((s) => s.roam) && !focus;
  const night = useSettingsStore((s) => s.night);
  const layout = useSettingsStore((s) => readLayout(pet && s.layouts?.[pet]));
  const { stage, visible } = useStageVisibility();
  const [route, setRoute] = useState<Route>();
  const [pose, setPose] = useState<Stop & { duration: number }>(home);
  const ready = enabled && visible && !reduced;
  const automatic = roam && frequency !== "off";
  const active = ready && route && route.pet === pet && (!route.automatic || automatic);

  useEffect(() => setRoute(undefined), [layout, furniture]);

  // Read mood when the timer fires. Subscribing to its 30 Hz decay would
  // continuously reset the delay and prevent a stroll from ever starting.
  useEffect(() => {
    if (!ready || !pet || route || !roam || frequency === "off") return;
    const timer = window.setTimeout(
      () => {
        const choices = items.filter((id) => furniture?.[id] && id !== "rug");
        const item = choices[Math.floor(Math.random() * choices.length)];
        const energy = usePetStore.getState().emotion.energy;
        const trip =
          item && furniture && Math.random() < 0.3 && (!needsRest(energy) || item === pet)
            ? furnitureTrip(item, furniture[item]!, energy)
            : routine(pet, growthOf(pet), night, energy, Math.random(), Math.random(), layout);
        setRoute({ pet, automatic: true, from: center.left, ...trip });
      },
      delays[frequency] * (1 + Math.random() * 0.4),
    );
    return () => window.clearTimeout(timer);
  }, [pet, ready, route, roam, frequency, night, layout, furniture]);

  useEffect(() => {
    if (!active || !pet || !route) {
      setRoute(undefined);
      setPose(home);
      return;
    }
    const { stop, from, nap } = route;
    const duration = travelTime(pet, from, stop.left);
    const pause = sequence(pet, stop.action).limit;
    const backAt = duration + pause + (nap ? sequence(pet, "sleep").duration * 2 : 0);
    const returnTime = travelTime(pet, stop.left, center.left);
    const timers: number[] = [];
    if (duration) {
      setPose({ ...stop, face: from < stop.left ? 1 : -1, action: "walk", duration });
      timers.push(window.setTimeout(() => setPose({ ...stop, duration: 0 }), duration));
    } else setPose({ ...stop, duration: 0 });
    if (nap)
      timers.push(
        window.setTimeout(() => setPose({ ...stop, action: "sleep", duration: 0 }), duration + pause),
      );
    timers.push(
      window.setTimeout(
        () =>
          setPose({
            ...center,
            action: "walk",
            face: stop.left > center.left ? -1 : 1,
            duration: returnTime,
          }),
        backAt,
      ),
      window.setTimeout(() => setRoute(undefined), backAt + returnTime),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [pet, route, active]);
  function startVisit({ stop, nap }: Trip) {
    if (!ready || !pet) return;
    let from = pose.left;
    if (active && pose.action === "walk") {
      // pose.left is the destination, not where the paws are mid-stride.
      // A second click on the same item must not cut the current walk short.
      if (pose.left === stop.left && route.stop.action === stop.action) return;
      const el = actor.current;
      const stage = el?.parentElement?.getBoundingClientRect();
      if (el && stage?.width) {
        const box = el.getBoundingClientRect();
        from = (100 * (box.left + box.width / 2 - stage.left)) / stage.width;
      }
    }
    setRoute({ pet, automatic: false, from, stop, nap });
  }
  return {
    stage,
    visible,
    actor,
    onFurniture: (id: PieceId) => {
      const point = furniture?.[id];
      if (point) startVisit(furnitureTrip(id, point, usePetStore.getState().emotion.energy));
    },
    onVisit: (index: number) => {
      if (pet && layout[index] !== -1) startVisit({ stop: visit(pet, index, layout[index]) });
    },
    // A visit and a manual or desktop action may share the same clip.
    // Keep their playheads separate even when switching mid-animation.
    key: active ? pet + "-visit-" + pose.action : undefined,
    action: active ? pose.action : undefined,
    style: active
      ? { left: pose.left + "%", scale: pose.face + " 1", transition: "left " + pose.duration + "ms linear" }
      : undefined,
  };
}
