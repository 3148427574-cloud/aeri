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

type VisitProps = { onVisit: (index: number) => void };
export function Scenery({ compact = false, onVisit }: VisitProps & { compact?: boolean }) {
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
        <Icon name={indoors ? "meadow" : "home"} size={16} />
        {indoors && compact ? (
          <span>
            <span className={s.blossom}>樱花</span>草地
          </span>
        ) : (
          destination
        )}
      </button>
      {indoors && <Room onVisit={onVisit} />}
    </>
  );
}

function Room({ onVisit }: VisitProps) {
  const { night, dayLamp, nightLamp, update } = useSettingsStore();
  const lit = night ? nightLamp : dayLamp;
  const pet = useProfileStore((p) => companion(p.petAvatar));
  const layout = useSettingsStore((s) => readLayout(pet && s.layouts?.[pet]));
  const counts = useGrowthStore((s) => pet && s[pet].data.wish?.counts);
  return (
    <div className={s.room} data-lit={lit} role="group" aria-label="宠物的家">
      <WindowView night={night} />
      <button
        type="button"
        className={s.lamp}
        role="switch"
        aria-label="小屋台灯"
        aria-checked={lit}
        title={lit ? "关掉台灯" : "点亮台灯"}
        onClick={() => update(night ? { nightLamp: !lit } : { dayLamp: !lit })}
      />
      {pet &&
        counts?.map(
          (count, index) =>
            count > 0 &&
            layout[index] !== -1 && (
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
                aria-label={keepsakes[pet][index] + " × " + count}
                title={keepsakes[pet][index] + " × " + count}
              >
                <Keepsake pet={pet} index={index} />
              </button>
            ),
        )}
    </div>
  );
}
