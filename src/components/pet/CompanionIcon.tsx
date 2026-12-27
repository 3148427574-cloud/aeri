import type { Gesture } from "../../systems/companion/interaction";

// Hand-drawn on a 16px grid for the studio interaction buttons.
const pixels = {
  pat: (
    <>
      <path
        fill="#b13758"
        d="M3 2h4v1h2V2h4v1h2v2h1v4h-1v1h-1v1h-1v1h-1v1h-2v1H9v1H7v-1H6v-1H4v-1H3v-1H2v-1H1V9H0V5h1V3h2z"
      />
      <path
        fill="#fa6881"
        d="M3 3h3v1h1v1h2V4h1V3h3v1h1v1h1v3h-1v1h-1v1h-1v1h-2v1H9v1H7v-1H6v-1H4v-1H3V9H2V8H1V5h1V4h1z"
      />
      <path fill="#ffb7c5" d="M3 4h3v2H4v2H2V5h1zM10 4h3v1h-3z" />
      <path fill="#fff" d="M3 4h2v2H3z" />
    </>
  ),
  play: (
    <>
      <path fill="#473853" d="M5 1h6v1h2v1h1v2h1v6h-1v2h-1v1h-2v1H5v-1H3v-1H2v-2H1V5h1V3h1V2h2z" />
      <path fill="#ffae45" d="M5 2h6v1h2v2h1v6h-1v2h-2v1H5v-1H3v-2H2V5h1V3h2z" />
      <path fill="#f97856" d="M3 9h10V5h1v6h-1v2h-2v1H5v-1H3z" />
      <path fill="#fff4cb" d="M2 7h4V5h1V2h3v4H9v2H7v1h2v1h4V9h1v2h-1v1H9v-1H7v-1H5V9H2z" />
      <path fill="#5eadca" d="M2 9h3v1h2v1h2v1h2v2H5v-1H3v-2H2z" />
      <path fill="white" d="M4 4h2v2H4z" />
    </>
  ),
  sleep: (
    <>
      <path fill="#5f459d" d="M6 1h4v2H8v5h1v1h2v1h4v2h-2v2h-2v1H5v-1H3v-1H2v-2H1V5h1V3h2V2h2z" />
      <path fill="#ae99ff" d="M6 2h2v1H7v5h1v2h2v1h3v1h-1v1h-2v1H5v-1H4v-1H3v-2H2V6h1V4h2V3h1z" />
      <path fill="#e3d9ff" d="M5 4h1v2H5v3H3V6h1V5h1z" />
      <path fill="#efa834" d="M12 1h1v2h2v1h-2v2h-1V4h-2V3h2zM15 7h1v1h-1z" />
    </>
  ),
  wake: (
    <>
      <path
        fill="#f5972e"
        d="M7 0h2v3H7zM7 13h2v3H7zM0 7h3v2H0zM13 7h3v2h-3zM2 2h2v2H2zM12 2h2v2h-2zM12 12h2v2h-2zM2 12h2v2H2zM6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1z"
      />
      <path fill="#ffdb63" d="M6 5h4v1h1v4h-1v1H6v-1H5V6h1z" />
      <path fill="#fff6c8" d="M6 6h2v2H6z" />
    </>
  ),
};

export default function CompanionIcon({ gesture, size = 22 }: { gesture: Gesture; size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      {pixels[gesture]}
    </svg>
  );
}
