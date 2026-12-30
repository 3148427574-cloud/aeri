export type CloudConfig = { baseUrl: string; model: string; apiKey: string };
export type LocalConfig = { preset: "ollama" | "lmstudio" | "custom"; baseUrl: string; model: string };
export type Connection = {
  provider: "cloud" | "local";
  config: CloudConfig;
  local: LocalConfig;
  city: string;
};
export type ModelTarget =
  | ({ provider: "cloud" } & CloudConfig)
  | { provider: "local"; baseUrl: string; model: string };

export const presets = {
  ollama: "http://127.0.0.1:11434/v1",
  lmstudio: "http://127.0.0.1:1234/v1",
};
export const defaultConfig: CloudConfig = {
  baseUrl: "https://api.deepseek.com",
  apiKey: "",
  model: "deepseek-chat",
};
export const invalidLocal =
  "请使用 HTTP 本机地址 localhost、127.0.0.1 或 [::1]，不含认证信息、查询参数或片段。";

export function isLoopbackUrl(base: string) {
  if (
    !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(base) ||
    /[\s\x00-\x1f\x7f?#@\\]/.test(base)
  )
    return false;
  try {
    const url = new URL(base);
    return url.port !== "0" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

export function checkCloud(config: CloudConfig, previous?: CloudConfig) {
  let url: URL;
  try {
    url = new URL(config.baseUrl);
  } catch {
    throw new Error("请填写有效的 HTTPS 接口地址。");
  }
  if (
    previous?.apiKey &&
    previous.apiKey.trim() === config.apiKey &&
    new URL(previous.baseUrl).origin !== url.origin
  )
    throw new Error("接口域名已改变。请先更换或清空原密钥，避免把它发送给其他服务。");
  const host = url.hostname.replace(/\.+$/, "");
  if (/^(?:.*\.)?localhost$|^127\.|^0\.0\.0\.0$|^\[::(?:1|ffff:7f[\da-f]{2}:[\da-f]+)?\]$/i.test(host))
    throw new Error("本机接口请切换到本地模型，避免泄露云端密钥。");
  if (url.protocol !== "https:" || url.username || url.password || /[?#\\]/.test(config.baseUrl))
    throw new Error("请填写有效的 HTTPS 接口地址，不含认证信息、查询参数或片段。");
}

export function restoreConnection(saved?: Partial<Connection> | null): Connection {
  const config = { ...defaultConfig, ...saved?.config };
  const legacyLocal = !saved?.provider && isLoopbackUrl(config.baseUrl);
  const local = saved?.local;
  return {
    provider: saved?.provider === "local" || legacyLocal ? "local" : "cloud",
    config,
    city: saved?.city ?? "",
    local: {
      preset: legacyLocal ? "custom" : (local?.preset ?? "ollama"),
      baseUrl: legacyLocal
        ? config.baseUrl.replace(/\/chat\/completions\/?$/, "")
        : (local?.baseUrl ?? presets.ollama),
      model: legacyLocal ? config.model : (local?.model ?? ""),
    },
  };
}

// Whitelist fields at the boundary, even if an older save contains extra keys.
export function activeTarget(state: Connection): ModelTarget {
  if (state.provider === "local") {
    const { baseUrl, model } = state.local;
    return { provider: "local", baseUrl, model };
  }
  const { baseUrl, model, apiKey } = state.config;
  return { provider: "cloud", baseUrl, model, apiKey };
}

export function parseModels(json: unknown): string[] {
  const data = json as { data?: unknown; models?: unknown } | null;
  const names = new Set<string>();
  for (const [list, field] of [
    [data?.data, "id"],
    [data?.models, "name"],
  ] as const) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const name = item?.[field];
      if (typeof name === "string" && name.trim()) names.add(name.trim());
    }
  }
  return [...names];
}

// Rebuild from known fields only, including for legacy chat-embedded configs.
export function publicConnection(saved?: Partial<Connection> | null): Connection {
  const { provider, config, local, city } = restoreConnection(saved);
  return {
    provider, city,
    config: { baseUrl: config.baseUrl, model: config.model, apiKey: "" },
    local: { preset: local.preset, baseUrl: local.baseUrl, model: local.model },
  };
}
