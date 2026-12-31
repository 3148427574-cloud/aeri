import { useEffect, useState } from "react";
import { countdown, focusTagLabels, type Focus } from "../../systems/companion/presence";

export function Hourglass() {
  return (
    <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true" shapeRendering="crispEdges">
      <path
        fill="currentColor"
        d="M1 0h10v2H1zM2 2h1v3h1v1H2zm7 0h1v4H8V5h1zM4 6h4v2H4zM2 8h2v1H3v3H2zm6 0h2v4H9V9H8zM1 12h10v2H1z"
      />
      <path fill="#eea34b" d="M4 3h4v2H4zm1 6h2v1h1v1H4v-1h1z" />
    </svg>
  );
}

export function FocusTime({ focus }: { focus: Focus }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <time role="timer">{focus.tag && focusTagLabels[focus.tag] + " · "}{countdown(focus, now)}</time>;
}
