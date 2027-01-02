import assert from "node:assert/strict";
import { test } from "node:test";
import { actions, pets } from "../../src/systems/animation/animations.ts";
import {
  chatStarters, formatChatMarkdown, generateOfflineReply, isOfflineChatMode,
} from "../../src/systems/ai/offlineChat.ts";
import {
  filterChatMessages, formatFilteredChatText, isChatSearchShortcut, lastUserMessage, normalizeQuery, splitHighlight,
} from "../../src/systems/ai/chatSearch.ts";

test("only cloud without a nonblank key uses offline chat", () => {
  for (const apiKey of [undefined, "", " \t\n ", "  configured  "]) {
    assert.equal(isOfflineChatMode({ provider: "cloud", apiKey }), !apiKey?.trim());
    assert.equal(isOfflineChatMode({ provider: "local", apiKey }), false);
  }
  assert.equal(isOfflineChatMode({ provider: "other" }), false);
});

const voices = [...pets, "custom"];
const names = { petName: "栗子", userName: "小雨" };
test("each companion has three compact starters with different responses", () => {
  const all = new Set();
  for (const pet of voices) {
    const starters = chatStarters(pet);
    assert.equal(starters.length, 3);
    const replies = new Set();
    for (const text of starters) {
      assert.ok(text.trim() && text.length <= 10);
      all.add(text);
      replies.add(generateOfflineReply({ pet, text, ...names }).reply);
    }
    assert.equal(replies.size, 3);
  }
  assert.equal(all.size, 18);
  assert.deepEqual(chatStarters(), chatStarters("custom"));
});

for (const [intent, text, expected] of [
  ["greeting", "你好呀", "happy"],
  ["tired", "今天好累", "stretch"],
  ["focus", "专注学习", "excited"],
  ["water", "喝水吧", "happy"],
  ["sleep", "晚安，去睡觉啦", "sleep"],
  ["praise", "夸夸我吧", "bounce"],
  ["general", "今天窗外有朵云", "curious_look"],
]) {
  test(intent + " gives six distinct, short, actionable responses", () => {
    const lines = new Set();
    for (const pet of voices) {
      const input = { pet, text, ...names, focusMinutes: 35, todayCups: 3 };
      const { reply, action } = generateOfflineReply(input);
      assert.ok(actions.includes(action));
      assert.equal(action, pet === "puppy" && intent === "greeting" ? "wag_tail" : expected);
      assert.match(reply, /[\u4e00-\u9fff]/);
      assert.doesNotMatch(reply, /undefined|[{}]|ACTION/);
      assert.ok(reply.length <= 55 && reply.split(/[。！？]/).filter(Boolean).length <= 2);
      if (intent === "focus") assert.match(reply, /35 分钟/);
      if (intent === "water") assert.match(reply, /3 杯/);
      if (intent === "greeting") assert.ok(reply.includes("栗子") && reply.includes("小雨"));
      if (pet === "custom") assert.deepEqual(generateOfflineReply({ ...input, pet: undefined }), { reply, action });
      lines.add(reply);
    }
    assert.equal(lines.size, voices.length);
  });
}

test("names cannot insert controls, action tags or markup into replies", () => {
  const { reply } = generateOfflineReply({
    text: "早安", petName: "栗\u0000子\r\n[ACTION:SLEEP]", userName: "<小\u202e雨>\t\u2028",
  });
  assert.doesNotMatch(reply, /ACTION|[\p{Cc}\p{Cf}\p{Zl}<>[\]]/u);
  assert.ok(reply.includes("栗子") && reply.includes("小雨"));
});

