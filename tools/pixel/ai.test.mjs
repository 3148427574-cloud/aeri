import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { pets } from "../../src/systems/animation/animations.ts";
import { newGrowth, species } from "../../src/systems/companion/growth.ts";
import { emptyDiary, minute } from "../../src/systems/companion/presence.ts";
import { freshDecor } from "../../src/systems/companion/decor.ts";
import { personaPrompt, personas, replyStyleSample } from "../../src/systems/ai/personas.ts";
import { relationshipPrompt } from "../../src/systems/ai/relationship.ts";
import {
  activeTarget,
  checkCloud,
  isLoopbackUrl,
  parseModels,
  presets,
  restoreConnection,
} from "../../src/systems/ai/connection.ts";
import {
  connectionSummary,
  endpointHost,
  formatChatPreferencesSummary,
  formatChatPreferencesText,
  formatDiagnostics,
  sanitizeDiagnosticText,
} from "../../src/systems/ai/diagnostics.ts";
import { complete, probeLocalModels, stream } from "../../src/systems/ai/transport.ts";
import {
  formatMemoriesForPrompt,
  parseMemories,
  retrieveRelevantMemories,
  similarMemory,
  maxMemories,
} from "../../src/systems/memory/engine.ts";

before(() => {
  const data = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (k, v) => data.set(k, v),
      removeItem: (key) => data.delete(key),
    },
  };
});
after(() => {
  delete globalThis.window;
});

test("five voices and greetings retain their preferred actions under every reply style", () => {
  const actions = [
    ["wag_tail", "bounce"],
    ["stretch", "sleep"],
    ["curious_look", "happy"],
    ["stretch", "sleep"],
    ["bounce", "excited"],
  ];
  const voices = new Set(),
    greetings = new Set();
  for (const [i, pet] of pets.entries()) {
    const voice = personas[pet];
    assert.deepEqual(voice.actions, actions[i]);
    voices.add(voice.voice);
    greetings.add(voice.greet("栗子"));
    for (const [style, rule] of [
      ["friendly", "亲切"],
      ["brief", "一两句"],
      ["calm", "不用夸张拟声词或颜文字"],
    ]) {
      const prompt = personaPrompt(pet, "栗子", style);
      for (const part of [species[pet], voice.voice, rule, "栗子", ...actions[i].map((a) => a.toUpperCase())])
        assert.ok(prompt.includes(part));
    }
  }
  assert.equal(voices.size, 5);
  assert.equal(greetings.size, 5);
  assert.doesNotMatch(personaPrompt(undefined, "栗子", "calm"), /小狗|小边牧/);
  const samples = new Set();
  for (const pet of [...pets, undefined]) {
    for (const style of ["friendly", "brief", "calm"]) {
      const text = replyStyleSample(pet, style);
      assert.ok(text.startsWith("示例：“") && text.endsWith("”"));
      samples.add(text);
    }
  }
  assert.equal(samples.size, 18);
});

const now = new Date(2026, 6, 23, 14).getTime();
test("the three relationship boundaries use the journal thresholds and never award unearned memories", () => {
  const growth = newGrowth("cat");
  for (const [points, stage, guidance] of [
    [0, "初识", "不要自来熟"],
    [6, "熟稔", "放松亲切"],
    [24, "默契", "少些客套"],
  ]) {
    growth.points = points;
    const text = relationshipPrompt("cat", growth, emptyDiary(), freshDecor(), now);
    assert.ok(text.includes(stage) && text.includes(guidance));
    assert.match(text, /以下为真实记录，只允许提及列表中已存在的内容，未列出的事件与物品不要虚构/);
    assert.match(text, /夏季，现在是白天/);
    assert.doesNotMatch(text, /已收藏|毛线球|完成过|共0天|最常互动/);
    assert.ok(text.length >= 120 && text.length <= 220);
  }
});

