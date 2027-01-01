import { useLayoutEffect, useRef, useState } from "react";
import { playSfx } from "../../stores/useAudioStore";
import type { Pet } from "../../systems/animation/animations";
import { drawDailyFortune, isDrawnToday, readDrawnDay } from "../../systems/companion/fortune";
import { species } from "../../systems/companion/growth";
import { keepsakes } from "../../systems/companion/wishes";
import { useAvatar } from "../pet/avatars";
import Keepsake from "../pet/Keepsake";
import { useLocalDay } from "../pet/useLocalDay";
import s from "./Fortune.module.css";

const storageKey = "aeri_fortune_day_v1";
function alreadyDrawn() {
  try {
    return isDrawnToday(readDrawnDay(localStorage.getItem(storageKey)), Date.now());
  } catch {
    return false;
  }
}

function Cup() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#8b5034" d="M2 2h3v2h1v2h1V0h3v6h1V3h1V2h3v3h-1v2h-1v7h-1v2H4v-2H3V7H2V6h1V5H2z" />
      <path fill="#ffd783" d="M3 3h1v2h1v2H4V5H3zM8 1h1v6H8zM13 3h1v2h-1v2h-1V5h1z" />
      <path fill="#be4c3d" d="M3 7h10v2h-1v5h-1v1H5v-1H4V9H3z" />
      <path fill="#ff9470" d="M4 8h7v1H4zm1 2h1v4H5z" />
      <path fill="#ffe499" d="M8 9h1v2h2v1H9v2H8v-2H7v-1h1z" />
    </svg>
  );
}

export default function Fortune({ pet }: { pet: Pet }) {
  // A new day clears the open card, but switching pets keeps it unfolded.
  const day = useLocalDay();
  return <DailySlip key={day} pet={pet} />;
}

function DailySlip({ pet }: { pet: Pet }) {
  const [phase, setPhase] = useState<"fresh" | "shaking" | "open" | "closed">(
    () => alreadyDrawn() ? "closed" : "fresh",
  );
  const entry = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);
  const avatar = useAvatar();
  const slip = drawDailyFortune(pet, Date.now());
  const label = phase === "closed" ? "查看今日小签 · " + slip.tier : "抽一支今日小签";

  useLayoutEffect(() => {
    if (phase === "shaking") {
      // Reduced motion has no animation. A preference change can also cancel one in flight.
      const shake = entry.current?.querySelector("svg")?.getAnimations()[0];
      const show = () => setPhase("open");
      if (shake) void shake.finished.then(show, show);
      else show();
    } else if (phase === "open") {
      card.current?.focus({ preventScroll: true });
      card.current?.scrollIntoView({ block: "nearest" });
    } else if (wasOpen.current) {
      entry.current?.focus();
    }
    wasOpen.current = phase === "open";
  }, [phase]);

  function reveal() {
    if (phase === "shaking") return;
    if (phase === "closed" || alreadyDrawn()) {
      setPhase("open");
      return;
    }
    try {
      localStorage.setItem(storageKey, String(slip.day));
    } catch {
      // The slip can still be read and reopened while the journal is open.
    }
    playSfx("note");
    setPhase("shaking");
  }

  if (phase !== "open") {
    return (
      <button ref={entry} type="button" className={s.entry} aria-label={label} aria-expanded={false}
        aria-busy={phase === "shaking"} onClick={reveal}>
        <Cup />
        {label}
      </button>
    );
  }
  return (
    <section ref={card} className={s.card} role="region" aria-label="今日小签" tabIndex={-1}>
      <header>
        <strong className={s.seal}>{slip.tier}</strong>
        <div>
          <b>{slip.subtitle}</b>
          <div>今日小签 · <time dateTime={slip.dateLabel.replace(/\./g, "-")}>{slip.dateLabel}</time></div>
        </div>
      </header>
      <div className={s.advice}>
        <b>今日宜</b><span>{slip.goodFor}</span>
        <b>今日忌</b><span>{slip.avoid}</span>
      </div>
      <div className={s.lucky}>
        <span>幸运物</span>
        <Keepsake pet={slip.luckyPet} index={slip.luckyItemIndex} size={20} />
        <b>{keepsakes[slip.luckyPet][slip.luckyItemIndex]}</b>
      </div>
      <footer>
        <img src={avatar} alt={species[pet]} />
        <span>“{slip.petBlessing}”</span>
        <button type="button" aria-label="收起今日小签" aria-expanded={true} onClick={() => setPhase("closed")}>
          收起
        </button>
      </footer>
    </section>
  );
}
