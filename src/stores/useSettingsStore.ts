import type { Pet } from "../systems/animation/animations";
import type { Layout } from "../systems/companion/room";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { defaultConfig, restoreConnection, type Connection } from "../systems/ai/connection.ts";

export const accents = {
  iris: ["鸢尾紫", "#7559ed"],
  ocean: ["晴空蓝", "#4289ef"],
  mint: ["薄荷绿", "#22ac93"],
  amber: ["杏子橙", "#f39943"],
  rose: ["樱花粉", "#ed739b"],
  graphite: ["石墨灰", "#535b70"],
} as const;

export const appearance = {
  accent: "iris" as keyof typeof accents,
  size: 100,
  opacity: 100,
  night: false,
  indoors: false,
  dayLamp: false,
  nightLamp: true,
};

const defaults = {
  ...appearance,
  layouts: {} as Partial<Record<Pet, Layout>>,
  onTop: true,
  roam: true,
  windowPerch: true,
  cursorReaction: true,
  multiPet: false,
  petsAtHome: [] as Pet[],
  doubleTap: true,
  growthInChat: false,
  growthNotes: true,
  proactive: true,
  focusMinutes: 25,
  frequency: "normal" as "often" | "normal" | "rare" | "off",
  sensitivity: 1,
  showName: false,
  bubbleSeconds: 0,
  style: "friendly" as "friendly" | "brief" | "calm",
  history: true,
  water: { enabled: true, intervalSeconds: 1800, baselineDistance: 12, distanceThreshold: 4 },
};

type Preferences = typeof defaults;

export const useSettingsStore = create<
  Preferences & {
    update: (changes: Partial<Preferences>) => void;
  }
>()(
  persist((set) => ({ ...defaults, update: (changes) => set(changes) }), {
    name: "aeri_preferences",
  }),
);

// Before the standalone settings window, connection details lived alongside chat history.
function migrateConnection() {
  try {
    const { localStorage } = window;
    const entry = JSON.parse(localStorage.getItem("aeri_chat_store") || "null");
    if (!entry?.state?.config) return;
    const { config, city, ...history } = entry.state;
    if (!localStorage.getItem("aeri_connection")) {
      const state = { config: { ...defaultConfig, ...config }, city: city || "" };
      localStorage.setItem("aeri_connection", JSON.stringify({ state, version: 0 }));
    }
    localStorage.setItem("aeri_chat_store", JSON.stringify({ ...entry, state: history }));
  } catch {
    /* Keep unreadable or unwritable history intact. */
  }
}

migrateConnection();

export const useConnectionStore = create<
  Connection & {
    save: (changes: Partial<Connection>) => void;
  }
>()(
  persist(
    (set) => ({
      ...restoreConnection(),
      save: (changes) => set(changes),
    }),
    {
      name: "aeri_connection",
      merge: (saved, current) => ({ ...current, ...restoreConnection(saved as Partial<Connection>) }),
    },
  ),
);
