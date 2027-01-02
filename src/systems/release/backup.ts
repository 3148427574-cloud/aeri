import { ambientDefaults, isAmbientMode, isAmbientVolume } from "../audio/ambient.ts";
import { stretchIntervals, validJournal, waterKey } from "../water/journal.ts";
import { pets, type Pet } from "../animation/animations.ts";
import { isBirthday } from "../companion/passport.ts";
import { isGrowth, kinds, type Growth } from "../companion/growth.ts";
import { validateDiary, type Diary } from "../companion/presence.ts";
import { validDecor, type Decor } from "../companion/decor.ts";
import { readLayout } from "../companion/room.ts";
import { checkCloud, isLoopbackUrl, publicConnection, type Connection } from "../ai/connection.ts";
import { appVersion } from "./version.ts";

export const maxBytes = 10 * 1024 * 1024;
export const legacyVersions = ["2.0.0", "2.1.0", "2.2.0", "2.3.0", "2.4.0", "2.5.0", "2.6.0", "2.7.0", "2.8.0", "2.9.0", "2.10.0", "2.11.0", "2.12.0", "2.13.0", "2.14.0", "2.15.0", "2.16.0", "2.17.0", "2.18.0", "2.19.0", "2.20.0", "2.21.0", "2.22.0", "2.23.0", "2.24.0"] as const;
export const backupVersions = [...legacyVersions, appVersion];
export type BackupTarget = "current" | (typeof legacyVersions)[number];
type Data = Record<string, unknown>;
type Disk = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type Backup = {
  format: "aeri-backup";
  version: 1;
  appVersion: string;
  exportedAt: string;
  data: Data;
};

type Rule = (v: unknown) => boolean;
type Schema = Record<string, Rule>;
const text: Rule = (v) => typeof v === "string";
const bool: Rule = (v) => typeof v === "boolean";
const range =
  (min = 0, max = Number.MAX_SAFE_INTEGER): Rule =>
  (v) =>
    typeof v === "number" && v >= min && v <= max;
const count: Rule = (v) => Number.isSafeInteger(v) && range()(v);
const one =
  (...values: unknown[]): Rule =>
  (v) =>
    values.includes(v);
const list =
  (check: Rule): Rule =>
  (v) =>
    Array.isArray(v) && v.every(check);
const object = (v: unknown): v is Data => !!v && typeof v === "object" && !Array.isArray(v);
const only = (v: unknown, fields: readonly string[]) =>
  object(v) && Object.keys(v).every((k) => fields.includes(k));
function fields(schema: Schema, required = Object.keys(schema)): Rule {
  return (v) =>
    object(v) &&
    required.every((k) => Object.hasOwnProperty.call(v, k)) &&
    Object.entries(v).every(([k, value]) => Object.hasOwnProperty.call(schema, k) && schema[k](value));
}
const avatar = one(...pets, "custom");
const image: Rule = (v) =>
  typeof v === "string" && /^data:image\/(png|jpeg|webp|gif);base64,[a-zA-Z0-9+/]+=*$/.test(v);
