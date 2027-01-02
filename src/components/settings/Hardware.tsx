import { useEffect, useState } from "react";
import { useHardwareStore } from "../../stores/useHardwareStore";
import {
  buildSensorCards,
  demoSensorData,
  formatComfortSnapshot,
  summarizeComfort,
} from "../../systems/hardware/comfort";
import { BeepPattern, LedMode } from "../../systems/hardware/types";
import { desktop } from "../../tauri/windows";
import { Group, Row } from "./Controls";
import Icon from "./Icon";
import h from "./Hardware.module.css";
import s from "./Studio.module.css";

export default function Hardware() {
  const hw = useHardwareStore();
  const { sensorData: data, connected, scanPorts } = hw;
  const [preview, setPreview] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (desktop && !connected) void scanPorts();
  }, [connected, scanPorts]);

  useEffect(() => {
    if (connected) setPreview(false);
  }, [connected]);

  const active = connected || preview;

  useEffect(() => {
    if (!active) setCopied(false);
  }, [active]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const cards = buildSensorCards(connected ? data : demoSensorData, active);
  const summary = summarizeComfort(cards, active);

  async function copySnapshot() {
    if (!active) return;
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(formatComfortSnapshot(cards, connected ? "live" : "preview"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <Group title="STC-B 开发板">
        <Row
          title={connected ? "已连接" : "未连接"}
          hint={desktop ? "串口波特率 " + hw.baudRate : "请在 Aeri 桌面版连接串口"}
        >
          <button
            className={s.secondary}
            disabled={!desktop || connected || hw.isScanning || hw.isConnecting}
            onClick={scanPorts}
          >
            <Icon name="reset" size={16} />
            {hw.isScanning ? "扫描中" : "刷新"}
          </button>
        </Row>
        <Row title="串口">
          <select
            aria-label="串口"
            disabled={!desktop || connected || hw.isScanning || hw.isConnecting}
            value={hw.selectedPort}
            onChange={(e) => hw.setSelectedPort(e.target.value)}
          >
            <option value="">{hw.ports.length ? "选择串口" : "暂无可用串口"}</option>
            {[...new Set([...hw.ports, hw.selectedPort])].filter(Boolean).map((port) => (
              <option key={port}>{port}</option>
            ))}
          </select>
          <button
            className={connected ? s.danger : s.primary}
            disabled={!desktop || hw.isConnecting || (!connected && !hw.selectedPort)}
            onClick={() => (connected ? hw.disconnect() : hw.connect())}
          >
            {connected ? "断开" : hw.isConnecting ? "连接中" : "连接"}
          </button>
        </Row>
        {hw.errorMessage && (
          <p role="alert" className={s.error}>
            {hw.errorMessage}
          </p>
        )}
      </Group>
      <Group
        title="传感器与环境舒适度"
        action={
          !connected && (
            <button
              type="button"
              className={s.secondary}
              aria-pressed={preview}
              onClick={() => setPreview((v) => !v)}
            >
              <Icon name={preview ? "hide" : "eye"} size={15} />
              {preview ? "退出示例" : "示例预览"}
            </button>
          )
        }
      >
        {preview && !connected && (
          <p className={h.notice} role="status">
            当前展示离线示例读数，仅用于预览仪表盘效果；连接真实 STC-B 开发板后会自动切换为实时数据。
          </p>
        )}
        {active && (
          <div className={h.summary} data-tone={summary.tone}>
            <span className={h.summaryText}>{summary.text}</span>
            <button
              type="button"
              className={h.copySnapshot}
              aria-label="复制桌面环境读数"
              data-copied={copied}
              onClick={copySnapshot}
            >
              <Icon name={copied ? "check" : "copy"} size={13} />
              <span role="status">{copied ? "已复制" : "复制读数"}</span>
            </button>
          </div>
        )}
        <div className={h.grid} role="list" aria-label="传感器状态">
          {cards.map((card) => (
            <article key={card.id} className={h.card} role="listitem">
              <div className={h.head}>
                <span>{card.title}</span>
                <b className={h.badge} data-tone={card.tone}>
                  {card.badge}
                </b>
              </div>
              <strong className={h.value}>{card.value}</strong>
              <p className={h.hint}>{card.hint}</p>
            </article>
          ))}
        </div>
      </Group>
      <div className={h.actions}>
        <button
          className={s.secondary}
          disabled={!connected}
          onClick={() => hw.playBeepPattern(BeepPattern.BARK)}
        >
          叫两声
        </button>
        <button
          className={s.secondary}
          disabled={!connected}
          onClick={() => hw.playBeepPattern(BeepPattern.HAPPY)}
        >
          提示音
        </button>
        <button className={s.secondary} disabled={!connected} onClick={() => hw.setLedMode(LedMode.HAPPY)}>
          流光灯
        </button>
        <button className={s.secondary} disabled={!connected} onClick={() => hw.setLedMode(LedMode.IDLE)}>
          恢复灯光
        </button>
      </div>
    </>
  );
}
