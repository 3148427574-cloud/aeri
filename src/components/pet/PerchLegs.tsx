import type { Pet } from "../../systems/animation/animations";

// Horizontal placement aligns directly beneath each sprite's resting legs
// without duplicating the sprite's existing tail or modifying source art.
const feet = {
  puppy: { x: [56, 72], fur: "#fffdfa", pad: "#d8dce2" },
  cat: { x: [34, 62], fur: "#fff3d8", pad: "#f4b76e" },
  bunny: { x: [38, 64], fur: "#fffaf3", pad: "#f1afac" },
  panda: { x: [36, 63], fur: "#393337", pad: "#65565b" },
  chick: { x: [40, 64], fur: "#ffac39", pad: "#e07b24" },
};

export default function PerchLegs({ pet }: { pet: Pet }) {
  const { x, fur, pad } = feet[pet];
  return (
    <svg
      className="perch-legs"
      aria-hidden="true"
      width="100%"
      height="10"
      fill="#2A2220"
      shapeRendering="crispEdges"
    >
      {x.map((at, i) => (
        <svg key={at} x={at + "%"} width="8" height="10" className={i ? "paw-right" : "paw-left"}>
          {pet === "chick" ? (
            <>
              <path d="M2 0h4v5h2v2H7v1H1V7H0V5h2z" />
              <path fill={fur} d="M3 0h2v5h2v2H1V5h2z" />
              <path fill={pad} d="M2 6h4v1H2z" />
            </>
          ) : (
            <>
              <path d="M0 0h8v7H7v2H1V7H0z" />
              <path fill={fur} d="M1 0h6v7H6v1H2V7H1z" />
              <path fill={pad} d="M2 5h4v2H2z" />
            </>
          )}
        </svg>
      ))}
    </svg>
  );
}
