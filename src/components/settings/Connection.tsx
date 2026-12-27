import { useState } from "react";
import { useConnectionStore, useSettingsStore } from "../../stores/useSettingsStore";
import { Group, Row, Toggle } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";

export default function Connection() {
  const { config, city, save } = useConnectionStore();
  const { history, style, update } = useSettingsStore();
  const [draft, setDraft] = useState({ ...config, city });
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const dirty =
    draft.baseUrl !== config.baseUrl ||
    draft.model !== config.model ||
    draft.apiKey !== config.apiKey ||
    draft.city !== city;
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const baseUrl = draft.baseUrl.trim().replace(/\/+$/, "");
    const model = draft.model.trim();
    const apiKey = draft.apiKey.trim();
    try {
      const url = new URL(baseUrl);
      if (config.apiKey && apiKey === config.apiKey && new URL(config.baseUrl).origin !== url.origin) {
        setError("接口域名已改变。请先更换或清空原密钥，避免把它发送给其他服务。");
        return;
      }
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      if (
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        (url.protocol !== "https:" && !(local && url.protocol === "http:"))
      )
        throw new Error();
    } catch {
      setError("请填写有效的 HTTPS 接口地址。本机服务可使用 HTTP。");
      return;
    }
    if (!model) {
      setError("请填写模型名称");
      return;
    }
    const next = { baseUrl, model, apiKey };
    save(next, draft.city.trim());
    setDraft({ ...next, city: draft.city.trim() });
    setReveal(false);
    setSaved(true);
  }
  return (
    <>
      <Group title="聊天偏好">
        <Row title="回复风格">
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
      </Group>
      <Group title="模型连接">
        <form
          className={s.form}
          onSubmit={submit}
          onChange={() => {
            setSaved(false);
            setError("");
          }}
        >
          <label>
            接口地址
            <input
              value={draft.baseUrl}
              required
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
              spellCheck={false}
            />
          </label>
          <label>
            模型名称
            <input
              value={draft.model}
              required
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              spellCheck={false}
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
          <p className={s.note}>
            适用于兼容 OpenAI
            的服务。密钥以明文保存在本机，请只填写可信的接口地址。更换服务商时，请同步更换密钥。
          </p>
          <label>
            天气城市（可选）
            <input
              placeholder="例如 Shanghai"
              value={draft.city}
              onChange={(e) => setDraft({ ...draft, city: e.target.value })}
            />
          </label>
          <p className={s.note}>桌面版需配置 OWM_API_KEY 才能获取天气。</p>
          {error && (
            <p role="alert" className={s.error}>
              {error}
            </p>
          )}
          <div className={s.inline}>
            <button type="submit" className={s.primary} disabled={!dirty}>
              保存配置
            </button>
            <span role="status" className={s.note}>
              {saved ? "配置已保存" : dirty ? "修改尚未保存" : ""}
            </span>
          </div>
        </form>
      </Group>
    </>
  );
}
