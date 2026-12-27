import { usePetStore } from "../../stores/usePetStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useAvatar } from "./avatars";

export default function PetCanvas() {
  const frame = usePetStore((s) => s.currentFrameImage);
  const clip = usePetStore((s) => s.currentClipName);
  const direction = usePetStore((s) => s.facingDirection);
  const { petName, petAvatar } = useProfileStore();
  const { size, opacity, showName } = useSettingsStore();
  const image = useAvatar();
  const puppy = petAvatar === "puppy";
  const motion = puppy && ["walk", "bounce"].includes(clip) ? "idle" : clip;

  return (
    <div className="pet-body" style={{ width: size * 0.72, height: size * 0.72, opacity: opacity / 100 }}>
      {showName && <span className="pet-name">{petName}</span>}
      <div style={{ transform: "scaleX(" + direction + ")" }}>
        <img
          src={puppy && frame ? frame : image}
          data-motion={motion}
          alt={petName}
          style={{ imageRendering: petAvatar === "custom" ? "auto" : "pixelated" }}
          draggable={false}
        />
      </div>
    </div>
  );
}
