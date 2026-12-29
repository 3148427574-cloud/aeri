import { useGrowthStore } from "../../stores/useGrowthStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { companion } from "../../systems/companion/growth";
import { keepsakes } from "../../systems/companion/wishes";
import Keepsake from "../pet/Keepsake";
import Icon from "./Icon";
import s from "./Room.module.css";

export function Scenery({ compact = false }: { compact?: boolean }) {
  const { indoors, update } = useSettingsStore();
  const destination = indoors ? "樱花草地" : "宠物的家";
  return (
    <>
      {indoors && <Room />}
      <button
        className={s.switcher}
        data-compact={compact}
        type="button"
        title={"切换到" + destination}
        onClick={() => update({ indoors: !indoors })}
      >
        <Icon name={indoors ? "meadow" : "home"} size={16} />
        {destination}
      </button>
    </>
  );
}

function Room() {
  const pet = useProfileStore((p) => companion(p.petAvatar));
  const counts = useGrowthStore((s) => pet && s[pet].data.wish?.counts);
  return (
    <div className={s.room} role="group" aria-label="宠物的家">
      {pet &&
        counts?.map(
          (count, index) =>
            count > 0 && (
              <span
                key={pet + index}
                className={s.item}
                data-slot={index}
                role="img"
                aria-label={keepsakes[pet][index] + " × " + count}
                title={keepsakes[pet][index] + " × " + count}
              >
                <Keepsake pet={pet} index={index} />
              </span>
            ),
        )}
    </div>
  );
}
