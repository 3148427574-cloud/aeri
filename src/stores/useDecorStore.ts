import { useWaterStore } from "./useWaterStore";
import { create } from "zustand";
import { freshDecor, validDecor, familyEarnings, type Decor } from "../systems/companion/decor";
import { useGrowthStore } from "./useGrowthStore";
import { usePresenceStore } from "./usePresenceStore";

const key = "aeri_decor_v1";
function read(): Decor {
  const raw = localStorage.getItem(key);
  if (raw === null) return freshDecor();
  const data = JSON.parse(raw);
  if (!validDecor(data)) throw Error("Invalid room layout");
  return data;
}
export const useDecorStore = create<{ data: Decor; error: boolean }>(() => ({
  data: freshDecor(),
  error: false,
}));
export function syncDecor(changed: string | null) {
  if (changed !== null && changed !== key) return;
  try {
    useDecorStore.setState({ data: read(), error: false });
  } catch {
    useDecorStore.setState({ error: true });
  }
}
syncDecor(key);
// Only subscribe once a room or chat actually needs the décor catalog.
const onStorage = (event: StorageEvent) => syncDecor(event.key);
const onRestore = () => syncDecor(null);
window.addEventListener("storage", onStorage);
window.addEventListener("aeri-restored", onRestore);
if (import.meta.hot) import.meta.hot.dispose(() => {
  window.removeEventListener("storage", onStorage);
  window.removeEventListener("aeri-restored", onRestore);
});

// Always apply changes to the most recent valid local record. Never charge
// growth directly: the wallet is earned stars minus the owned collection.
export function editDecor(change: (before: Decor) => Decor) {
  try {
    const before = read();
    const data = change(before);
    if (!validDecor(data)) throw Error("Invalid room layout");
    if (data !== before) localStorage.setItem(key, JSON.stringify(data));
    useDecorStore.setState({ data, error: false });
    return data !== before;
  } catch {
    useDecorStore.setState({ error: true });
    return false;
  }
}

export function useFamilyJournals() {
  const growths = useGrowthStore();
  const diaries = usePresenceStore((s) => s.diaries);
  const waterBonus = useWaterStore((s) => s.journal.bonus);
  return { growths, diaries, waterBonus };
}

export function useEarnings() {
  return familyEarnings(useFamilyJournals());
}
