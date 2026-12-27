import { useEffect, useState } from "react";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { autostart, desktop, setOnTop } from "../../tauri/windows";
import { Group, Row, Toggle } from "./Controls";
import s from "./Studio.module.css";

export default function General() {
  const { onTop, night, update } = useSettingsStore();
  const [startup, setStartup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (desktop)
      autostart()
        .then(setStartup)
        .catch(() => setError("无法读取开机启动状态"));
  }, []);
  async function apply(key: "startup" | "top", enabled: boolean) {
    setBusy(true);
    setError("");
    try {
      if (key === "startup") setStartup(await autostart(enabled));
      else {
        await setOnTop(enabled);
        update({ onTop: enabled });
      }
    } catch (e) {
      setError("无法应用设置，请检查系统权限。" + String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Group title="界面">
        <Toggle
          title="深色模式"
          hint="同步切换预览场景、设置、聊天和回复气泡"
          value={night}
          change={(night) => update({ night })}
        />
      </Group>
      <Group title="启动与窗口">
        <Toggle
          title="开机启动"
          hint="登录系统后自动启动 Aeri"
          value={startup}
          disabled={!desktop || busy}
          change={(v) => apply("startup", v)}
        />
        <Toggle
          title="桌宠始终置顶"
          hint="将桌宠显示在其他窗口上方"
          value={onTop}
          disabled={!desktop || busy}
          change={(v) => apply("top", v)}
        />
      </Group>
      {!desktop && <p className={s.note}>浏览器正在预览设置界面。启动、置顶和串口控制需在桌面版中操作。</p>}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <Group title="使用帮助">
        <Row title="移动桌宠">按住并拖动</Row>
        <Row title="打开设置">右击桌宠或点击齿轮</Row>
        <Row title="打开独立对话窗">悬停后点击聊天图标</Row>
        <Row title="保存偏好">除模型连接外，修改后自动保存到本机</Row>
      </Group>
    </>
  );
}
