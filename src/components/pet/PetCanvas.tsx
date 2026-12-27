import { usePetStore } from "../../stores/usePetStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { petId } from "../../systems/animation/animations";
import PetSprite, { useReducedMotion } from "./PetSprite";

export default function PetCanvas() {
  const reduce = useReducedMotion();
  const frame = usePetStore((s) => (reduce ? 0 : s.currentFrameIndex));
  const clip = usePetStore((s) => s.currentClipName);
  const direction = usePetStore((s) => s.facingDirection);
  const { petName, petAvatar, customPet } = useProfileStore();
  const { size, opacity, showName } = useSettingsStore();

  const facing = clip === "sleep" || clip === "curious_look" ? 1 : direction;
  return (
    <div className="pet-body" style={{ width: size * 0.72, height: size * 0.72, opacity: opacity / 100 }}>
      {showName && <span className="pet-name">{petName}</span>}
      <div style={{ transform: "scaleX(" + facing + ")" }}>
        {petAvatar === "custom" && customPet ? (
          <img src={customPet} data-motion={clip} alt={petName} draggable={false} />
        ) : (
          <PetSprite pet={petId(petAvatar)} name={petName} action={clip} frame={frame} />
        )}
      </div>
    </div>
  );
}