const message = fields(
  {
    id: text,
    timestamp: count,
    role: one("user", "assistant", "system"),
    content: text,
    avatar,
  },
  ["role", "content"],
);
const memory = fields(
  {
    id: text,
    category: one("profile", "preference", "habit", "fact", "interaction"),
    content: text,
    importance: range(1, 5),
    createdAt: count,
    updatedAt: count,
    lastAccessedAt: count,
    accessCount: count,
    source: one("auto", "manual"),
    avatar,
  },
  [
    "id",
    "category",
    "content",
    "importance",
    "createdAt",
    "updatedAt",
    "lastAccessedAt",
    "accessCount",
    "source",
  ],
);
const schemas: Record<string, Schema> = {
  aeri_chat_store: { messages: list(message) },
  aeri_memory_palace: {
    memories: list(memory),
    enabled: bool,
    autoExtract: bool,
    maxInjectCount: range(1, 10),
  },
  aeri_preferences: {
    accent: one("iris", "ocean", "mint", "amber", "rose", "graphite"),
    size: range(50, 150),
    opacity: range(20, 100),
    night: bool,
    autoDayNight: bool,
    indoors: bool,
    dayLamp: bool,
    nightLamp: bool,
    layouts: (v) => object(v) && only(v, pets) && Object.values(v).every((l) => readLayout(l) === l),
    onTop: bool,
    petVisible: bool,
    roam: bool,
    windowPerch: bool,
    cursorReaction: bool,
    multiPet: bool,
    petsAtHome: list(one(...pets)),
    doubleTap: bool,
    growthInChat: bool,
    growthNotes: bool,
    proactive: bool,
    focusMinutes: one(15, 25, 45),
    frequency: one("often", "normal", "rare", "off"),
    sensitivity: range(0.5, 2),
    showName: bool,
    bubbleSeconds: range(0, 60),
    style: one("friendly", "brief", "calm"),
    history: bool,
    water: fields({
      enabled: bool,
      intervalSeconds: range(1, 86400),
      baselineDistance: range(),
      distanceThreshold: range(),
      stretchEnabled: bool,
      stretchIntervalSeconds: one(...stretchIntervals),
    }, ["enabled", "intervalSeconds", "baselineDistance", "distanceThreshold"]),
  },
  aeri_user_profile: {
    userName: text,
    birthday: isBirthday,
    petName: text,
    petAvatar: avatar,
    customPet: (v) => v === "" || image(v),
    userAvatar: (v) => image(v) || (typeof v === "string" && !/^(http|data:)/i.test(v)),
  },
  aeri_audio_settings: {
    ambientMode: isAmbientMode,
    ambientVolume: isAmbientVolume,
    ambientFocusOnly: bool,
    sfxEnabled: bool,
    sfxVolume: range(0, 1),
    ttsEnabled: bool,
    outputChannel: one("hardware", "pc"),
    voiceURI: text,
    volume: range(0, 1),
    pitch: range(0, 2),
    rate: range(0.1, 10),
  },
  aeri_hardware_settings: { lastConnectedPort: text, baudRate: range(1, 4000000) },
  aeri_connection: {
    provider: one("local", "cloud"),
    city: text,
    config: fields({ baseUrl: text, model: text, apiKey: one("") }),
    local: fields({
      preset: one("ollama", "lmstudio", "custom"),
      baseUrl: (v) => typeof v === "string" && isLoopbackUrl(v),
      model: text,
    }),
  },
};
const growth = "aeri_growth_v1_",
  presence = "aeri_presence_v1_";
const keys = [
  ...Object.keys(schemas),
  waterKey,
  "aeri_decor_v1",
  ...pets.flatMap((pet) => [growth + pet, presence + pet]),
];

function valid(key: string, value: unknown) {
  if (key === waterKey) return validJournal(value);
  if (key.startsWith(growth)) {
    const g = value as Growth;
    return (
      isGrowth(g) &&
      only(g, [
        "version",
        "counts",
        "days",
        "points",
        "first",
        "lastCredit",
        "scores",
        "recent",
        "notes",
        "mood",
        "wish",
      ]) &&
      only(g.counts, kinds) &&
      only(g.lastCredit, kinds) &&
      g.recent.every((m) => only(m, ["at", "kind"])) &&
      (!g.notes || g.notes.every((n) => only(n, ["at", "reason", "days", "lead"]))) &&
      (!g.mood || only(g.mood, ["at", "value"])) &&
      (!g.wish || only(g.wish, ["day", "activity", "reward", "counts", "completedAt"]))
    );
  }
  if (key.startsWith(presence)) {
    const d = value as Diary;
    validateDiary(d);
    return (
      only(d, [
        "seen",
        "bonus",
        "spokenAt",
        "reunionDay",
        "sessions",
        "minutes",
        "entries",
        "day",
        "signals",
      ]) &&
      d.entries.every((e) =>
        only(e, [
          "at",
          "kind",
          ...({ invite: ["item"], return: ["days"], focus: ["minutes", "complete"], water: ["cups"], stretch: [] })[e.kind],
        ]),
      )
    );
  }
  if (key === "aeri_decor_v1") {
    const decor = value as Decor;
    return (
      validDecor(decor) &&
      only(decor, ["layouts", "owned", "season", "festive", "accessories", "wearing"]) &&
      Object.values(decor.layouts).every((l) => Object.values(l).every((p) => only(p, ["x", "y"])))
    );
  }
  if (!object(value) || value.version !== 0 || !only(value, ["state", "version"]) || !object(value.state))
    return false;
  const schema = schemas[key];
  const required =
    key === "aeri_connection"
      ? Object.keys(schema)
      : key === "aeri_chat_store"
        ? ["messages"]
        : key === "aeri_memory_palace"
          ? ["memories"]
          : [];
  if (!fields(schema, required)(value.state)) return false;
  if (key === "aeri_connection") {
    const c = value.state as Connection;
    if (!(c.provider === "local" && isLoopbackUrl(c.config.baseUrl))) checkCloud(c.config);
  }
  return true;
}

