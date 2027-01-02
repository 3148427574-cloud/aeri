import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatMemoriesMarkdown,
  formatMemoriesSummaryText,
  memoryScopeCounts,
} from "../../src/systems/memory/export.ts";
import { countCoreMemories, isCoreMemory, memoryCategoryCounts, memorySortLabels, memoryTemplates, sortMemories } from "../../src/systems/memory/organize.ts";
import { CATEGORY_LABELS, maxMemories } from "../../src/systems/memory/types.ts";

const now = new Date(2026, 0, 2, 0, 3);
const note = (avatar, content = "周末散步") => ({
  avatar, content, category: "habit", importance: 4, source: "manual",
});

test("memory sorts use both keys, preserve ties and leave the original array untouched", () => {
  const entry = (id, createdAt, updatedAt, importance) => Object.freeze({ id, createdAt, updatedAt, importance });
  const items = Object.freeze([
    entry("a", 1, 5, 3), entry("b", 2, 5, 3), entry("c", 1, 3, 5),
    entry("d", 1, 3, 5), entry("e", 3, 6, 2), entry("f", 2, 4, 5),
  ]);
  assert.deepEqual(memorySortLabels, { recent: "最近更新", importance: "重要度优先", oldest: "最早记录" });
  const ids = (entries) => entries.map((m) => m.id).join("");
  for (const [sort, expected] of Object.entries({ recent: "ebafcd", importance: "fcdabe", oldest: "cdafbe" })) {
    const result = sortMemories(items, sort);
    assert.notEqual(result, items);
    assert.equal(ids(result), expected);
    assert.equal(ids(items), "abcdef");
  }
});

test("memory category counts summarize all five categories and ignore unknown keys", () => {
  assert.deepEqual(memoryCategoryCounts([]), {
    profile: 0, preference: 0, habit: 0, fact: 0, interaction: 0,
  });
  const sample = Object.freeze([
    { category: "profile" },
    { category: "preference" },
    { category: "preference" },
    { category: "habit" },
    { category: "fact" },
    { category: "interaction" },
    { category: "interaction" },
    { category: "interaction" },
    { category: "__proto__" },
    { category: "toString" },
    { category: "unknown" },
  ]);
  assert.deepEqual(memoryCategoryCounts(sample), {
    profile: 1, preference: 2, habit: 1, fact: 1, interaction: 3,
  });
});

test("core memory helpers identify importance 4 and 5 only and ignore non-finite values", () => {
  assert.equal(countCoreMemories([]), 0);
  const sample = Object.freeze([
    { importance: 1 },
    { importance: 3 },
    { importance: 3.9 },
    { importance: 4 },
    { importance: 5 },
    { importance: Number.NaN },
    { importance: Number.POSITIVE_INFINITY },
  ]);
  assert.deepEqual(sample.map(isCoreMemory), [false, false, false, true, true, false, false]);
  assert.equal(countCoreMemories(sample), 2);
});

test("memory templates are distinct, editable drafts with valid categories and importance", () => {
  assert.deepEqual(memoryTemplates.map((t) => t.label), ["饮品与口味", "作息习惯", "工作与学习", "互动偏好"]);
  assert.equal(new Set(memoryTemplates.map((t) => t.content)).size, 4);
  for (const template of memoryTemplates) {
    assert.ok(Object.hasOwn(CATEGORY_LABELS, template.category));
    assert.ok(Number.isInteger(template.importance) && template.importance >= 1 && template.importance <= 5);
    assert.ok(template.content.trim().length > 0 && template.content.length <= 160);
  }
});

