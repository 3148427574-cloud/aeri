import type { HardwareSensorData } from "./types";

export type SensorTone = "good" | "warm" | "cool" | "muted";
export type SensorCard = {
  id: "temperature" | "light" | "distance" | "hall" | "touch" | "uptime";
  title: string;
  value: string;
  badge: string;
  hint: string;
  tone: SensorTone;
};

export const lightLabels = ["极暗", "昏暗", "正常", "明亮", "强光", "极亮"] as const;

export const demoSensorData: HardwareSensorData = {
  temperature: 23.5,
  lightLevel: 2,
  lightAdc: 512,
  distance: 46,
  vibCount: 3,
  lastTouchTime: null,
  lastNavKey: null,
  hallState: "close",
  hallCount: 2,
  mcuLoopsPerSec: 1200,
  mcuPollingMisses: 0,
  mcuUptimeSec: 1120,
  rxPacketCount: 128,
};

export function describeTemperature(temp: number | null): Omit<SensorCard, "id" | "title"> {
  if (temp === null || !Number.isFinite(temp)) {
    return { value: "—", badge: "等待采样", hint: "连接开发板后实时读取室温", tone: "muted" };
  }
  const value = `${temp} °C`;
  if (temp < 18) return { value, badge: "偏凉", hint: "室温有点凉，注意添件外套", tone: "cool" };
  if (temp <= 26) return { value, badge: "舒适", hint: "温度刚好，适合一起专注", tone: "good" };
  if (temp <= 30) return { value, badge: "偏暖", hint: "微微偏暖，记得多喝口水", tone: "warm" };
  return { value, badge: "较热", hint: "室内偏热，注意通风降温", tone: "warm" };
}

export function describeLight(level: number | null): Omit<SensorCard, "id" | "title"> {
  if (level === null || !Number.isInteger(level) || level < 0 || level >= lightLabels.length) {
    return { value: "—", badge: "等待采样", hint: "自动感知桌面环境明暗", tone: "muted" };
  }
  const value = lightLabels[level];
  if (level <= 1) return { value, badge: "偏暗", hint: "光线偏暗，记得开盏暖灯护眼", tone: "cool" };
  if (level <= 3) return { value, badge: "舒适", hint: "桌面光线柔和自然", tone: "good" };
  return { value, badge: "偏亮", hint: "光线较强，留意屏幕反光", tone: "warm" };
}

export function describeDistance(cm: number | null): Omit<SensorCard, "id" | "title"> {
  if (cm === null || !Number.isFinite(cm) || cm < 0) {
    return { value: "—", badge: "等待采样", hint: "超声波测距提醒护眼与落座", tone: "muted" };
  }
  const value = `${Math.round(cm)} cm`;
  if (cm < 25) return { value, badge: "偏近", hint: "离屏幕有点近，稍微后靠一点", tone: "warm" };
  if (cm <= 80) return { value, badge: "适中", hint: "坐姿距离舒适，伙伴正在身边", tone: "good" };
  return { value, badge: "暂离", hint: "暂时离开书桌，回来会迎接你", tone: "muted" };
}

export function describeHall(state: HardwareSensorData["hallState"]): Omit<SensorCard, "id" | "title"> {
  if (state === "close") return { value: "靠近", badge: "已感应", hint: "水杯已放回磁吸杯垫", tone: "good" };
  if (state === "away") return { value: "离开", badge: "已拿起", hint: "检测到拿起，可自动记喝水", tone: "cool" };
  return { value: "—", badge: "待触发", hint: "配合磁吸杯垫可自动记喝水", tone: "muted" };
}

export function formatUptime(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec < 0) return "—";
  const total = Math.floor(sec);
  if (total < 60) return `${total} 秒`;
  const mins = Math.floor(total / 60);
  if (mins < 60) return `${mins} 分钟`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hours} 小时 ${rem} 分` : `${hours} 小时`;
}

export function buildSensorCards(data: HardwareSensorData, active: boolean): SensorCard[] {
  const temp = active ? describeTemperature(data.temperature) : describeTemperature(null);
  const light = active ? describeLight(data.lightLevel) : describeLight(null);
  const distance = active ? describeDistance(data.distance) : describeDistance(null);
  const hall = active ? describeHall(data.hallState) : describeHall("none");
  const touches = active && Number.isSafeInteger(data.vibCount) && data.vibCount >= 0 ? data.vibCount : null;
  const uptime = active ? formatUptime(data.mcuUptimeSec) : "—";

  return [
    { id: "temperature", title: "室内温度", ...temp },
    { id: "light", title: "光照", ...light },
    { id: "distance", title: "超声波距离", ...distance },
    { id: "hall", title: "磁吸感应", ...hall },
    {
      id: "touch",
      title: "摸头次数",
      value: touches === null ? "—" : `${touches} 次`,
      badge: touches === null ? "等待采样" : touches > 0 ? "互动中" : "待互动",
      hint: touches && touches > 0 ? "轻拍开发板即可隔空摸摸伙伴" : "轻拍开发板可同步触发摸头",
      tone: touches && touches > 0 ? "good" : "muted",
    },
    {
      id: "uptime",
      title: "运行时间",
      value: uptime,
      badge: uptime === "—" ? "未在线" : "运行稳定",
      hint: uptime === "—" ? "连接串口后显示开发板持续在线时长" : "开发板与桌宠保持稳定心跳",
      tone: uptime === "—" ? "muted" : "good",
    },
  ];
}

export function summarizeComfort(
  cards: readonly SensorCard[],
  active: boolean,
): { tone: SensorTone; text: string } {
  if (!active) {
    return {
      tone: "muted",
      text: "连接 STC-B 开发板或点击「示例预览」，即可查看桌面温度、光照与坐姿舒适度总评。",
    };
  }
  const byId = Object.fromEntries(cards.map((c) => [c.id, c])) as Partial<Record<SensorCard["id"], SensorCard>>;
  for (const id of ["distance", "light", "temperature"] as const) {
    const card = byId[id];
    if (card && (card.tone === "warm" || card.tone === "cool")) {
      return { tone: card.tone, text: `${card.title}${card.badge}：${card.hint}` };
    }
  }
  return {
    tone: "good",
    text: "当前桌面温度、光照与坐姿距离均处于舒适区间，适合安心陪伴。",
  };
}

export function formatComfortSnapshot(cards: readonly SensorCard[], mode: "live" | "preview"): string {
  const byId = Object.fromEntries(cards.map((c) => [c.id, c])) as Partial<Record<SensorCard["id"], SensorCard>>;
  const val = (id: SensorCard["id"]) => byId[id]?.value ?? "—";
  const badge = (id: SensorCard["id"]) => byId[id]?.badge ?? "等待采样";
  return [
    `Aeri 桌面环境舒适度（${mode === "live" ? "STC-B 实时" : "离线示例"}）`,
    `室温 ${val("temperature")}（${badge("temperature")}） · 光照 ${val("light")}（${badge("light")}） · 距离 ${val("distance")}（${badge("distance")}）`,
    `杯垫 ${val("hall")} · 摸头 ${val("touch")} · 运行 ${val("uptime")}`,
  ].join("\n");
}
