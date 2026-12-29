import { useSyncExternalStore } from "react";

function subscribe(refresh: () => void) {
  document.addEventListener("visibilitychange", refresh);
  return () => document.removeEventListener("visibilitychange", refresh);
}

// Closing settings hides the WebView without unmounting the React tree.
export function usePageVisible() {
  return useSyncExternalStore(subscribe, () => !document.hidden);
}
