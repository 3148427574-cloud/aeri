import { pets, type Action, type Pet } from "../animation/animations.ts";
import type { ChatMessage } from "./chat";

export function isOfflineChatMode(target: { provider: string; apiKey?: string }): boolean {
  return target.provider === "cloud" && !(target.apiKey ?? "").trim();
}

type Voice = Pet | "custom";
type Starters = readonly [string, string, string];
const starters: Record<Voice, Starters> = {
  puppy: ["陪我冲刺一会儿", "今天求夸夸", "碰杯喝水吧"],
  cat: ["借我靠一会儿", "偷偷夸夸我", "陪我看会儿书"],
  bunny: ["听我说个秘密", "有点累了", "轻声说晚安"],
  panda: ["一起伸个懒腰", "慢慢喝杯水", "陪我发会儿呆"],
  chick: ["猜猜新鲜事", "喝水比赛吗", "给我加个油"],
  custom: ["你好呀", "陪我专注", "想歇一会儿"],
};

export function chatStarters(pet?: Voice): Starters {
  return starters[pet ?? "custom"];
}

function intentOf(text: string) {
  if (/晚安|睡觉|睡啦|睡了|去睡|好梦|困了|睡前/.test(text)) return "sleep";
  if (/喝.{0,4}水|补水|水杯|口渴|渴了/.test(text)) return "water";
  if (/夸|表扬|加个?油|鼓励|真棒|好棒|厉害|可爱/.test(text)) return "praise";
  if (/累|疲惫|辛苦|没劲|休息|歇|靠一会|懒腰|压力|难过/.test(text)) return "tired";
  if (/专注|学习|看.{0,3}书|读书|作业|复习|工作|番茄|冲刺|写代码/.test(text)) return "focus";
  if (/你好|早安|早上好|晚上好|哈[喽啰]|嗨|在吗|我回来了|^早$|\b(hi|hello)\b/i.test(text.trim())) return "greeting";
  return "general";
}

type Intent = ReturnType<typeof intentOf>;
const actions: Record<Intent, Action> = {
  greeting: "happy", tired: "stretch", focus: "excited", water: "happy",
  sleep: "sleep", praise: "bounce", general: "curious_look",
};

const lines: Record<Voice, Record<Intent, string>> = {
  puppy: {
    greeting: "{user}，{pet}报到！尾巴已经摇起来啦。",
    tired: "先放下手里的活儿吧，我陪你去窗边透口气！",
    focus: "冲呀！先专注{time}，我来站岗。",
    water: "水杯拿稳，碰个杯！咕嘟一口再出发。",
    sleep: "晚安，今晚换我守着书桌。明早见！",
    praise: "这就给你击掌！肯一步步往前走的你，超棒！",
    general: "我趴在你脚边呢，想从哪儿说起？",
  },
  cat: {
    greeting: "嗯，{user}回来了。{pet}才没一直盯着门呢。",
    tired: "肩膀放松点，准你靠着我歇会儿。别压到尾巴呀。",
    focus: "键盘让给你{time}，我去书角趴着。翻页轻点哦。",
    water: "我把爪子从杯垫上挪开了，趁现在喝两口吧。",
    sleep: "灯关了吧，枕头给你留了一半。晚安，喵。",
    praise: "凑近点，只说一次哦。你认真起来的样子，我很喜欢。",
    general: "我没睡，耳朵还朝着你呢。接着说吧。",
  },
  bunny: {
    greeting: "{user}，你好呀。{pet}从书后面探出头来啦。",
    tired: "累了呀……要不要把手放下来，和我一起慢慢呼气？",
    focus: "我们轻轻翻开这一页，先读{time}好吗？",
    water: "捧好杯子，小口小口地喝吧。我也抿一口。",
    sleep: "耳朵轻轻垂下来啦。晚安，愿你做个软软的梦。",
    praise: "想悄悄告诉你，你愿意试一试就已经很勇敢啦。",
    general: "耳朵竖好啦，你可以慢慢说给我听。",
  },
  panda: {
    greeting: "{user}，来啦？{pet}给你挪了个晒太阳的位置。",
    tired: "胳膊往上伸，哈啊……肩膀也跟着松下来啦。",
    focus: "挑件小事，慢悠悠做{time}。做完咱俩一起歇。",
    water: "来，靠着椅背慢慢喝一口。杯子放手边就好。",
    sleep: "今天就到这儿吧，抱紧小竹枕。晚安呀。",
    praise: "慢慢走也能走好远呢。来，给你一颗大大的星星。",
    general: "咱俩就这么坐一会儿吧，看看窗外的云往哪儿飘。",
  },
  chick: {
    greeting: "啾，{user}！{pet}扑扇着翅膀来迎接你啦。",
    tired: "小翅膀也要歇歇啦。一起看看窗外有什么颜色？",
    focus: "啾，先专注{time}！你想先攻克哪一小关？",
    water: "比谁喝得慢怎么样？啾，我先抿一小口！",
    sleep: "脑袋藏进翅膀里，啾……晚安，明天再听你的新鲜事。",
    praise: "两只小翅膀都在给你鼓掌！今天也为你加油，啾！",
    general: "啾，让我猜猜，跟你桌上的小东西有关吗？",
  },
  custom: {
    greeting: "你好呀，{user}，我是{pet}。今天过得怎么样？",
    tired: "辛苦啦，先松松肩膀吧。我陪你歇一会儿。",
    focus: "挑个容易下手的地方，咱们先专注{time}吧。",
    water: "一起喝口水吧，顺便让眼睛也歇一会儿。",
    sleep: "晚安，今天的事就先放下吧。祝你好梦。",
    praise: "愿意花心思照顾自己，就值得好好夸一夸。",
    general: "我在这儿呢，想再跟我说说吗？",
  },
};