test("undo restores every field, rejects full libraries and conflicts without updating other notes", async (t) => {
  const data = new Map();
  globalThis.window = { localStorage: {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  } };
  t.after(() => { delete globalThis.window; });
  const { useMemoryStore: store } = await import("../../src/stores/useMemoryStore.ts");
  const { restoreMemory, deleteMemory } = store.getState();
  const item = Object.freeze({
    ...note("cat"), id: "original", createdAt: 10, updatedAt: 20,
    lastAccessedAt: 30, accessCount: 4, source: "auto",
  });
  const other = { ...item, id: "other", avatar: "puppy" };
  store.setState({ memories: [item, other] });
  deleteMemory(item.id);
  assert.equal(restoreMemory(item), true);
  assert.deepEqual(store.getState().memories, [item, other]);
  assert.deepEqual(JSON.parse(data.get("aeri_memory_palace")).state.memories, [item, other]);
  for (const memories of [
    [{ ...other, id: item.id, content: "不同内容" }],
    [{ ...item, id: "duplicate", content: "周末 散步！", importance: 1 }],
    Array.from({ length: maxMemories }, (_, i) => ({ ...other, id: String(i), content: "散步 " + i })),
  ]) {
    store.setState({ memories });
    const before = data.get("aeri_memory_palace");
    assert.equal(restoreMemory(item), false);
    assert.equal(store.getState().memories, memories);
    assert.equal(data.get("aeri_memory_palace"), before);
  }
});

test("memory counts separate shared, built-in and custom entries and cap capacity", () => {
  assert.deepEqual(memoryScopeCounts([]), { total: 0, shared: 0, byOwner: {}, percent: 0 });
  const memories = [undefined, "", "puppy", "cat", "puppy", "custom"].map((id) => note(id));
  assert.deepEqual(memoryScopeCounts(memories), {
    total: 6, shared: 2, byOwner: { puppy: 2, cat: 1, custom: 1 }, percent: 600 / maxMemories,
  });
  assert.equal(memoryScopeCounts(Array(425).fill(note())).percent, 85);
  assert.equal(memoryScopeCounts(Array(maxMemories + 2).fill(note())).percent, 100);
});