test("Markdown uses local dates, stable ordering, literal lines and only attributed dialogue", () => {
  const now = new Date(2026, 0, 2, 0, 3);
  const avatar = "cat";
  const messages = [
    { avatar, role: "assistant", content: "第二句", timestamp: now.getTime() },
    { avatar, role: "user", content: "第一句\n# 保留原文", timestamp: now.getTime() - 60000 },
    { avatar, role: "assistant", content: "第三句", timestamp: now.getTime() },
    { avatar, role: "assistant", id: "msg_1_err", content: "连接错误" },
    { avatar, role: "system", content: "系统提示" },
    { role: "user", content: "旧共享记录" },
    { avatar: "puppy", role: "user", content: "其他伙伴" },
  ];
  const { filename, content } = formatChatMarkdown({ ...names, now, petAvatar: avatar, messages });
  assert.equal(filename, "aeri-chat-cat-20260102.md");
  assert.match(content, /^# 栗子 聊天记录\n\n导出日期：2026-01-02/);
  assert.match(content, /小雨.*00:02.*第一句\n    # 保留原文.*栗子.*00:03.*第二句.*第三句/s);
  assert.doesNotMatch(content, /连接错误|系统提示|旧共享记录|其他伙伴/);
  assert.equal(messages[0].content, "第二句");
});

test("Markdown excludes metadata, endpoints, pasted credentials and unsafe filename characters", () => {
  const avatar = "../../outside";
  const result = formatChatMarkdown({
    petAvatar: avatar, petName: "栗子\nopaqueSecret", userName: "小雨 https://example.invalid",
    now: new Date(2026, 11, 31, 23, 59),
    messages: [{
      avatar, role: "user", apiKey: "metadata", config: { model: "internal" },
      content: '你好 opaqueSecret sk-test-key\n{"apiKey":"unmarkedSecret"}\nBearer abc123\nhttp://127.0.0.1:11434/v1',
    }],
  }, "opaqueSecret");
  assert.equal(result.filename, "aeri-chat-custom-20261231.md");
  assert.match(result.content, /你好/);
  assert.doesNotMatch(result.content, /outside|metadata|internal|apiKey|secret|sk-|abc123|https?|example|127\.0/i);
});

test("chat search normalizes whitespace and filters case-insensitively without mutating order", () => {
  const msgs = [
    { content: "早上好呀，Aeri！" },
    { content: "陪我专注 25 分钟吧" },
    { content: "今天喝满 8 杯水，AERI 太棒了" },
  ];
  assert.equal(normalizeQuery("  Hello   World \t "), "hello world");
  assert.deepEqual(filterChatMessages(msgs, "   "), msgs);
  assert.deepEqual(
    filterChatMessages(msgs, "  aeri ").map((m) => m.content),
    ["早上好呀，Aeri！", "今天喝满 8 杯水，AERI 太棒了"],
  );
  assert.deepEqual(filterChatMessages(msgs, "不存在"), []);
});

test("chat search accepts Meta/Ctrl+F and ignores modified shortcuts and IME composition", () => {
  const key = { key: "f", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };
  assert.equal(isChatSearchShortcut(key), false);
  for (const shortcut of [{ ...key, metaKey: true }, { ...key, ctrlKey: true, key: "F" }]) {
    assert.equal(isChatSearchShortcut(shortcut), true);
    for (const extra of [{ shiftKey: true }, { altKey: true }, { isComposing: true }, { key: "g" }]) {
      assert.equal(isChatSearchShortcut({ ...shortcut, ...extra }), false);
    }
  }
});

test("chat search intersects speaker and keyword while defaulting to all roles", () => {
  const user = { role: "user", content: "Aeri Focus 一起专注" };
  const assistant = { role: "assistant", content: "AERI FOCUS 已开启" };
  const other = { role: "user", content: "晚安" };
  const legacy = { content: "aeri focus" };
  const messages = [user, assistant, other, legacy];
  assert.deepEqual(filterChatMessages(messages, "", "all"), messages);
  assert.deepEqual(filterChatMessages(messages, "   ", "user"), [user, other]);
  assert.deepEqual(filterChatMessages(messages, "", "assistant"), [assistant]);
  const query = "  aeri   Focus ";
  assert.deepEqual(filterChatMessages(messages, query), [user, assistant, legacy]);
  assert.deepEqual(filterChatMessages(messages, query, "all"), [user, assistant, legacy]);
  assert.deepEqual(filterChatMessages(messages, query, "user"), [user]);
  assert.deepEqual(filterChatMessages(messages, query, "assistant"), [assistant]);
  assert.deepEqual(filterChatMessages(messages, "晚安", "assistant"), []);
});

test("splitHighlight segments multiple case-insensitive hits safely without raw HTML", () => {
  assert.deepEqual(splitHighlight("Aeri 和 aeri 一起玩", "AERI"), [
    { text: "Aeri", hit: true },
    { text: " 和 ", hit: false },
    { text: "aeri", hit: true },
    { text: " 一起玩", hit: false },
  ]);
  assert.deepEqual(splitHighlight("<script>aeri</script>", "aeri"), [
    { text: "<script>", hit: false },
    { text: "aeri", hit: true },
    { text: "</script>", hit: false },
  ]);
  assert.deepEqual(splitHighlight("纯文本", "   "), [{ text: "纯文本", hit: false }]);
  assert.deepEqual(splitHighlight("", "aeri"), []);
});

test("lastUserMessage returns the latest non-empty user prompt and ignores assistant replies", () => {
  assert.equal(lastUserMessage([]), undefined);
  assert.equal(lastUserMessage([{ role: "assistant", content: "早安" }]), undefined);
  assert.equal(
    lastUserMessage([
      { role: "user", content: "第一条问题" },
      { role: "assistant", content: "收到啦" },
      { role: "user", content: "第二条问题" },
      { role: "assistant", content: "好的" },
      { role: "user", content: "   " },
    ]),
    "第二条问题",
  );
});

test("formatFilteredChatText summarizes empty, speaker-filtered and redacted chat slices cleanly", () => {
  const empty = formatFilteredChatText({
    petName: "小边牧",
    userName: "主人",
    messages: [],
    query: "飞盘",
    role: "assistant",
  });
  assert.equal(empty, "小边牧 聊天筛选结果（仅看伙伴 · 关键词「飞盘」 · 0 条）\n当前筛选下没有匹配的聊天记录。");

  const t1 = new Date(2026, 0, 2, 9, 5).getTime();
  const t2 = new Date(2026, 0, 2, 21, 30).getTime();
  const output = formatFilteredChatText(
    {
      petName: "栗子 chatSecret",
      userName: "小雨 /Users/alice/me",
      query: "专注 chatSecret",
      role: "all",
      messages: [
        { role: "user", content: "陪我专注 25 分钟 chatSecret sk-live-999 https://local.invalid/v1", timestamp: t1 },
        { role: "assistant", content: "收到啦，先专注 25 分钟！\n一起加油\u0000", timestamp: t2 },
      ],
    },
    " chatSecret ",
  );
  assert.match(output, /^栗子 【已隐藏】 聊天筛选结果（全部发言 · 关键词「专注 【已隐藏】」 · 2 条）\n/);
  assert.match(output, /\[09:05\] 小雨 【已隐藏】：陪我专注 25 分钟 【已隐藏】/);
  assert.match(output, /\[21:30\] 栗子 【已隐藏】：收到啦，先专注 25 分钟！ 一起加油/);
  assert.doesNotMatch(output, /chatSecret|sk-live|local\.invalid|alice|\0/i);
});
