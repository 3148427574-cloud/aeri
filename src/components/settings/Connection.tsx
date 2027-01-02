import { useEffect, useRef, useState } from "react";
import { useMemoryStore } from "../../stores/useMemoryStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useConnectionStore, useKeyStatus, useSettingsStore } from "../../stores/useSettingsStore";
import { replyStyleSample } from "../../systems/ai/personas";
import { companion } from "../../systems/companion/growth";
import {
  checkCloud,
  invalidLocal,
  isLoopbackUrl,
  presets,
  type LocalConfig,
} from "../../systems/ai/connection";
import {
  connectionSummary,
  formatChatPreferencesSummary,
  formatChatPreferencesText,
  formatDiagnostics,
  sanitizeDiagnosticText,
  type ConnectionCheck,
} from "../../systems/ai/diagnostics";
import { appVersion } from "../../systems/release/version";
import { desktop } from "../../tauri/windows";
import { complete, probeLocalModels } from "../../systems/ai/transport";
import { Group, Row, Toggle } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";

const services = { ollama: "Ollama", lmstudio: "LM Studio", custom: "自定义本地" } as const;
const serviceIds = Object.keys(services) as LocalConfig["preset"][];

export default function Connection() {
  const status = useKeyStatus((s) => s.status);
  if (status === "loading") return <p className={s.note}>正在读取本机连接设置…</p>;
  if (status === "failed")
    return (
      <Group title="模型连接">
        <Row title="无法安全读取密钥" hint="请检查钥匙串访问权限和本机连接设置，原密钥仍保留。">
          <button className={s.secondary} onClick={() => void useConnectionStore.persist.rehydrate()}>
            重新读取
          </button>
        </Row>
      </Group>
    );
  return <ConnectionForm security={status} />;
}

