/**
 * Aeri 提醒喝水系统 - 类型定义 (超声波测距版: Echo P1.0, Trig P1.1)
 */

export interface DrinkWaterConfig {
  stretchEnabled: boolean;
  stretchIntervalSeconds: number;
  enabled: boolean;
  intervalSeconds: number;       // 提醒间隔秒数 (默认 30 分钟)
  baselineDistance: number;      // 水杯在位基准距离 (单位: cm, 默认 12cm)
  distanceThreshold: number;     // 判定拿起/放下的距离变化门限 (单位: cm, 默认 4cm)
}

export interface DrinkWaterState extends DrinkWaterConfig {
  // 实时超声波传感器状态
  currentDistance: number | null; // 当前超声波测距 (cm)
  filteredDistance: number | null;// 滤波后距离 (cm)

  cupPresent: boolean;           // 水杯当前是否在位
  wasDrinking: boolean;          // 是否正处于拿起水杯的状态
  lastDrinkTime: number;         // 上次喝水的时间戳
  secondsSinceLastDrink: number; // 距离上次喝水已过秒数
  secondsSinceStretch: number;
  historySamples: number[];      // 滑动滤波窗口
}