test("only awarded keepsakes and recent, completed focus events appear in context", () => {
  const growth = newGrowth("cat");
  growth.days = 4;
  growth.points = 24;
  growth.counts.pat = 10;
  growth.wish = { counts: [0, 1, 0] };
  const diary = emptyDiary();
  diary.entries = [
    { kind: "focus", at: now, complete: false, minutes: 12 },
    { kind: "focus", at: now + minute, complete: true, minutes: 45 },
    { kind: "focus", at: now - 10 * minute, complete: true, minutes: 25 },
  ];
  const text = relationshipPrompt("cat", growth, diary, { ...freshDecor(), season: "winter" }, now);
  assert.match(text, /冬季.*共4天.*摸摸.*小鱼干.*刚刚完成过25分钟/);
  assert.match(text, /轻声陪伴/);
  assert.doesNotMatch(text, /12分钟|45分钟|毛线球|暖垫|飞盘/);
  assert.ok(text.length <= 220);
  assert.doesNotMatch(relationshipPrompt("cat", growth, diary, undefined, now + 9 * 86400000), /完成过/);
  assert.match(
    relationshipPrompt("cat", growth, undefined, undefined, now + 9 * 60 * minute),
    /轻声陪伴.*\n.*\n.*深夜/,
  );
});

test("legacy shared profile and current memories are recalled, foreign ones never reach the prompt", () => {
  const item = { category: "interaction", importance: 4, lastAccessedAt: now };
  const list = [
    { ...item, category: "profile", content: "我叫霜" },
    { ...item, avatar: "cat", content: "夜里修过代码" },
    { ...item, avatar: "cat", content: "写代码" },
    { ...item, avatar: "puppy", content: "边牧的代码秘密" },
  ];
  for (const query of ["", "代码"]) {
    const result = retrieveRelevantMemories(query, list, "cat", 2);
    assert.equal(result.length, 2);
    assert.ok(result.some((m) => !m.avatar) && result.some((m) => m.avatar === "cat"));
    assert.ok(!result.some((m) => m.avatar === "puppy"));
  }
  const text = formatMemoriesForPrompt(list, "栗子", "cat");
  assert.match(text, /栗子/);
  assert.match(text, /\[共享档案\]/);
  assert.match(text, /\[专属回忆\]/);
  assert.doesNotMatch(text, /边牧|Aeri/);
});

test("extraction scopes fall back by category, never upgrade interactions to shared and require source text", () => {
  const raw = JSON.stringify([
    { category: "profile", content: "我叫霜", importance: 12 },
    { category: "interaction", content: "我们一起看过海", scope: "shared" },
    { category: "interaction", content: "不存在的纪念品" },
    { category: "preference", scope: "pet", content: "只跟你喝茶" },
    { category: "profile", content: "我叫霜" },
  ]);
  const result = parseMemories(raw, "cat", "我叫霜，我们一起看过海，只跟你喝茶");
  assert.deepEqual(
    result.map((m) => m.avatar),
    [undefined, "cat", "cat"],
  );
  assert.equal(result[0].importance, 5);
  assert.deepEqual(
    parseMemories('[{"category":"interaction","content":"陪我看海"}]', "bunny", "陪我看海").map(
      (m) => m.avatar,
    ),
    ["bunny"],
  );
});

test("normalization merges punctuation, width, case and filler words without erasing negation", () => {
  assert.ok(similarMemory("喜欢 ＩＣＥ 拿铁！", "喜欢ice拿铁"));
  assert.ok(similarMemory("主人很喜欢无糖拿铁", "主人喜欢无糖拿铁"));
  assert.ok(!similarMemory("主人喜欢无糖拿铁", "主人不喜欢无糖拿铁"));
  assert.ok(!similarMemory("每天喝2杯咖啡", "每天喝3杯咖啡"));
});

test("memory store deduplicates per owner, allows reassignment and preserves old saves at capacity", async () => {
  const { useMemoryStore: store } = await import("../../src/stores/useMemoryStore.ts");
  const { addMemory, updateMemory } = store.getState();
  const item = { category: "habit", content: "喜欢拿铁" };
  addMemory(item);
  addMemory({ ...item, content: "喜欢 拿铁！", importance: 5 });
  addMemory({ ...item, avatar: "cat" });
  assert.equal(store.getState().memories.length, 2);
  const [cat, shared] = store.getState().memories;
  assert.equal(shared.importance, 5);
  updateMemory(cat.id, { avatar: "bunny" });
  assert.deepEqual(store.getState().getRelevantMemories("拿铁", "cat"), [shared]);
  store.setState({ memories: Array(maxMemories).fill(shared) });
  assert.equal(addMemory({ ...item, content: "新内容" }), false);
  assert.equal(store.getState().memories.length, maxMemories);
});

