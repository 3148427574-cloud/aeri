import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

export const desktop = isTauri();
export const role = desktop
  ? getCurrentWindow().label
  : (new URLSearchParams(location.search).get("window") ?? "settings");

export function openSettings(page?: string) {
  if (desktop) {
    void invoke("open_settings", { page }).catch((e) => window.alert(String(e)));
  } else {
    location.href = "./" + (page ? "#" + page : "");
  }
}

export function autostart(enabled?: boolean) {
  return invoke<boolean>("autostart", { enabled });
}

export function setOnTop(enabled: boolean) {
  return invoke<void>("set_pet_on_top", { enabled });
}
