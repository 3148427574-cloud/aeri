import { useEffect } from "react";
import { useHardwareStore } from "../../stores/useHardwareStore";
import { BeepPattern, LedMode } from "../../systems/hardware/types";
import { desktop } from "../../tauri/windows";
import { Group, Row } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";

export default function Hardware() {
  const hw = useHardwareStore();
  const { sensorData: data, connected, scanPorts } = hw;
  useEffect(() => {
    if (desktop && !connected) void scanPorts();
  }, [connected, scanPorts]);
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
      <Group title="传感器">
        <Row title="室内温度">{connected && data.temperature !== null ? data.temperature + " °C" : "—"}</Row>
        <Row title="光照">
          {connected && data.lightLevel !== null
            ? ["极暗", "昏暗", "正常", "明亮", "强光", "极亮"][data.lightLevel]
            : "—"}
        </Row>
        <Row title="超声波距离">{connected && data.distance !== null ? data.distance + " cm" : "—"}</Row>
        <Row title="磁吸感应">
          {connected && data.hallState !== "none" ? (data.hallState === "close" ? "靠近" : "离开") : "—"}
        </Row>
        <Row title="摸头次数">{connected ? data.vibCount : "—"}</Row>
        <Row title="运行时间">
          {connected && data.mcuUptimeSec !== null ? data.mcuUptimeSec + " 秒" : "—"}
        </Row>
      </Group>
      <div className={s.inline}>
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