export function parseBackup(json: string): Backup {
  if (new TextEncoder().encode(json).length > maxBytes) throw Error("备份不能超过 10 MB");
  try {
    const b = JSON.parse(json);
    if (
      !only(b, ["format", "version", "appVersion", "exportedAt", "data"]) ||
      b.format !== "aeri-backup" ||
      b.version !== 1 ||
      !backupVersions.includes(b.appVersion) ||
      typeof b.exportedAt !== "string" ||
      new Date(b.exportedAt).toISOString() !== b.exportedAt ||
      !object(b.data) ||
      !b.data.aeri_connection ||
      !Object.entries(b.data).every(([key, value]) => keys.includes(key) && valid(key, value))
    )
      throw Error();
    return b;
  } catch {
    throw Error("备份格式、版本或存档内容无效，未更改本机数据。");
  }
}

function fillAudio(data: Data) {
  const audio = data.aeri_audio_settings as { state: Data } | undefined;
  data.aeri_audio_settings = { version: 0, state: { ...ambientDefaults, ...audio?.state } };
}

// Older readers reject every unknown key. Only project a validated copy,
// never the live stores, and leave the normal export lossless.
function legacyBackup(backup: Backup, target: Exclude<BackupTarget, "current">) {
  const { data } = backup;
  backup.appVersion = target;
  // All v1 fields are supported from 2.3 onwards.
  if (!["2.0.0", "2.1.0", "2.2.0"].includes(target)) return JSON.stringify(backup);
  const profile = data.aeri_user_profile as { state: Data } | undefined;
  if (profile) delete profile.state.birthday;
  const prefs = (data.aeri_preferences as { state: Data } | undefined)?.state;
  if (prefs) delete prefs.autoDayNight;
  const audio = (data.aeri_audio_settings as { state: Data }).state;
  if (target !== "2.2.0") {
    for (const field of Object.keys(ambientDefaults)) delete audio[field];
  }
  if (target === "2.0.0") {
    delete audio.sfxEnabled;
    delete audio.sfxVolume;
    delete data[waterKey];
    if (prefs) {
      delete prefs.petVisible;
      if (object(prefs.water)) {
        delete prefs.water.stretchEnabled;
        delete prefs.water.stretchIntervalSeconds;
      }
    }
    const decor = data.aeri_decor_v1 as Decor | undefined;
    if (decor) {
      delete decor.accessories;
      delete decor.wearing;
    }
    for (const pet of pets) {
      const diary = data[presence + pet] as Diary | undefined;
      if (diary) diary.entries = diary.entries.filter((e) => e.kind !== "water" && e.kind !== "stretch");
    }
  }
  return JSON.stringify(backup);
}

export function exportBackup(disk: Disk, runtimeKey = "", target: BackupTarget = "current") {
  const data: Data = {};
  for (const key of keys) {
    const raw = disk.getItem(key);
    if (raw !== null) data[key] = JSON.parse(raw);
  }
  if (data.aeri_audio_settings === undefined || valid("aeri_audio_settings", data.aeri_audio_settings))
    fillAudio(data);
  const chat = (data.aeri_chat_store as { state: Connection & { messages: unknown[] } })?.state;
  const connection = (data.aeri_connection as { state: Connection })?.state ?? chat;
  data.aeri_connection = { version: 0, state: publicConnection(connection) };
  if (chat) data.aeri_chat_store = { version: 0, state: { messages: chat.messages } };
  const secrets = [runtimeKey, connection?.config?.apiKey, chat?.config?.apiKey].filter(Boolean);
  const json = JSON.stringify(
    {
      format: "aeri-backup",
      version: 1,
      appVersion,
      exportedAt: new Date().toISOString(),
      data,
    },
    (field, value) => {
      // Also mask accidental echoes in stored conversation and memory text.
      if (typeof value === "string") {
        for (const secret of secrets) {
          if (field === "content") value = value.split(secret).join("[已隐藏]");
          else if (value === secret || (secret.length >= 8 && value.includes(secret)))
            throw Error("其他存档字段中包含密钥，已停止导出。");
        }
      }
      return value;
    },
  );
  const backup = parseBackup(json);
  return target === "current" ? json : legacyBackup(backup, target);
}

