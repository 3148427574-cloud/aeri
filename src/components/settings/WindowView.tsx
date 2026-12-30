import type { Season } from "../../systems/companion/decor";
import { useId } from "react";
import { useReducedMotion } from "../pet/PetSprite";
import { useSettingsStore } from "../../stores/useSettingsStore";
import s from "./WindowView.module.css";

// Coordinates match the four panes in tools/pixel/room.mjs. The mask keeps
// each petal behind the crossbars even when the preview is scaled down.
export function WindowView({ night, season }: { night: boolean; season: Season }) {
  const panes = useId();
  const reduced = useReducedMotion();
  const still = useSettingsStore((settings) => settings.frequency === "off");
  if (reduced || still) return null;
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
        {season === "winter"
          ? Array.from({ length: 16 }, (_, i) => (
              <g key={i} transform={`translate(${81 + ((i * 23) % 62)} 10)`}>
                <path
                  className={s.flake}
                  style={{ animationDelay: -(i * 0.76) + "s" }}
                  fill="#ffffff"
                  d={i % 4 ? "M0 0h1v2H0z" : "M0 -1h1v3H0zM-1 0h3v1h-3z"}
                />
              </g>
            ))
          : night
            ? [
                [107, 23],
                [123, 30],
                [142, 15],
                [91, 31],
              ].map(([x, y], i) => (
                <g key={x} transform={`translate(${x} ${y})`}>
                  <path
                    className={season === "summer" ? s.firefly : s.star}
                    style={{ animationDelay: -(i * 1.9) + "s" }}
                    fill={season === "summer" ? "#e5ff8d" : "#fff1b8"}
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
                  <g
                    className={season === "summer" ? s.rain : s.petal}
                    style={{ animationDelay: -(i * 2.1) + "s" }}
                  >
                    {season === "summer" ? (
                      <path d="M1 0h1v3H1zM0 3h1v2H0z" fill="#f3ffff" />
                    ) : season === "autumn" ? (
                      <path d="M1 -1h1v2h1V0h1v3H2v1H1V2H0V0h1z" fill="#da512d" />
                    ) : (
                      <>
                        <path d="M0 0h3v1H2v1H0z" fill="#f27ca1" />
                        <path d="M1 0h2v1H1z" fill="#ffe4eb" />
                      </>
                    )}
                  </g>
                </g>
              ))}
      </g>
    </svg>
  );
}
