import { useEffect, useState } from "react";
import { useReducedMotion } from "../pet/PetSprite";
import { companion } from "../../systems/companion/growth";
import { sequence } from "../../systems/animation/animations";
import { center, travelTime, visit, type Stop } from "../../systems/companion/room";

export function useRoomVisit(avatar: string, enabled: boolean) {
  const pet = companion(avatar);
  const reduced = useReducedMotion();
  const [route, setRoute] = useState<{ pet: string; index: number }>();
  const [pose, setPose] = useState<Stop & { duration: number }>({ ...center, duration: 0 });
  const active = enabled && route?.pet === pet && !!pet && !!route && !reduced;
  useEffect(() => {
    if (!active || !pet || !route) {
      setRoute(undefined);
      setPose({ ...center, duration: 0 });
      return;
    }
    const stop = visit(pet, route.index);
    const duration = travelTime(pet, center.left, stop.left);
    const pause = sequence(pet, stop.action).limit;
    setPose({ ...stop, action: "walk", duration });
    const arrive = window.setTimeout(() => setPose({ ...stop, duration: 0 }), duration);
    const back = window.setTimeout(
      () => setPose({ ...center, action: "walk", face: stop.face === 1 ? -1 : 1, duration }),
      duration + pause,
    );
    const end = window.setTimeout(() => setRoute(undefined), 2 * duration + pause);
    return () => [arrive, back, end].forEach((timer) => window.clearTimeout(timer));
  }, [pet, route, active]);
  return {
    onVisit: (index: number) => {
      if (enabled && pet && !route && !reduced) setRoute({ pet, index });
    },
    action: active ? pose.action : undefined,
    style: active
      ? { left: pose.left + "%", scale: pose.face + " 1", transition: "left " + pose.duration + "ms linear" }
      : undefined,
  };
}
