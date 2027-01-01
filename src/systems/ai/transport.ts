import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { checkCloud, invalidLocal, isLoopbackUrl, parseModels, type ModelTarget } from "./connection.ts";

type Message = { role: "system" | "user" | "assistant"; content: string };
type Probe = { ok: boolean; models: string[]; latencyMs: number; error?: string };
type Chunk = { requestId: string; text: string; done: boolean; error?: string };

function localBase(baseUrl: string) {
  if (!isLoopbackUrl(baseUrl)) throw new Error(invalidLocal);
  return baseUrl.replace(/\/+$/, "");
}

async function localFetch(url: string, options: RequestInit = {}) {
  localBase(url);
  try {
    return await fetch(url, {
      ...options,
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
  } catch (err) {
    if (options.signal?.aborted) throw err;
    throw new Error("未检测到本机服务，请确认 Ollama / LM Studio 已启动。浏览器可能限制跨域，请使用桌面版。");
  }
}

export async function probeLocalModels(base: string): Promise<Probe> {
  const baseUrl = localBase(base);
  if (isTauri()) return invoke<Probe>("probe_local_models", { baseUrl });
  const start = performance.now();
  const signal = AbortSignal.timeout(10000);
  let response = await localFetch(baseUrl + "/models", { signal });
  if (!response.ok && response.status !== 404) throw new Error("扫描失败，服务返回 " + response.status);
  let models = response.ok ? parseModels(await response.json().catch(() => null)) : [];
  if (!models.length) {
    response = await localFetch(new URL(baseUrl).origin + "/api/tags", { signal });
    if (response.ok) models = parseModels(await response.json().catch(() => null));
  }
  return {
    ok: models.length > 0,
    models,
    latencyMs: Math.round(performance.now() - start),
    error: models.length ? undefined : "未找到模型，请确认接口地址并载入模型。",
  };
}

function validate(target: ModelTarget) {
  if (target.provider === "local") localBase(target.baseUrl);
  else {
    checkCloud(target);
    if (!target.apiKey) throw new Error("请在「对话与 AI」中填写 API 密钥");
  }
  if (!target.model.trim()) throw new Error("请先选择或填写模型名称");
}

async function post(
  target: ModelTarget,
  messages: Message[],
  stream: boolean,
  temperature?: number,
  signal?: AbortSignal,
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const options: RequestInit = {
    method: "POST",
    headers,
    redirect: "error",
    credentials: "omit",
    signal,
    body: JSON.stringify({ model: target.model, messages, stream, temperature }),
  };
  const base = target.baseUrl.replace(/\/+$/, "");
  let response: Response;
  if (target.provider === "local") {
    response = await localFetch(base + "/chat/completions", options);
  } else {
    headers.Authorization = "Bearer " + target.apiKey;
    response = await fetch(base.endsWith("/chat/completions") ? base : base + "/chat/completions", options);
  }
  if (!response.ok) throw new Error("模型服务返回 " + response.status + "，请检查接口地址和模型名称。");
  return response;
}

export async function complete(
  target: ModelTarget,
  messages: Message[],
  temperature = 0.1,
  timeoutMs = 180000,
): Promise<string> {
  validate(target);
  const timeout = Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 0x7fffffff ? timeoutMs : 180000;
  if (target.provider === "local" && isTauri()) {
    return invoke<string>("local_chat_complete", {
      baseUrl: target.baseUrl,
      model: target.model,
      messages,
      temperature,
      timeoutMs: timeout,
    });
  }
  const response = await post(target, messages, false, temperature, AbortSignal.timeout(timeout));
  const text = (await response.json()).choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error("模型未返回内容，请检查模型名称。");
  return text;
}

async function* desktopStream(baseUrl: string, model: string, messages: Message[], signal: AbortSignal) {
  const requestId = crypto.randomUUID();
  const queue: Chunk[] = [];
  let wake: (() => void) | undefined;
  const notify = () => wake?.();
  const stop = await getCurrentWebviewWindow().listen<Chunk>("local-chat-chunk", ({ payload }) => {
    if (payload.requestId !== requestId) return;
    queue.push(payload);
    notify();
  });
  signal.addEventListener("abort", notify);
  try {
    if (signal.aborted) return;
    void invoke("local_chat_stream", { requestId, baseUrl, model, messages }).catch((error) => {
      queue.push({ requestId, text: "", done: true, error: String(error) });
      notify();
    });
    while (!signal.aborted) {
      const next = queue.shift();
      if (!next) {
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        continue;
      }
      if (next.error) throw new Error(next.error);
      if (next.done) return;
      yield next.text;
    }
  } finally {
    signal.removeEventListener("abort", notify);
    stop();
  }
}

export async function* stream(target: ModelTarget, messages: Message[], signal: AbortSignal) {
  validate(target);
  if (target.provider === "local" && isTauri()) {
    yield* desktopStream(target.baseUrl, target.model, messages, signal);
    return;
  }
  const reader = (await post(target, messages, true, undefined, signal)).body?.getReader();
  if (!reader) throw new Error("模型未返回数据");
  const decoder = new TextDecoder();
  let buffer = "";
  let received = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = done ? "" : lines.pop()!;
      for (const line of lines) {
        if (!line.trim().startsWith("data:")) continue;
        const data = line.trim().slice(5).trim();
        if (data === "[DONE]" && received) return;
        if (data === "[DONE]") throw new Error("模型未返回内容");
        if (!data) continue;
        const json = JSON.parse(data);
        if (json.error) throw new Error("模型生成失败");
        const content = json.choices?.[0]?.delta?.content;
        if (typeof content === "string" && content) {
          received = true;
          yield content;
        }
      }
      if (done) break;
    }
    if (!received) throw new Error("没有收到流式回复，请确认服务兼容 OpenAI。");
  } finally {
    await reader.cancel().catch(() => {});
  }
}
