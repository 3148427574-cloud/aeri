export const pageKeys = ["shirt", "paw", "chat", "sound", "memory", "water", "chip", "gear", "user"] as const;
export type PageKey = (typeof pageKeys)[number];

export function shortcutPage(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
  editable?: boolean;
}): PageKey | null {
  const { key, metaKey, ctrlKey, altKey, shiftKey, isComposing, editable } = event;
  if (!(metaKey || ctrlKey) || altKey || shiftKey || isComposing || editable) return null;
  return /^[1-9]$/.test(key) ? pageKeys[Number(key) - 1] : null;
}