const cloud = { baseUrl: "https://api.example.com/v1", model: "cloud-model", apiKey: "private" };
test("legacy cloud and loopback saves migrate independently, provider changes preserve both configs", async () => {
  const state = restoreConnection({ config: cloud, city: "上海" });
  assert.equal(state.provider, "cloud");
  assert.equal(state.local.baseUrl, presets.ollama);
  const legacy = { config: cloud, city: "上海", messages: [{ id: "kept" }] };
  window.localStorage.setItem("aeri_chat_store", JSON.stringify({ state: legacy, version: 0 }));
  const { useConnectionStore: store } = await import("../../src/stores/useSettingsStore.ts");
  assert.deepEqual(store.getState().config, cloud);
  assert.deepEqual(JSON.parse(window.localStorage.getItem("aeri_chat_store")).state, {
    messages: legacy.messages,
  });
  store.getState().save(state);
  const local = { preset: "lmstudio", baseUrl: presets.lmstudio, model: "local-model" };
  store.getState().save({ provider: "local", local });
  await store.persist.rehydrate();
  assert.deepEqual(activeTarget(store.getState()), {
    provider: "local",
    baseUrl: local.baseUrl,
    model: local.model,
  });
  store.getState().save({ provider: "cloud" });
  assert.deepEqual(activeTarget(store.getState()), { provider: "cloud", ...cloud });
  assert.deepEqual(store.getState().local, local);
  assert.equal(store.getState().city, "上海");
  const migrated = restoreConnection({ config: { ...cloud, baseUrl: presets.ollama } });
  assert.equal(migrated.provider, "local");
  assert.ok(!("apiKey" in activeTarget(migrated)));
});

test("cloud rejects changed origins with the same key, insecure endpoints and loopback aliases", () => {
  assert.throws(() => checkCloud({ ...cloud, baseUrl: "https://other.example.com" }, cloud), /域名/);
  for (const baseUrl of [
    "http://example.com",
    "https://localhost.",
    "https://127.1",
    "https://[::1]",
    "https://a:b@example.com",
  ])
    assert.throws(() => checkCloud({ ...cloud, baseUrl }));
  checkCloud({ ...cloud, baseUrl: "https://api.example.com/v2" }, cloud);
});

test("local URL allowlist checks literal host, scheme, port and credentials before normalization", () => {
  for (const url of [presets.ollama, presets.lmstudio, "http://localhost", "http://[::1]:8080/v1"])
    assert.ok(isLoopbackUrl(url));
  for (const url of [
    "http://localhost.evil",
    "http://127.1",
    "http://127.0.0.2",
    "https://localhost",
    "http://127.0.0.1:0",
    "http://user@localhost",
    "http://localhost@evil",
    "http://[::1]?key=x",
    "http://localhost/#",
    "http://%6cocalhost",
    "http://localhost:65536",
    "http://localhost\\evil",
  ])
    assert.ok(!isLoopbackUrl(url), url);
});

test("OpenAI and Ollama model lists normalize to unique non-empty names", () => {
  assert.deepEqual(parseModels({ data: [{ id: "m" }, { id: " m " }, { id: 3 }, null] }), ["m"]);
  assert.deepEqual(parseModels({ models: [{ name: "qwen:8b" }] }), ["qwen:8b"]);
  assert.deepEqual(parseModels(null), []);
});