export function summary({ data }: Backup) {
  const memory = data.aeri_memory_palace as { state: { memories: unknown[] } } | undefined;
  return {
    pets: pets.filter((p) => data[growth + p] || data[presence + p]).length,
    memories: memory?.state.memories.length ?? 0,
    furniture: (data.aeri_decor_v1 as Decor | undefined)?.owned.length ?? 0,
  };
}

export type AvatarId = Pet | "custom";
type Metric = { current: number; incoming: number; delta: number };
export type BackupDiff = {
  points: Metric;
  keepsakes: Metric;
  focusMinutes: Metric;
  memories: Metric;
  messages: Metric;
  furniture: Metric;
  accessories: Metric;
  activePet: { current: AvatarId; incoming: AvatarId; changed: boolean };
  connection: {
    currentProvider: Connection["provider"];
    incomingProvider: Connection["provider"];
    providerChanged: boolean;
    hasLocalKey: boolean;
    keptLocalCloudOrigin: boolean;
  };
  perPet: {
    pet: Pet;
    currentPoints: number;
    incomingPoints: number;
    currentKeepsakes: number;
    incomingKeepsakes: number;
    currentFocusMinutes: number;
    incomingFocusMinutes: number;
    changed: boolean;
  }[];
  changedPetsCount: number;
  regressions: string[];
  hasRegression: boolean;
  identical: boolean;
};

// Project only the fields needed for comparison, even for unvalidated local records.
function snapshot(read: (key: string) => unknown, connection?: Connection) {
  const record = (value: unknown): Data => object(value) ? value : {};
  const state = (key: string) => record(record(read(key)).state);
  const length = (value: unknown) => Array.isArray(value) ? value.length : 0;
  const number = (value: unknown) => typeof value === "number" && count(value) ? value : 0;
  const perPet = pets.map((pet) => {
    const g = record(read(growth + pet));
    const counts = record(g.wish).counts;
    return {
      pet,
      points: number(g.points),
      keepsakes: Array.isArray(counts) ? counts.slice(0, 3).filter(Boolean).length : 0,
      focusMinutes: number(record(read(presence + pet)).minutes),
    };
  });
  const total = (key: "points" | "keepsakes" | "focusMinutes") =>
    perPet.reduce((sum, row) => sum + row[key], 0);
  const decor = record(read("aeri_decor_v1"));
  const id = state("aeri_user_profile").petAvatar;
  const activePet: AvatarId = id === "custom" ? id : pets.find((pet) => pet === id) ?? "puppy";
  const ai = connection ?? state("aeri_connection");
  const provider: Connection["provider"] = ai.provider === "local" ? "local" : "cloud";
  const config = record(ai.config);
  return {
    perPet, activePet, provider,
    hasKey: typeof config.apiKey === "string" && !!config.apiKey,
    baseUrl: typeof config.baseUrl === "string" ? config.baseUrl : "",
    points: total("points"),
    keepsakes: total("keepsakes"),
    focusMinutes: total("focusMinutes"),
    memories: length(state("aeri_memory_palace").memories),
    messages: length(state("aeri_chat_store").messages),
    furniture: length(decor.owned),
    accessories: length(decor.accessories),
  };
}

