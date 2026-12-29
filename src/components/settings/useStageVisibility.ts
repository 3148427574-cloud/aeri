import { useEffect, useRef, useState, useSyncExternalStore } from "react";

function subscribe(refresh: () => void) {
  document.addEventListener("visibilitychange", refresh);
  return () => document.removeEventListener("visibilitychange", refresh);
}

// The settings WebView stays mounted when hidden. Scrolling to the journal
// can also take the whole stage out of view while the page is still visible.
export function useStageVisibility() {
  const stage = useRef<HTMLDivElement>(null);
  const pageVisible = useSyncExternalStore(subscribe, () => !document.hidden);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = stage.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      setInView(entries[entries.length - 1].isIntersecting);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { stage, visible: pageVisible && inView };
}
