import { useDecorStore } from "../../stores/useDecorStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { ambientLabels, resolveAmbientScene } from "../../systems/audio/ambient";
import { resolveSeason } from "../../systems/companion/decor";
import { useLocalDay } from "../pet/useLocalDay";

export function useSeasonSound() {
  useLocalDay();
  const setting = useDecorStore((s) => s.data.season);
  const night = useSettingsStore((s) => s.night);
  const scene = resolveAmbientScene("auto", resolveSeason(setting, new Date()), night);
  return ambientLabels[scene!];
}
