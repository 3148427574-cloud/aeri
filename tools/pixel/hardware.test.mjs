import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildSensorCards,
  demoSensorData,
  describeDistance,
  describeHall,
  describeLight,
  describeTemperature,
  formatComfortSnapshot,
  formatUptime,
  summarizeComfort,
} from "../../src/systems/hardware/comfort.ts";

test("temperature, light, distance and hall helpers classify comfort bands cleanly", () => {
  assert.equal(describeTemperature(null).tone, "muted");
  assert.equal(describeTemperature(16.5).badge, "偏凉");
  assert.equal(describeTemperature(23.5).badge, "舒适");
  assert.equal(describeTemperature(28).badge, "偏暖");
  assert.equal(describeTemperature(32).badge, "较热");

  assert.equal(describeLight(null).tone, "muted");
  assert.equal(describeLight(9).tone, "muted");
  assert.equal(describeLight(1).badge, "偏暗");
  assert.equal(describeLight(2).badge, "舒适");
  assert.equal(describeLight(5).badge, "偏亮");

  assert.equal(describeDistance(-1).tone, "muted");
  assert.equal(describeDistance(18).badge, "偏近");
  assert.equal(describeDistance(46).badge, "适中");
  assert.equal(describeDistance(120).badge, "暂离");

  assert.equal(describeHall("close").badge, "已感应");
  assert.equal(describeHall("away").badge, "已拿起");
  assert.equal(describeHall("none").tone, "muted");
});

test("formatUptime formats seconds, minutes and hours deterministically", () => {
  assert.equal(formatUptime(null), "—");
  assert.equal(formatUptime(-5), "—");
  assert.equal(formatUptime(42), "42 秒");
  assert.equal(formatUptime(1120), "18 分钟");
  assert.equal(formatUptime(3600), "1 小时");
  assert.equal(formatUptime(5100), "1 小时 25 分");
});

test("buildSensorCards keeps inactive state muted and renders all six tiles for demo data", () => {
  const idle = buildSensorCards(demoSensorData, false);
  assert.equal(idle.length, 6);
  assert.ok(idle.every((c) => c.value === "—" && c.tone === "muted"));

  const live = buildSensorCards(demoSensorData, true);
  assert.equal(live.length, 6);
  assert.deepEqual(
    live.map((c) => [c.id, c.value, c.badge]),
    [
      ["temperature", "23.5 °C", "舒适"],
      ["light", "正常", "舒适"],
      ["distance", "46 cm", "适中"],
      ["hall", "靠近", "已感应"],
      ["touch", "3 次", "互动中"],
      ["uptime", "18 分钟", "运行稳定"],
    ],
  );
});

test("summarizeComfort prioritizes posture, light, and temperature warnings and formats snapshots safely", () => {
  const idle = buildSensorCards(demoSensorData, false);
  assert.equal(summarizeComfort(idle, false).tone, "muted");

  const good = buildSensorCards(demoSensorData, true);
  assert.equal(summarizeComfort(good, true).tone, "good");
  assert.match(summarizeComfort(good, true).text, /舒适区间/);

  const tooClose = buildSensorCards({ ...demoSensorData, distance: 18, temperature: 31, lightLevel: 0 }, true);
  assert.equal(summarizeComfort(tooClose, true).tone, "warm");
  assert.match(summarizeComfort(tooClose, true).text, /超声波距离偏近/);

  const dim = buildSensorCards({ ...demoSensorData, lightLevel: 0, temperature: 31 }, true);
  assert.equal(summarizeComfort(dim, true).tone, "cool");
  assert.match(summarizeComfort(dim, true).text, /光照偏暗/);

  const hot = buildSensorCards({ ...demoSensorData, temperature: 31 }, true);
  assert.equal(summarizeComfort(hot, true).tone, "warm");
  assert.match(summarizeComfort(hot, true).text, /室内温度较热/);

  const snapPreview = formatComfortSnapshot(good, "preview");
  assert.deepEqual(snapPreview.split("\n"), [
    "Aeri 桌面环境舒适度（离线示例）",
    "室温 23.5 °C（舒适） · 光照 正常（舒适） · 距离 46 cm（适中）",
    "杯垫 靠近 · 摸头 3 次 · 运行 18 分钟",
  ]);
  const snapLive = formatComfortSnapshot(good, "live");
  assert.match(snapLive, /^Aeri 桌面环境舒适度（STC-B 实时）\n/);
  assert.doesNotMatch(snapLive, /\/dev\/|\/Users\//);
});
