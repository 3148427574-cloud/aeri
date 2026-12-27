import { useHardwareStore } from "../../stores/useHardwareStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useWaterStore } from "../../stores/useWaterStore";
import { recordDrink } from "../../tauri/sync";
import { Group, Row, Toggle } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";

export default function Water() {
  const { water, update } = useSettingsStore();
  const { todayDrinkCount, filteredDistance, secondsSinceLastDrink, cupPresent, wasDrinking } =
    useWaterStore();
  const { connected, sensorData } = useHardwareStore();
  const hasDistance = connected && sensorData.distance !== null && !!filteredDistance;
  const left = Math.max(0, water.intervalSeconds - Math.floor(secondsSinceLastDrink));
  const timer = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
  return (
    <>
      <div className={s.banner}>
        <Icon name="water" size={36} />
        <div>
          <small>本次启动已记录</small>
          <strong>{todayDrinkCount} 次</strong>
        </div>
        <div>
          <small>下次提醒</small>
          <strong>{!water.enabled ? "已暂停" : left ? timer : "该喝水了"}</strong>
        </div>
        <button className={s.primary} onClick={recordDrink}>
          喝了一杯
        </button>
      </div>
      <Group title="定时提醒">
        <Toggle
          title="提醒我喝水"
          hint="记录喝水后重新计时"
          value={water.enabled}
          change={(enabled) => update({ water: { ...water, enabled } })}
        />
        <Row title="提醒间隔">
          <select
            aria-label="提醒间隔"
            value={water.intervalSeconds}
            onChange={(e) => update({ water: { ...water, intervalSeconds: +e.target.value } })}
          >
            {[15, 30, 45, 60, 90, 120].map((n) => (
              <option key={n} value={n * 60}>
                {n} 分钟
              </option>
            ))}
            <option value={20}>20 秒（测试）</option>
          </select>
        </Row>
      </Group>
      <Group title="水杯感应">
        <Row
          title="超声波测距"
          hint={
            hasDistance && water.enabled
              ? wasDrinking
                ? "正在喝水"
                : cupPresent
                  ? "水杯在位"
                  : "水杯已移开"
              : "开启提醒并连接 STC-B 的超声波模块后可自动记录"
          }
        >
          {hasDistance && water.enabled ? (
            filteredDistance + " cm"
          ) : (
            <a href="#chip" className={s.link}>
              硬件连接
              <Icon name="right" size={14} />
            </a>
          )}
        </Row>
        <Row title="在位基准" hint={water.baselineDistance + " cm"}>
          <button
            className={s.secondary}
            disabled={!water.enabled || !hasDistance}
            onClick={() => {
              if (filteredDistance) update({ water: { ...water, baselineDistance: filteredDistance } });
            }}
          >
            使用当前距离
          </button>
        </Row>
      </Group>
    </>
  );
}
