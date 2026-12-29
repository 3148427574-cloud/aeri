import { useId } from "react";
import { usePageVisible } from "../pet/usePageVisible";
import { useReducedMotion } from "../pet/PetSprite";
import { useSettingsStore } from "../../stores/useSettingsStore";
import s from "./WindowView.module.css";

// Coordinates match the four panes in tools/pixel/room.mjs. The mask keeps
// each petal behind the crossbars even when the preview is scaled down.
export function WindowView({ night }: { night: boolean }) {
  const panes = useId();
  const visible = usePageVisible();
  const reduced = useReducedMotion();
  const still = useSettingsStore((settings) => settings.frequency === "off");
  if (!visible || reduced || still) return null;
  return (
    <svg
      className={s.view}
      viewBox="0 0 320 132"
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={panes}>
          <path d="M81 10h30v23H81zM116 10h29v23h-29zM76 36h35v22H76zM116 36h35v22h-35z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${panes})`}>
        {night
          ? [
              [107, 23],
              [123, 30],
              [142, 15],
              [91, 31],
            ].map(([x, y], i) => (
              <g key={x} transform={`translate(${x} ${y})`}>
                <path
                  className={s.star}
                  style={{ animationDelay: -(i * 1.9) + "s" }}
                  fill="#fff1b8"
                  d="M0 -2h1v2h1v1H1v2H0V1h-1V0h1z"
                />
              </g>
            ))
          : [
              [85, 19],
              [96, 16],
              [102, 13],
              [93, 21],
            ].map(([x, y], i) => (
              <g key={x} transform={`translate(${x} ${y})`}>
                <g className={s.petal} style={{ animationDelay: -(i * 2.1) + "s" }}>
                  <path d="M0 0h3v1H2v1H0z" fill="#f27ca1" />
                  <path d="M1 0h2v1H1z" fill="#ffe4eb" />
                </g>
              </g>
            ))}
      </g>
    </svg>
  );
}
