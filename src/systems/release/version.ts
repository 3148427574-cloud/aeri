export const appVersion = "2.21.0";
const releases = "https://github.com/3148427574-cloud/aeri/releases";

// Compare the stable installed version to a strict SemVer tag, ignoring build metadata.
const numeric = "(0|[1-9]\\d*)";
const identifier = "(?:0|[1-9]\\d*|[0-9]*[a-zA-Z-][a-zA-Z0-9-]*)";
const pattern = new RegExp(
  `^v?${numeric}\\.${numeric}\\.${numeric}(?:-(${identifier}(?:\\.${identifier})*))?(?:\\+[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)*)?$`,
);
function parse(tag: string) {
  return tag.length <= 256 && !/\s/.test(tag) ? pattern.exec(tag) : null;
}
export function newer(tag: string) {
  const match = parse(tag);
  if (!match) return false;
  const current = appVersion.split(".");
  for (let i = 0; i < 3; i++) {
    const next = BigInt(match[i + 1]),
      installed = BigInt(current[i]);
    if (next !== installed) return next > installed;
  }
  return false;
}

export function allowedRelease(url: string) {
  const prefix = releases + "/tag/";
  return url === releases || (url.startsWith(prefix) && !!parse(url.slice(prefix.length)));
}

export function formatVersionSummary(runtime: "desktop" | "browser", backupSpan: string) {
  const env = runtime === "desktop" ? "桌面端" : "浏览器预览";
  return `Aeri v${appVersion}（${env} · 备份兼容 ${backupSpan}）`;
}

export type Update = {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseUrl: string;
  notes: string;
  publishedAt: string | null;
  status: "preview" | "update" | "current" | "offline" | "unavailable";
};
