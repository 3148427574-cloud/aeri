import { waterDefaults, waterPreferences } from "../systems/water/journal.ts";
import { isNightHour } from "../systems/release/daylight.ts";
import type { Pet } from "../systems/animation/animations";
import type { Layout } from "../systems/companion/room";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  checkCloud,
  publicConnection,
  restoreConnection,
  type Connection,
} from "../systems/ai/connection.ts";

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
  autoDayNight: false,
  indoors: false,
  dayLamp: false,
  nightLamp: true,
};

const defaults = {
  ...appearance,
  layouts: {} as Partial<Record<Pet, Layout>>,
  onTop: true,
  petVisible: true,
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
  water: waterDefaults,
};

type Preferences = typeof defaults;

export const useSettingsStore = create<
  Preferences & {
    update: (changes: Partial<Preferences>) => void;
  }
>()(
  persist((set) => ({
    ...defaults,
    update(changes) {
      if (changes.autoDayNight === true) set({ ...changes, night: isNightHour(new Date()) });
      else if (changes.night !== undefined) set({ ...changes, autoDayNight: false });
      else set(changes);
    },
  }), {
    name: "aeri_preferences",
    merge: (saved, current) => {
      const values = saved as Partial<Preferences> | undefined;
      return {
        ...current,
        ...values,
        autoDayNight: values?.autoDayNight === true,
        water: waterPreferences(values?.water),
      };
    },
  }),
);

type Security = "loading" | "secure" | "preview" | "session" | "failed";
const native = isTauri();
export const useKeyStatus = create<{ status: Security }>(() => ({ status: native ? "loading" : "preview" }));
const name = "aeri_connection";
const chat = "aeri_chat_store";
const origin = (url: string) => new URL(url).origin;

// A revision also notifies other webviews when only the Keychain value changed.
function write(connection: Connection) {
  window.localStorage.setItem(
    name,
    JSON.stringify({
      state: publicConnection(connection),
      version: 0,
      revision: crypto.randomUUID(),
    }),
  );
}

function read() {
  const storage = window.localStorage;
  const saved = JSON.parse(storage.getItem(name) || "null");
  const old = saved ? null : JSON.parse(storage.getItem(chat) || "null")?.state;
  return { connection: restoreConnection(saved?.state ?? old), legacy: !!old?.config };
}

function forgetLegacy() {
  const storage = window.localStorage;
  const entry = JSON.parse(storage.getItem(chat) || "null");
  if (!entry?.state?.config) return;
  const { config, city, ...history } = entry.state;
  storage.setItem(chat, JSON.stringify({ ...entry, state: history }));
}

function withLock<T>(run: () => Promise<T>): Promise<T> {
  return globalThis.navigator?.locks ? navigator.locks.request(name, run) : run();
}

// Bind the secret to its HTTPS origin inside the Keychain too. A changed
// localStorage record or an interrupted two-store save cannot redirect it.
function storeKey({ baseUrl, apiKey }: Connection["config"]) {
  if (!apiKey) return invoke("clear_api_key");
  return invoke("save_api_key", { key: JSON.stringify({ origin: origin(baseUrl), apiKey }) });
}

async function loadDesktop() {
  // Companion windows do not send chat requests and never need a copy of the secret.
  if (globalThis.location && new URLSearchParams(location.search).get("window") === "companion") {
    useKeyStatus.setState({ status: "session" });
    return { state: restoreConnection(), version: 0 };
  }
  const { connection, legacy } = read();
  const { config } = connection;
  try {
    if (!(await invoke<boolean>("has_secure_storage"))) {
      useKeyStatus.setState({ status: "session" });
      return { state: connection, version: 0 };
    }
    if (config.apiKey) {
      await storeKey(config);
      write(connection);
    } else {
      const raw = await invoke<string | null>("load_api_key");
      if (raw) {
        const item = JSON.parse(raw);
        if (typeof item.apiKey !== "string" || item.origin !== origin(config.baseUrl))
          throw Error("密钥与接口不匹配");
        config.apiKey = item.apiKey;
      }
      if (legacy) write(connection);
    }
    forgetLegacy();
    useKeyStatus.setState({ status: "loading" });
    return { state: connection, version: 0 };
  } catch {
    // Keep the original disk entry recoverable until migration succeeds.
    useKeyStatus.setState({ status: "failed" });
    return { state: publicConnection(connection), version: 0 };
  }
}

type ConnectionState = Connection & { save: (changes: Partial<Connection>) => Promise<void> };
export const useConnectionStore = create<ConnectionState>()(
  persist<ConnectionState, [], [], Connection>(
    (set, get) => ({
      ...restoreConnection(),
      async save(changes) {
        const before = get().config;
        const status = useKeyStatus.getState().status;
        if (status === "failed" || status === "loading") throw Error("请先恢复钥匙串访问权限。");
        if (changes.config) checkCloud(changes.config, before);
        if (status !== "secure" || !changes.config || before.apiKey === changes.config.apiKey) {
          set(changes);
          return;
        }
        const next = changes.config;
        await withLock(async () => {
          await storeKey(next);
          try {
            set(changes);
          } catch (error) {
            await storeKey(before);
            void useConnectionStore.persist.rehydrate();
            throw error;
          }
        });
      },
    }),
    {
      name,
      storage: {
        getItem() {
          if (native) {
            useKeyStatus.setState({ status: "loading" });
            return withLock(loadDesktop);
          }
          const { connection, legacy } = read();
          if (legacy) {
            write(connection);
            forgetLegacy();
          }
          return { state: connection, version: 0 };
        },
        setItem: (_, entry) => write(entry.state),
        removeItem: () => window.localStorage.removeItem(name),
      },
      partialize: publicConnection,
      merge: (saved, current) => {
        const next = restoreConnection(saved as Connection);
        const status = useKeyStatus.getState().status;
        if (
          (status === "preview" || status === "session") &&
          !next.config.apiKey &&
          current.config.apiKey &&
          origin(next.config.baseUrl) === origin(current.config.baseUrl)
        )
          next.config.apiKey = current.config.apiKey;
        return { ...current, ...next };
      },
      onRehydrateStorage: () => (_, error) => {
        if (error) useKeyStatus.setState({ status: "failed" });
        else if (useKeyStatus.getState().status === "loading") useKeyStatus.setState({ status: "secure" });
      },
    },
  ),
);