function cleanName(name: string, fallback: string) {
  return name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "")
    .replace(/\[ACTION:[^\]]*\]/gi, "")
    .replace(/[<>[\]`]/g, "").trim() || fallback;
}

export function generateOfflineReply(input: {
  pet?: Voice; text: string; petName: string; userName: string; focusMinutes?: number; todayCups?: number;
}): { reply: string; action: Action } {
  const { pet = "custom", text, focusMinutes, todayCups } = input;
  const intent = intentOf(text);
  const values: Record<string, string> = {
    user: cleanName(input.userName, "朋友"),
    pet: cleanName(input.petName, "Aeri"),
    time: focusMinutes && Number.isSafeInteger(focusMinutes) && focusMinutes > 0 ? ` ${focusMinutes} 分钟` : "一会儿",
  };
  let reply = lines[pet][intent].replace(/\{(user|pet|time)\}/g, (_, key) => values[key]);
  if (intent === "water" && todayCups && Number.isSafeInteger(todayCups) && todayCups > 0)
    reply = `今天已记了 ${todayCups} 杯，` + reply;
  const action = pet === "puppy" && intent === "greeting" ? "wag_tail" : actions[intent];
  return { reply, action };
}

export function isExportableMessage(message: ChatMessage, avatar: string) {
  return message.avatar === avatar && !message.id?.endsWith("_err") &&
    (message.role === "user" || message.role === "assistant");
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateLabel = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");

// Redact literal credentials too, even if pasted into an otherwise ordinary message.
function redact(text: string, key: string) {
  const hidden = "【已隐藏】";
  return (key ? text.split(key).join(hidden) : text)
    .replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\p{Cf}]/gu, "")
    .replace(/(?:(?:[a-z][\w+.-]{0,30}:)?\/\/|www\.|localhost:\d+|127\.0\.0\.1:)[^\s<>"'，。！？、]*/gi, hidden)
    .replace(/(?:api[ _-]?key|密钥|authorization|(?:access[_-]?)?token|base[_-]?url)["']?(?:\s*[:=：]|\s+是?)\s*[^\n]+/gi, hidden)
    .replace(/\b(?:bearer\s+|sk[-_]|AIza|gh[pors]_)[\w.+/=-]+/gi, hidden);
}

export function formatChatMarkdown(input: {
  petAvatar: string; petName: string; userName: string; messages: ChatMessage[]; now: Date;
}, runtimeKey = ""): { filename: string; content: string } {
  const { petAvatar, messages, now } = input;
  const avatar = pets.find((p) => p === petAvatar) ?? "custom";
  const date = dateLabel(now);
  const key = runtimeKey.trim();
  const name = (value: string, fallback: string) =>
    cleanName(redact(value, key), fallback).replace(/([\\*_~|])/g, "\\$1");
  const pet = name(input.petName, "Aeri");
  const user = name(input.userName, "我");
  const parts = [`# ${pet} 聊天记录`, `导出日期：${date}`];
  const history = messages.filter((m) => isExportableMessage(m, petAvatar))
    .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
  for (const message of history) {
    const at = new Date(message.timestamp ?? NaN);
    const time = Number.isFinite(at.getTime()) ? ` · ${dateLabel(at)} ${pad(at.getHours())}:${pad(at.getMinutes())}` : "";
    parts.push(`**${message.role === "user" ? user : pet}**${time}`);
    // Indented code keeps multiline text literal, including HTML and Markdown links.
    parts.push(redact(message.content.replace(/\r\n?/g, "\n"), key).replace(/^/gm, "    "));
  }
  return { filename: `aeri-chat-${avatar}-${date.replace(/-/g, "")}.md`, content: parts.join("\n\n") + "\n" };
}