test("memory Markdown orders owners, preserves each group's order and omits empty sections", () => {
  const memories = [
    note("custom"), note("chick"), note("panda"), note("cat", "先睡午觉"), note("bunny"),
    { ...note("puppy", "爱玩飞盘"), source: "auto", category: "preference", importance: 5 },
    note(), note("cat", "再晒太阳"),
  ];
  const { content, filename } = formatMemoriesMarkdown({ now, memories });
  assert.equal(filename, "aeri-memories-all-20260102.md");
  assert.match(content, /导出日期：2026-01-02/);
  assert.deepEqual(content.match(/^## .+$/gm), [
    "## 全员共享", "## 小边牧", "## 橘子猫", "## 雪团兔", "## 小熊猫", "## 小黄鸡", "## 自定义",
  ]);
  assert.match(content, /生活作息 · 重要度 4 · 手动添加.*周末散步/s);
  assert.match(content, /偏好喜好 · 重要度 5 · 自动归纳.*爱玩飞盘.*先睡午觉.*再晒太阳/s);
  assert.equal(memories[0].avatar, "custom");
  const subset = formatMemoriesMarkdown({ now, memories: [note("cat"), note()] });
  assert.deepEqual(subset.content.match(/^## .+$/gm), ["## 全员共享", "## 橘子猫"]);
  assert.doesNotMatch(formatMemoriesMarkdown({ now, memories: [] }).content, /^## /m);
});

test("memory export allows only fixed filenames and restricts the selected owner", () => {
  const memories = [note(), note("puppy", "捡球"), note("cat", "午睡")];
  for (const scope of ["all", "shared", "puppy", "cat", "bunny", "panda", "chick", "custom"]) {
    const result = formatMemoriesMarkdown({ now, memories, scope });
    assert.equal(result.filename, `aeri-memories-${scope}-20260102.md`);
    assert.equal(result.content.includes("捡球"), scope === "all" || scope === "puppy");
  }
  for (const scope of ["", "../cat", "constructor", "__proto__", "cat\n# 标题"]) {
    const result = formatMemoriesMarkdown({ now, memories, scope });
    assert.equal(result.filename, "aeri-memories-all-20260102.md");
  }
});

test("memory export hides runtime keys, pasted credentials, URLs, controls and private metadata", () => {
  const content = [
    "散步 opaqueSecret opaque\u200bSecret sk-proj-password AIzaPassword ghp_password",
    "Bearer\tpassword", ' {"apiKey":"password"}', "密钥：password", "access_token=password",
    "Authorization: Basic password", "base_url=internal", "https://internal.invalid/v1",
    "http://127.0.0.1:11434/v1 localhost:8080 www.internal.invalid //internal.invalid",
    "file:///Users/private/settings.json\u0000\u202e",
  ].join("\n");
  const memory = { ...note("__proto__", content), id: "private-id", config: { model: "internal" } };
  const result = formatMemoriesMarkdown({ now, memories: [memory] }, " opaqueSecret ");
  assert.match(result.content, /散步 【已隐藏】/);
  assert.doesNotMatch(result.content, /secret|password|sk-|AIza|ghp_|bearer|apiKey|token|密钥|authorization|base_url/i);
  assert.doesNotMatch(result.content, /internal|https?|127\.0|localhost|private|__proto__|[\0\t\p{Cf}]/iu);
  assert.equal(memory.content, content);
});

test("memory bodies stay literal across blank lines, Markdown fences and HTML", () => {
  const raw = "第一行\r\n\r## 假标题\n```\n<script>bad()</script>\u2028![图](x)\u2029---";
  const memory = { ...note("cat", raw), importance: "4\n# 注入", category: "<html>", source: "unsafe" };
  const { content } = formatMemoriesMarkdown({ now, memories: [memory] });
  assert.match(content, /    第一行\n    \n    ## 假标题\n    ```\n    <script>bad\(\)<\/script>\n    !\[图\]\(x\)\n    ---/);
  assert.doesNotMatch(content, /注入|<html>|unsafe|[\r\p{Zl}\p{Zp}]/u);
});

test("memory summary formats empty, filtered, truncated and redacted entries cleanly", () => {
  const empty = formatMemoriesSummaryText({ memories: [], scope: "puppy", coreOnly: true });
  assert.equal(empty, "Aeri 记忆摘要（小边牧 · 核心记忆 · 0 条）\n当前筛选下还没有记忆。");

  const many = Array.from({ length: 10 }, (_, i) => ({
    ...note("puppy", `第 ${i + 1} 条记录`),
    category: i % 2 === 0 ? "habit" : "preference",
    importance: i < 2 ? 5 : 4,
  }));
  const truncated = formatMemoriesSummaryText({
    memories: many,
    scope: "puppy",
    coreOnly: true,
    category: "habit",
    query: "记录",
  });
  assert.match(truncated, /^Aeri 记忆摘要（小边牧 · 核心记忆 · 生活作息 · 关键词「记录」 · 10 条）\n/);
  assert.match(truncated, /- \[生活作息 · 重要度 5\] 第 1 条记录/);
  assert.match(truncated, /- \[偏好喜好 · 重要度 4\] 第 8 条记录/);
  assert.match(truncated, /……其余 2 条请点「导出」查看完整清单$/);
  assert.doesNotMatch(truncated, /第 9 条记录/);

  const sensitive = {
    ...note("cat", "喜欢喝热茶 secretKey123 sk-live-secret https://internal.invalid/a /Users/alice/secret.txt\u0000"),
    category: "preference",
    importance: 5,
  };
  const clean = formatMemoriesSummaryText(
    { memories: [sensitive], scope: "../bad", category: "__proto__", query: "secretKey123 /Users/alice/doc" },
    " secretKey123 ",
  );
  assert.match(clean, /^Aeri 记忆摘要（全部伙伴 · 关键词「【已隐藏】 【已隐藏】」 · 1 条）\n- \[偏好喜好 · 重要度 5\] 喜欢喝热茶 【已隐藏】/);
  assert.doesNotMatch(clean, /secretKey123|sk-live|internal\.invalid|alice|__proto__|[\0\r]/i);
});