export function compareBackup(disk: Disk, backup: Backup, currentConnection?: Connection): BackupDiff {
  const local = snapshot((key) => {
    try {
      return JSON.parse(disk.getItem(key) ?? "null");
    } catch {
      return undefined;
    }
  }, currentConnection);
  const next = snapshot((key) => backup.data[key]);
  const perPet = local.perPet.map(({ pet, points, keepsakes, focusMinutes }, i) => {
    const incoming = next.perPet[i];
    return {
      pet,
      currentPoints: points, incomingPoints: incoming.points,
      currentKeepsakes: keepsakes, incomingKeepsakes: incoming.keepsakes,
      currentFocusMinutes: focusMinutes, incomingFocusMinutes: incoming.focusMinutes,
      changed: points !== incoming.points || keepsakes !== incoming.keepsakes || focusMinutes !== incoming.focusMinutes,
    };
  });
  const changedPetsCount = perPet.filter((row) => row.changed).length;
  const activePet = { current: local.activePet, incoming: next.activePet, changed: local.activePet !== next.activePet };
  let keptLocalCloudOrigin = false;
  if (local.hasKey) {
    try {
      keptLocalCloudOrigin = new URL(local.baseUrl).origin !== new URL(next.baseUrl).origin;
    } catch {
      // A broken local URL has no comparable origin.
    }
  }
  const connection = {
    currentProvider: local.provider,
    incomingProvider: next.provider,
    providerChanged: local.provider !== next.provider,
    hasLocalKey: local.hasKey,
    keptLocalCloudOrigin,
  };
  const regressions: string[] = [];
  function metric(current: number, incoming: number, label?: string): Metric {
    if (label && incoming < current) regressions.push(label);
    return { current, incoming, delta: incoming - current };
  }
  const metrics = {
    points: metric(local.points, next.points, "成长点"),
    keepsakes: metric(local.keepsakes, next.keepsakes, "纪念物"),
    focusMinutes: metric(local.focusMinutes, next.focusMinutes, "专注时长"),
    memories: metric(local.memories, next.memories, "长期记忆"),
    messages: metric(local.messages, next.messages, "聊天记录"),
    furniture: metric(local.furniture, next.furniture, "小屋家具"),
    accessories: metric(local.accessories, next.accessories),
  };
  return {
    ...metrics, activePet, connection, perPet, changedPetsCount, regressions,
    hasRegression: regressions.length > 0,
    identical: !changedPetsCount && !activePet.changed && !connection.providerChanged &&
      !keptLocalCloudOrigin && Object.values(metrics).every((m) => m.delta === 0),
  };
}

// Precompute the entire write set. Shrink first so reversing the applied
// operations also fits within the original quota. Never snapshot unrelated keys.
export function restoreBackup(disk: Disk, backup: Backup, current?: Connection, defaults: Data = {}) {
  const { data } = parseBackup(JSON.stringify(backup));
  fillAudio(data);
  const local = JSON.parse(disk.getItem("aeri_connection") || "null")?.state;
  const before = current ?? local;
  const incoming = (data.aeri_connection as { state: Connection }).state;
  if (before?.config?.apiKey) {
    // Do not pair the local credential with an imported endpoint.
    if (new URL(before.config.baseUrl).origin !== new URL(incoming.config.baseUrl).origin)
      incoming.config = publicConnection(before).config;
  }
  const changes = keys
    .map((key) => {
      const old = disk.getItem(key);
      // Never copy an unmigrated credential into a newly written record.
      if (key === "aeri_connection" && local?.config?.apiKey) return { key, old, next: old, delta: 0 };
      const entry = data[key];
      const value =
        defaults[key] && key !== "aeri_connection"
          ? { version: 0, state: { ...(defaults[key] as Data), ...(entry as { state: Data })?.state } }
          : entry;
      const next = value === undefined ? null : JSON.stringify(value);
      return { key, old, next, delta: (next?.length ?? 0) - (old?.length ?? 0) };
    })
    .filter((c) => c.next !== c.old)
    .sort((a, b) => a.delta - b.delta);
  const apply = (key: string, value: string | null) =>
    value === null ? disk.removeItem(key) : disk.setItem(key, value);
  const done: typeof changes = [];
  try {
    for (const change of changes) {
      apply(change.key, change.next);
      done.push(change);
    }
    disk.setItem("aeri_restore", crypto.randomUUID());
  } catch {
    for (const { key, old } of done.reverse()) apply(key, old);
    throw Error("恢复失败，已回滚。请检查本机存储空间。");
  }
}
