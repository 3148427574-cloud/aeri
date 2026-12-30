import { useLayoutEffect, useRef } from "react";
import { usePetStore } from "../../stores/usePetStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { petId, type Action, type Pet } from "../../systems/animation/animations";
import type { Pose } from "../../systems/ecosystem/perch";
import PerchLegs from "./PerchLegs";
import PetSprite, { useReducedMotion } from "./PetSprite";

type Surface = { pose: Pose; guide?: number };
type Sprite = Surface & { pet: Pet; name: string; clip: Action; frame: number };

function PerchedSprite({ pet, name, clip, frame, pose, guide }: Sprite) {
  const sitting = pose === "perch_sit" && clip === "idle";
  const jumping = pose === "flight" || pose === "charge" || pose === "land";
  // The host supplies the entire arc. A walk cel tucks the paws without
  // applying the bounce sheet's second vertical displacement.
  return (
    <>
      <PetSprite pet={pet} name={name}
        action={jumping ? pose === "flight" ? "walk" : "idle" : clip}
        frame={jumping ? pose === "flight" ? 3 : 0 : sitting ? 0 : frame} />
      {sitting && <PerchLegs pet={pet} />}
      {guide !== undefined && <i className="perch-guide" style={{ top: "calc(100% + " + guide + "px)" }} />}
    </>
  );
}

export default function PetCanvas({ pose, guide }: Surface) {
  const reduce = useReducedMotion();
  const frame = usePetStore((s) => (reduce ? 0 : s.currentFrameIndex));
  const clip = usePetStore((s) => s.currentClipName);
  const direction = usePetStore((s) => s.facingDirection);
  const state = usePetStore((s) => s.currentState);
  const { petName, petAvatar, customPet } = useProfileStore();
  const { size, opacity, showName } = useSettingsStore();
  const facing = clip === "sleep" ? 1 : direction;
  const sprite = useRef<HTMLDivElement>(null);
  const previous = useRef(facing);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = facing;
    if (from === facing || reduce || state !== "IDLE" || clip === "walk") return;
    // Dip one pixel into a discrete turn. Never interpolate through a squashed face.
    const turn = sprite.current?.animate([
      { transform: "scaleX(" + from + ")", easing: "steps(1,end)" },
      { transform: "translateY(1px) scaleX(" + facing + ")", easing: "steps(1,end)" },
      { transform: "scaleX(" + facing + ")" },
    ], 132);
    return () => turn?.cancel();
  }, [facing, reduce, state, clip]);
  const active = state === "IDLE" && (clip === "idle" || clip === "walk") && !reduce ? pose : "free";
  return (
    <div className="pet-body" data-pose={active} data-dragging={state === "DRAGGED"}
      style={{ width: size * 0.72, height: size * 0.72, opacity: opacity / 100 }}>
      {showName && <span className="pet-name">{petName}</span>}
      <div ref={sprite} style={{ transform: "scaleX(" + facing + ")" }}>
        {petAvatar === "custom" && customPet ? (
          <img src={customPet} data-motion={clip} alt={petName} draggable={false} />
        ) : (
          <PerchedSprite pet={petId(petAvatar)} name={petName} clip={clip} frame={frame}
            pose={active} guide={state === "DRAGGED" ? guide : undefined} />
        )}
      </div>
    </div>
  );
}