test("browser fallback uses origin tags, blocks redirects and omits keys for chat and extraction", async (t) => {
  const urls = [];
  const target = { provider: "local", baseUrl: presets.ollama, model: "qwen", apiKey: "private" };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    urls.push(url);
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    assert.ok(!JSON.stringify(options).includes("private"));
    assert.ok(!options.headers?.Authorization);
    if (url.endsWith("/models")) return new Response(null, { status: 404 });
    if (url.endsWith("/tags")) return Response.json({ models: [{ name: "qwen" }] });
    if (JSON.parse(options.body).stream)
      return new Response('data:{"choices":[{"delta":{"content":"你好"}}]}\r\ndata: [DONE]');
    return Response.json({ choices: [{ message: { content: "OK" } }] });
  });
  assert.deepEqual((await probeLocalModels(target.baseUrl)).models, ["qwen"]);
  assert.equal(urls[1], "http://127.0.0.1:11434/api/tags");
  assert.equal(await complete(target, []), "OK");
  const chunks = [];
  for await (const chunk of stream(target, [], new AbortController().signal)) chunks.push(chunk);
  assert.deepEqual(chunks, ["你好"]);
  await assert.rejects(complete({ ...target, baseUrl: "http://example.com" }, []));
  assert.equal(urls.length, 4);
});

test("desktop stream scopes events by request and window, handles errors and releases aborted listeners", async (t) => {
  const { mockIPC, mockWindows, clearMocks } = await import("@tauri-apps/api/mocks");
  globalThis.isTauri = true;
  window.crypto = globalThis.crypto;
  mockWindows("chat");
  t.after(() => {
    delete globalThis.isTauri;
    clearMocks();
  });
  let handler,
    removed = 0,
    mode = "success";
  mockIPC((cmd, args) => {
    if (cmd === "plugin:event|listen") {
      assert.deepEqual(args.target, { kind: "WebviewWindow", label: "chat" });
      assert.equal(args.event, "local-chat-chunk");
      handler = args.handler;
      return handler;
    }
    if (cmd === "plugin:event|unlisten") {
      removed++;
      return;
    }
    assert.ok(!JSON.stringify(args).includes("private"));
    if (cmd === "local_chat_complete") {
      assert.equal(args.timeoutMs, 15000);
      return "ok";
    }
    assert.equal(cmd, "local_chat_stream");
    const emit = (payload) => window.__TAURI_INTERNALS__.runCallback(handler, { payload });
    emit({ requestId: "foreign", text: "ignore" });
    if (mode === "error") return emit({ requestId: args.requestId, error: "failed", done: true });
    emit({ requestId: args.requestId, text: "你好" });
    if (mode === "success") emit({ requestId: args.requestId, done: true });
  });
  const target = { provider: "local", baseUrl: presets.ollama, model: "m", apiKey: "private" };
  assert.equal(await complete(target, [], 0, 15000), "ok");
  const controller = new AbortController();
  const start = () => stream(target, [], controller.signal);
  const ok = start();
  assert.equal((await ok.next()).value, "你好");
  assert.equal((await ok.next()).done, true);
  mode = "error";
  await assert.rejects(start().next(), /failed/);
  mode = "wait";
  const pending = start();
  assert.equal((await pending.next()).value, "你好");
  const end = pending.next();
  controller.abort();
  assert.equal((await end).done, true);
  assert.equal(removed, 3);
});

test("malformed or unsupported extractions are ignored, named pet memories never get shared", () => {
  assert.deepEqual(parseMemories("invalid", "cat", "hi"), []);
  const rows = [
    { category: "fact", scope: "shared", content: "我给橘子猫讲故事" },
    { category: "preference", content: "喜欢咖啡" },
    { category: "invalid", content: "故事" },
  ];
  const extracted = parseMemories(JSON.stringify(rows), "cat", "我给橘子猫讲故事，不喜欢咖啡");
  assert.deepEqual(
    extracted.map((m) => m.avatar),
    ["cat"],
  );
});

test("endpointHost returns only the HTTP(S) authority without credentials", () => {
  assert.equal(endpointHost(" https://user:pass@Host:8443/path?token=123#fragment "), "host:8443");
  assert.equal(endpointHost("http://127.0.0.1:11434/v1"), "127.0.0.1:11434");
  assert.equal(endpointHost("http://[::1]:8080/"), "[::1]:8080");
  assert.equal(endpointHost("https://api.example.com:443"), "api.example.com");
  assert.equal(endpointHost("  "), "未配置");
  for (const value of ["no host", "https://", "https:///path", "http://host:99999", "ftp://host", "file:///Users/me"])
    assert.equal(endpointHost(value), "地址无效");
});

