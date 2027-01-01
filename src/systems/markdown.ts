export const pad = (n: number) => String(n).padStart(2, "0");
export const dateLabel = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");

// Redact literal credentials too, even if pasted into an otherwise ordinary message.
export function redact(text: string, key: string) {
  const hidden = "【已隐藏】";
  const hideKey = (value: string) => key ? value.split(key).join(hidden) : value;
  const clean = hideKey(text).replace(/\r\n?|[\p{Zl}\p{Zp}]/gu, "\n")
    .replace(/\t/g, " ")
    .replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\p{Cf}]/gu, "");
  // Removing invisible characters can also reassemble a pasted key.
  return hideKey(clean)
    .replace(/(?:(?:[a-z][\w+.-]{0,30}:)?\/\/|www\.|localhost:\d+|127\.0\.0\.1:)[^\s<>"'，。！？、]*/gi, hidden)
    .replace(/(?:api[ _-]?key|密钥|authorization|(?:access[_-]?)?token|base[_-]?url)["']?(?:\s*[:=：]|\s+是?)\s*[^\n]+/gi, hidden)
    .replace(/\b(?:bearer\s+|sk[-_]|AIza|gh[pors]_)[\w.+/=-]+/gi, hidden);
}

// Indented code keeps every line literal, including HTML, fences and Markdown links.
export function markdownBody(text: string, key: string) {
  return redact(text, key).replace(/^/gm, "    ");
}
