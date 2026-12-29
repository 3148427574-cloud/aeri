import { useEffect, useState } from "react";
import { localDay } from "../../systems/companion/wishes";

export function useLocalDay() {
  const [day, setDay] = useState(() => localDay());
  useEffect(() => {
    let timer: number;
    function refresh() {
      setDay(localDay());
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      clearTimeout(timer);
      timer = window.setTimeout(refresh, Math.max(100, midnight.getTime() - Date.now() + 50));
    }
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return day;
}
