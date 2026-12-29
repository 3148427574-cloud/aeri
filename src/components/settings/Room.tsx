import { useEffect, useState } from "react";
import { useGrowthStore } from "../../stores/useGrowthStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { readLayout } from "../../systems/companion/room";
import { companion } from "../../systems/companion/growth";
import { keepsakes } from "../../systems/companion/wishes";
import Keepsake from "../pet/Keepsake";
import Icon from "./Icon";
import { WindowView } from "./WindowView";
import s from "./Room.module.css";

type VisitProps = { visible: boolean; onVisit: (index: number) => void };
export function Scenery({ compact = false, ...visit }: VisitProps & { compact?: boolean }) {
  const { indoors, update } = useSettingsStore();
  const destination = indoors ? "樱花草地" : "宠物的家";
  return (
    <>
      <button
        className={s.switcher}
        data-compact={compact}
        type="button"
        aria-label={destination}
        title={"切换到" + destination}
        onClick={() => update({ indoors: !indoors })}
      >
        <Icon name="swap" size={16} />
        {indoors && compact ? (
          <span>
            <span className={s.blossom}>樱花</span>草地
          </span>
        ) : (
          destination
        )}
      </button>
      {indoors && <Room {...visit} />}
    </>
  );
}

// Only the most recently hovered or focused control shows a hint. The real
// accessible names and switch state remain available even after Escape.
function useRoomHint(pet: string | undefined) {
  const [active, setActive] = useState<string>();
  useEffect(() => setActive(undefined), [pet]);
  useEffect(() => {
    if (!active) return;
    const dismiss = () => setActive(undefined);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", dismiss);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", dismiss);
    };
  }, [active]);

  function bind(name: string) {
    const show = () => setActive(name);
    const hide = () => setActive((current) => (current === name ? undefined : current));
    return { onPointerEnter: show, onPointerLeave: hide, onFocus: show, onBlur: hide };
  }
  function hint(name: string, text: string) {
    return active === name ? (
      <span className={s.hint} aria-hidden="true">
        {text}
      </span>
    ) : null;
  }
  return { bind, hint };
}

function Room({ onVisit, visible }: VisitProps) {
  const { night, dayLamp, nightLamp, update } = useSettingsStore();
  const lit = night ? nightLamp : dayLamp;
  const pet = useProfileStore((p) => companion(p.petAvatar));
  const { bind, hint } = useRoomHint(pet);
  const layout = useSettingsStore((s) => readLayout(pet && s.layouts?.[pet]));
  const counts = useGrowthStore((s) => pet && s[pet].data.wish?.counts);
  return (
    <div className={s.room} data-lit={lit} role="group" aria-label="宠物的家">
      {visible && <WindowView night={night} />}
      <button
        type="button"
        className={s.lamp}
        role="switch"
        aria-label="小屋台灯"
        aria-checked={lit}
        {...bind("lamp")}
        onClick={() => update(night ? { nightLamp: !lit } : { dayLamp: !lit })}
      >
        {hint("lamp", lit ? "关掉台灯" : "点亮台灯")}
      </button>
      {pet &&
        counts?.map((count, index) => {
          if (!count || layout[index] === -1) return null;
          const name = keepsakes[pet][index];
          const label = name + " × " + count;
          return (
            <button
              key={pet + index}
              id={"keepsake-" + pet + "-" + index}
              className={s.item}
              data-slot={layout[index]}
              type="button"
              onClick={(event) => {
                onVisit(index);
                if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                  event.currentTarget
                    .querySelector("svg")
                    ?.animate(
                      [
                        { transform: "translateY(0)" },
                        { transform: "translateY(-20%)" },
                        { transform: "translateY(0)" },
                      ],
                      { duration: 320, easing: "ease-out" },
                    );
                }
              }}
              aria-label={label}
              {...bind(name)}
            >
              <Keepsake pet={pet} index={index} grounded />
              {hint(name, label)}
            </button>
          );
        })}
    </div>
  );
}
