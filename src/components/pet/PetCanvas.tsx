import { guest } from "../../tauri/flock";
import { species } from "../../systems/companion/growth";
import type { Step } from "../../systems/ecosystem/flock";
import { memo, useLayoutEffect, useRef } from "react";
import { usePetStore } from "../../stores/usePetStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { petId, type Action, type Pet } from "../../systems/animation/animations";
import type { Pose } from "../../systems/ecosystem/perch";
import PerchLegs from "./PerchLegs";
import PetSprite, { PreviewSprite, useReducedMotion } from "./PetSprite";

type Surface = { pose: Pose; guide?: number };
type Sprite = Surface & { pet: Pet; name: string; clip: Action; frame: number };

const PerchedSprite = memo(function PerchedSprite({ pet, name, clip, frame, pose, guide }: Sprite) {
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
});

export default function PetCanvas({ pose, guide, step, toyAction }: Surface & { step?: Step; toyAction?: Action }) {
  const reduce = useReducedMotion();
  const tossId = usePetStore((s) => toyAction && s.interactionId);
  const frame = usePetStore((s) => (reduce ? 0 : step?.frame ?? s.currentFrameIndex));
  const clip = usePetStore((s) => step?.action ?? s.currentClipName);
  const direction = usePetStore((s) => step?.facing ?? s.facingDirection);
  const state = usePetStore((s) => s.currentState);
  const { petName, petAvatar, customPet } = useProfileStore();
  const { size: preferred, opacity, showName } = useSettingsStore();
  const size = guest ? Math.min(preferred, 110) : preferred;
  const body = size * 0.72;
  const scale = step ? Math.min(1, step.sizeLimit / body) : 1;
  const facing = !step && clip === "sleep" ? 1 : direction;
  const sprite = useRef<HTMLDivElement>(null);
  const previous = useRef(facing);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = facing;
    if (from === facing || step || reduce || state !== "IDLE" || clip === "walk") return;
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
      {step?.heart && !reduce && (
        <svg className="flock-heart" aria-hidden="true" width="14" height="12" viewBox="0 0 14 12"
          style={{ left: body / 2 + step.heart - 7, bottom: body * scale + 14 }} shapeRendering="crispEdges">
          <path fill="#ae3956" d="M1 1h5v2h2V1h5v2h1v4h-2v2h-2v2H8v1H6v-1H4V9H2V7H0V3h1z" />
          <path fill="#ff7790" d="M2 2h3v2h4V2h3v4h-2v2H8v2H6V8H4V6H2z" />
          <path fill="#fff3e9" d="M3 3h2v2H3z" />
        </svg>
      )}
      {!guest && showName && <span className="pet-name">{petName}</span>}
      <div ref={sprite} style={{ transform: "scaleX(" + facing + ")", scale: scale < 1 ? scale : undefined, transformOrigin: "center bottom" }}>
        {!guest && petAvatar === "custom" && customPet ? (
          <img src={customPet} data-motion={clip} alt={petName} draggable={false} />
        ) : toyAction ? (
          <PreviewSprite key={toyAction + tossId} pet={petId(petAvatar)} name={petName} action={toyAction} visible />
        ) : (
          <PerchedSprite pet={guest ?? petId(petAvatar)} name={guest ? species[guest] : petName} clip={clip} frame={frame}
            pose={active} guide={state === "DRAGGED" ? guide : undefined} />
        )}
      </div>
    </div>
  );
}