function CopyChatPreferences({ text }: { text: string }) {
  const [status, setStatus] = useState<"writing" | "copied" | "failed">();
  const copied = status === "copied";

  useEffect(() => {
    if (status !== "copied" && status !== "failed") return;
    const timer = window.setTimeout(() => setStatus(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy() {
    setStatus("writing");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("unavailable");
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button
      type="button"
      className={s.copyAudio}
      aria-label="复制当前聊天偏好"
      data-copied={copied}
      disabled={status === "writing"}
      onClick={copy}
    >
      <Icon name={copied ? "check" : "copy"} size={13} />
      {copied ? "已复制" : status === "failed" ? "无法复制" : "复制偏好"}
    </button>
  );
}

function ConnectionForm({ security }: { security: "secure" | "preview" | "session" }) {
  const { config, city, local, provider, save } = useConnectionStore();
  const { history, style, growthInChat, update } = useSettingsStore();
  const memoryEnabled = useMemoryStore((m) => m.enabled);
  const maxInjectCount = useMemoryStore((m) => m.maxInjectCount);
  const pet = useProfileStore((p) => companion(p.petAvatar));
  const chatPrefInput = { style, history, memoryEnabled, maxInjectCount, growthInChat };
  const chatPrefSummary = formatChatPreferencesSummary(chatPrefInput);
  const chatPrefText = formatChatPreferencesText(chatPrefInput);
  const [mode, setMode] = useState(provider);
  const [draft, setDraft] = useState({ ...config, city });
  const [device, setDevice] = useState(local);
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState<"scan" | "test" | "saving">();
  const [lastCheck, setLastCheck] = useState<ConnectionCheck>();
  const [copyState, setCopyState] = useState<"copied" | "failed">();
  const active = { provider, config, local, security };
  const summary = connectionSummary(active);
  const request = useRef(0);
  const offline = mode === "local";
  const dirty =
    mode !== provider ||
    (offline
      ? device.preset !== local.preset || device.baseUrl !== local.baseUrl || device.model !== local.model
      : draft.baseUrl !== config.baseUrl ||
        draft.model !== config.model ||
        draft.apiKey !== config.apiKey ||
        draft.city !== city);

  useEffect(() => {
    if (!copyState) return;
    const timer = window.setTimeout(() => setCopyState(undefined), 2500);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  async function copyDiagnostics() {
    try {
      const report = formatDiagnostics({ ...active, desktop, version: appVersion, lastCheck });
      await navigator.clipboard.writeText(report + (dirty && lastCheck ? "（未保存草稿）" : ""));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  function reset() {
    request.current++;
    setBusy(undefined);
    setLastCheck(undefined);
    setCopyState(undefined);
    setSaved(false);
    setError("");
  }

  function discard() {
    reset();
    setMode(provider);
    setDraft({ ...config, city });
    setDevice(local);
    setModels([]);
    setReveal(false);
  }

  function editLocal(changes: Partial<LocalConfig>) {
    reset();
    if (changes.baseUrl !== undefined) setModels([]);
    setDevice({ ...device, ...changes });
  }

  function localConfig() {
    const baseUrl = device.baseUrl.trim().replace(/\/+$/, "");
    if (!isLoopbackUrl(baseUrl)) throw new Error(invalidLocal);
    return { ...device, baseUrl, model: device.model.trim() };
  }

  function cloudConfig() {
    const next = {
      baseUrl: draft.baseUrl.trim().replace(/\/+$/, ""),
      model: draft.model.trim(),
      apiKey: draft.apiKey.trim(),
    };
    checkCloud(next, config);
    return next;
  }

  async function connect(action: "scan" | "test") {
    reset();
    const id = request.current;
    setBusy(action);
    let testing = false;
    try {
      if (action === "scan") {
        const { baseUrl, model } = localConfig();
        setModels([]);
        const result = await probeLocalModels(baseUrl);
        if (id !== request.current) return;
        if (!result.ok) throw new Error(result.error || "未发现可用模型");
        setModels(result.models);
        if (!model) setDevice({ ...device, model: result.models[0] });
        return;
      }
      const target = offline
        ? { provider: "local" as const, ...localConfig() }
        : { provider: "cloud" as const, ...cloudConfig() };
      if (target.provider === "cloud" && !target.apiKey) {
        setError("未填写 API 密钥，当前可直接用离线陪伴模式聊天，无需测试云端连接。");
        return;
      }
      if (!target.model) throw new Error(offline ? "请先选择或填写模型名称" : "请先填写模型名称");
      testing = true;
      const start = performance.now();
      await complete(target, [{ role: "user", content: "只回复 OK" }], 0, 15000);
      if (id === request.current) {
        setLastCheck({ ok: true, latencyMs: Math.round(performance.now() - start) });
      }
    } catch (err) {
      if (id !== request.current) return;
      const message = sanitizeDiagnosticText(err instanceof Error ? err.message : String(err), draft.apiKey);
      setError(message);
      if (testing) setLastCheck({ ok: false, error: message });
    } finally {
      if (id === request.current) setBusy(undefined);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy("saving");
    try {
      if (offline) {
        const next = localConfig();
        if (!next.model) throw new Error("请先选择或填写模型名称");
        await save({ provider: mode, local: next });
        setDevice(next);
      } else {
        const next = cloudConfig();
        if (!next.model) throw new Error("请填写模型名称");
        await save({ provider: mode, config: next, city: draft.city.trim() });
        setDraft({ ...next, city: draft.city.trim() });
        setReveal(false);
      }
      setSaved(true);
      setError("");
    } catch (err) {
      setError(sanitizeDiagnosticText(err instanceof Error ? err.message : String(err), draft.apiKey));
    } finally {
      setBusy(undefined);
    }
  }

  const testRow = (
    <div className={s.inline}>
      <button type="button" className={s.secondary} disabled={!!busy} onClick={() => connect("test")}>
        {busy === "test" ? "连接中…" : "测试连接"}
      </button>
      <span className={s.connected} role="status">
        {lastCheck?.ok && "已连接 · " + lastCheck.latencyMs + "ms"}
      </span>
    </div>
  );

  return (
    <>
      <Group title="模型连接">
        <div className={s.connectionSummary} role="group" aria-label="当前生效的连接">
          <span className={s.connectionBadge} data-mode={summary.mode} data-pending={summary.mode === "local" && !local.model.trim()}>
            {summary.badge}
          </span>
          <strong>{summary.title}</strong>
          <p>{summary.detail}</p>
          <button
            type="button"
            className={s.secondary}
            onClick={copyDiagnostics}
            disabled={copyState === "copied"}
            aria-live="polite"
          >
            <Icon name={copyState === "copied" ? "check" : "copy"} size={15} />
            {copyState === "copied" ? "已复制诊断" : "复制诊断"}
          </button>
          {copyState === "failed" && <span role="status">无法复制诊断，请检查剪贴板权限后重试。</span>}
        </div>
        <form className={s.form} onSubmit={submit}>
          <div className={s.providers} role="group" aria-label="模型来源">
            {(["cloud", "local"] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={mode === key}
                onClick={() => {
                  reset();
                  setMode(key);
                  setReveal(false);
                }}
              >
                <Icon name={key === "cloud" ? "cloud" : "chip"} size={16} />
                {key === "cloud" ? "云端 API" : "本地模型（隐私离线）"}
              </button>
            ))}
          </div>
          {offline ? (
            <>
              <p className={s.note}>对话与记忆提取均在你的电脑本地完成，无需 API 密钥。</p>
              <div className={s.pills} role="group" aria-label="本地服务">
                {serviceIds.map((key) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={device.preset === key}
                    onClick={() =>
                      key !== device.preset &&
                      editLocal(
                        key === "custom"
                          ? { preset: key }
                          : { preset: key, baseUrl: presets[key], model: "" },
                      )
                    }
                  >
                    {services[key]}
                  </button>
                ))}
              </div>
              <div className={s.address}>
                <label>
                  本机接口地址
                  <input
                    value={device.baseUrl}
                    spellCheck={false}
                    required
                    onChange={(e) => editLocal({ preset: "custom", baseUrl: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className={s.secondary}
                  disabled={!!busy}
                  onClick={() => connect("scan")}
                >
                  <Icon name="reset" size={15} />
                  {busy === "scan" ? "扫描中…" : "扫描本机模型"}
                </button>
              </div>
              <label>
                模型名称
                <input
                  value={device.model}
                  spellCheck={false}
                  required
                  placeholder="扫描后选择，或手动填写模型名"
                  onChange={(e) => editLocal({ model: e.target.value })}
                />
              </label>
              {models.length > 0 && (
                <div className={s.pills} role="group" aria-label="扫描结果">
                  <small>已发现 {models.length} 个</small>
                  {models.map((model) => (
                    <button
                      type="button"
                      key={model}
                      aria-pressed={model === device.model}
                      onClick={() => editLocal({ model })}
                    >
                      {model === device.model && <Icon name="check" size={13} />}
                      {model}
                    </button>
                  ))}
                </div>
              )}
              {testRow}
            </>
          ) : (
            <div className={s.cloudFields} onChange={reset}>
              <label>
                接口地址
                <input
                  value={draft.baseUrl}
                  required
                  spellCheck={false}
                  onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                />
              </label>
              <label>
                模型名称
                <input
                  value={draft.model}
                  required
                  spellCheck={false}
                  onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                />
              </label>
              <label>
                API 密钥
                <span className={s.secret}>
                  <input
                    value={draft.apiKey}
                    type={reveal ? "text" : "password"}
                    placeholder="输入密钥，留空可清除"
                    autoComplete="off"
                    onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                  />
                  <button
                    type="button"
                    aria-label={reveal ? "隐藏密钥" : "显示密钥"}
                    onClick={() => setReveal(!reveal)}
                  >
                    <Icon name={reveal ? "hide" : "eye"} size={18} />
                  </button>
                </span>
              </label>
              <div className={s.keyNotice} data-secure={security === "secure"} role="status">
                <Icon name={security === "secure" ? "check" : "eye"} size={17} />
                <span>
                  {security === "secure" ? (
                    <>
                      API 密钥由 macOS 系统钥匙串加密保存，<span>导出备份时不会包含密钥</span>
                    </>
                  ) : (
                    (security === "preview" ? "浏览器预览环境" : "当前平台不支持系统钥匙串") +
                    "，新密钥仅在本窗口有效，导出备份时不会包含密钥。"
                  )}
                </span>
              </div>
              <p className={s.note}>
                请只填写可信的 OpenAI 兼容接口。<span>更换域名时请更换或清空密钥。</span>
              </p>
              {testRow}
              <label>
                天气城市（可选）
                <input
                  placeholder="例如 Shanghai"
                  value={draft.city}
                  onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                />
              </label>
              <p className={s.note}>桌面版需配置 OWM_API_KEY 才能获取天气。</p>
            </div>
          )}
          {error && (
            <p role="alert" className={s.error}>
              {error}
            </p>
          )}
          <div className={s.inline}>
            <button type="submit" className={s.primary} disabled={!dirty || !!busy}>
              {mode === provider ? "保存配置" : "保存并切换"}
            </button>
            {dirty && (
              <button type="button" className={s.secondary} disabled={!!busy} onClick={discard}>
                <Icon name="reset" size={15} />
                放弃修改
              </button>
            )}
            <span role="status" className={s.saveHint}>
              {saved
                ? "配置已保存"
                : mode !== provider
                  ? "当前仍使用" + (summary.mode === "offline" ? "离线陪伴" : offline ? "云端 API" : "本地模型")
                  : dirty
                    ? "修改尚未保存"
                    : ""}
            </span>
          </div>
        </form>
      </Group>
      <Group title="聊天偏好">
        <Row title="回复风格" hint={replyStyleSample(pet, style)}>
          <select
            aria-label="回复风格"
            value={style}
            onChange={(e) => update({ style: e.target.value as typeof style })}
          >
            <option value="friendly">活泼可爱</option>
            <option value="brief">简明直接</option>
            <option value="calm">温柔平和</option>
          </select>
        </Row>
        <Toggle
          title="关联最近对话"
          hint="回复时参考最近 10 条消息，长期记忆可在记忆管理里单独关闭"
          value={history}
          change={(history) => update({ history })}
        />
        <div className={s.audioSummary}>
          <span className={s.desktopSummary}>当前：{chatPrefSummary}</span>
          <CopyChatPreferences key={chatPrefText} text={chatPrefText} />
        </div>
      </Group>
    </>
  );
}