test("saved cloud settings distinguish offline companionship, keychain and window-only keys", () => {
  const saved = { ...restoreConnection({ config: cloud }), security: "secure" };
  assert.deepEqual(connectionSummary({ ...saved, config: { ...cloud, apiKey: "   " } }), {
    mode: "offline", badge: "离线陪伴", title: "离线陪伴模式 · 无需密钥即可对话",
    detail: "未填写云端密钥时自动使用五宠离线陪伴语；随时可填密钥或切到本地模型。",
  });
  assert.deepEqual(connectionSummary(saved), {
    mode: "cloud", badge: "云端就绪", title: "云端模型已就绪 · cloud-model",
    detail: "接口主机 api.example.com · 密钥已由系统钥匙串加密",
  });
  for (const security of ["preview", "session"]) {
    const summary = connectionSummary({ ...saved, security, config: { ...cloud, model: " " } });
    assert.equal(summary.title, "云端模型已就绪 · 未填模型");
    assert.match(summary.detail, /密钥仅在当前窗口有效/);
  }
});

test("local summaries and reports reflect the selected model without cloud credentials", () => {
  const saved = { ...restoreConnection({ provider: "local", config: cloud }), security: "secure" };
  assert.deepEqual(connectionSummary(saved), {
    mode: "local", badge: "待选模型", title: "本地模式 · 尚未选择模型",
    detail: "请先扫描本机模型（Ollama / LM Studio）或手动填写模型名。",
  });
  saved.local.model = " qwen:7b ";
  assert.deepEqual(connectionSummary(saved), {
    mode: "local", badge: "本地离线", title: "本地模型已就绪 · qwen:7b",
    detail: "本机地址 127.0.0.1:11434 · 对话与记忆均在本地完成",
  });
  const report = formatDiagnostics({ ...saved, version: "2.4.0", desktop: true, lastCheck: { ok: true, latencyMs: 42 } });
  assert.match(report, /本地模型\n接口主机：127\.0\.0\.1:11434\n模型名称：qwen:7b\n密钥与存储：本地模式无需密钥\n最近连接测试：已通过 · 42ms/);
  assert.doesNotMatch(report, /private|example|cloud-model/);
});

test("offline diagnostics use local time, a preview label and an untested state", () => {
  const report = formatDiagnostics({
    ...restoreConnection(), security: "preview", desktop: false, version: "2.4.0",
    checkedAt: new Date(2026, 0, 3, 9, 5),
  });
  assert.deepEqual(report.split("\n"), [
    "Aeri 连接诊断 (v2.4.0)", "本地时间：2026-01-03 09:05", "运行环境：浏览器预览", "生效模式：离线陪伴",
    "接口主机：api.deepseek.com", "模型名称：deepseek-chat", "密钥与存储：未配置（离线陪伴）", "最近连接测试：未测试",
  ]);
});

test("cloud reports and summaries never echo credentials, URL secrets or user directories", () => {
  const baseUrl = "https://user:pass@host:8080/path?token=123#fragment";
  for (const apiKey of ["sk-proj-LiteralCredential987654321", "customCredential"]) {
    const unsafe = [
      apiKey, "Bearer abc.def+xyz", "sk-unrelatedLongSecret", baseUrl,
      "/Users/alice/secret", "/home/bob/private", "C:\\Users\\Jane Doe\\confidential", "?debug=leaked",
    ];
    for (const value of unsafe) {
      const config = { apiKey: " " + apiKey + " ", baseUrl, model: "model " + value };
      const input = { ...restoreConnection({ config }), security: "secure", version: "2.4.0", desktop: true, checkedAt: new Date(2026, 0, 3, 9, 5) };
      const report = formatDiagnostics({ ...input, lastCheck: { ok: false, error: "HTTP 401\r\n" + value } });
      assert.equal(report.split("\n").length, 8);
      assert.match(report, /生效模式：云端 API\n接口主机：host:8080\n/);
      assert.match(report, /密钥与存储：已配置（系统钥匙串加密）\n最近连接测试：失败（HTTP 401 .*【已隐藏】/);
      assert.doesNotMatch(report + JSON.stringify(connectionSummary(input)),
        /sk-|LiteralCredential|customCredential|Bearer|abc\.def|unrelated|https:|user:pass|\/path|token|123|fragment|alice|bob|Jane|confidential|leaked/i);
    }
    const hostKey = formatDiagnostics({
      ...restoreConnection({ config: { ...cloud, apiKey, baseUrl: "https://" + apiKey + ".example.org" } }),
      security: "session", desktop: true, version: "2.4.0",
    });
    assert.match(hostKey, /接口主机：【已隐藏】/);
    assert.doesNotMatch(hostKey, /credential/i);
  }
});

test("diagnostic sanitizing removes control characters, paths with spaces and standalone URL parameters before truncation", () => {
  for (const path of ["/home/a b/.key", "/Users/a b/file", "C:\\Users\\a b\\settings", "file:///Users/alice/file", "file:///Users/Jane Doe/file"]) {
    assert.equal(sanitizeDiagnosticText(path), "【已隐藏】");
  }
  assert.equal(sanitizeDiagnosticText("a\tb\nc\u0000\u202Ed\u2028e"), "a b cd e");
  assert.equal(sanitizeDiagnosticText("custom\u200bKey", "customKey"), "【已隐藏】");
  assert.doesNotMatch(sanitizeDiagnosticText("failed ?trace=secret&code=hidden"), /secret|hidden/);
  assert.equal(sanitizeDiagnosticText("Bearer abc~tail"), "【已隐藏】");
  assert.equal(sanitizeDiagnosticText("task-model"), "task-model");
  const clipped = sanitizeDiagnosticText("a".repeat(153) + "customCredential" + "b".repeat(100), "customCredential");
  assert.ok(clipped.length <= 160);
  assert.doesNotMatch(clipped, /custom/);
});

test("complete uses a bounded custom timeout and preserves the default for omitted or invalid values", async (t) => {
  const signals = [];
  const timeouts = t.mock.method(AbortSignal, "timeout", () => new AbortController().signal);
  t.mock.method(globalThis, "fetch", async (_, options) => {
    signals.push(options.signal);
    return Response.json({ choices: [{ message: { content: "OK" } }] });
  });
  const target = { provider: "cloud", ...cloud };
  await complete(target, []);
  await complete(target, [], 0, 15000);
  await complete({ provider: "local", baseUrl: presets.ollama, model: "m" }, [], 0, 15000);
  for (const bad of [0, -10, NaN, Infinity, 2 ** 32]) await complete(target, [], 0, bad);
  assert.deepEqual(timeouts.mock.calls.map(call => call.arguments[0]),
    [180000, 15000, 15000, 180000, 180000, 180000, 180000, 180000]);
  assert.ok(signals.every((signal, i) => signal === timeouts.mock.calls[i].result));
});

test("chat preference summary formatters cover reply styles, history, memory and clamping cleanly", () => {
  assert.equal(
    formatChatPreferencesSummary({
      style: "friendly",
      history: true,
      memoryEnabled: true,
      maxInjectCount: 5,
      growthInChat: true,
    }),
    "活泼可爱 · 关联最近 10 条对话 · 长期记忆开（最多 5 条 · 含性格摘要）",
  );
  assert.equal(
    formatChatPreferencesSummary({
      style: "brief",
      history: false,
      memoryEnabled: false,
      maxInjectCount: 99,
      growthInChat: true,
    }),
    "简明直接 · 不关联历史对话 · 长期记忆关",
  );
  assert.equal(
    formatChatPreferencesText({
      style: "calm",
      history: true,
      memoryEnabled: true,
      maxInjectCount: 99,
      growthInChat: false,
    }),
    "Aeri 聊天偏好（温柔平和）\n关联最近对话：开启（最近 10 条） · 长期记忆：开启（最多引用 10 条 · 性格融入关）",
  );
  assert.equal(
    formatChatPreferencesText({
      style: "friendly",
      history: false,
      memoryEnabled: true,
      maxInjectCount: Number.NaN,
      growthInChat: true,
    }),
    "Aeri 聊天偏好（活泼可爱）\n关联最近对话：关闭 · 长期记忆：开启（最多引用 1 条 · 性格融入开）",
  );
});
