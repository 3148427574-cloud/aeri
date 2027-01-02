import { useEffect, useRef, useState } from "react";
import { shallow } from "zustand/shallow";
import { useHardwareStore } from "../../stores/useHardwareStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useWaterStore } from "../../stores/useWaterStore";
import { companion } from "../../systems/companion/growth";
import {
  formatHydrationWeekReport, goals, hydrationProgress, hydrationSummary, hydrationTip, intervals,
  stretchIntervals, todayKey, week, type Journal,
} from "../../systems/water/journal";
import {
  applyWaterPreset, detectWaterPreset, formatWaterProfileText, formatWaterSummary,
  snapshotWaterPreset, waterPresets, type WaterPresetId, type WaterPresetSnapshot,
} from "../../systems/water/presets";
import type { DrinkWaterConfig } from "../../systems/water/types";
import { requestHealth } from "../../tauri/companion";
import { useAvatar } from "../pet/avatars";
import { Group, Row, Toggle } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";
import w from "./Water.module.css";

function Glass({ cups, goal }: { cups: number; goal: number }) {
  const level = 31 - Math.round(21 * Math.min(1, cups / goal));
  return (
    <svg width="96" height="96" viewBox="0 0 48 48" shapeRendering="crispEdges" aria-hidden="true">
      <defs>
        <clipPath id="inside-glass">
          <path d="M12 9h24v7h-1v8h-1v7h-1v1H15v-1h-1v-7h-1v-8h-1z" />
        </clipPath>
      </defs>
      <path fill="#704025" opacity=".15" d="M7 38h34v4h-5v1H12v-1H7z" />
      <path fill="#a76143" d="M6 34h36v7H6z" />
      <path fill="#f99b74" d="M7 35h34v5H7z" />
      <path fill="#ffdeb0" d="M7 35h4v2H7zm8 0h4v2h-4zm16 0h4v2h-4zm8 0h2v2h-2zM11 37h4v3h-4zm8 0h4v3h-4zm8 0h4v3h-4zm8 0h4v3h-4z" />
      <path fill="#dbf7ff" fillOpacity=".66" stroke="#5B3B2A" strokeWidth="1"
        d="M10.5 6.5h27v10h-1v8h-1v9h-1v2h-21v-2h-1v-9h-1v-8h-1z" />
      <g clipPath="url(#inside-glass)">
        {cups > 0 && (
          <g transform={`translate(0 ${level})`}>
            <path fill="#53b7e9" d="M12 0h8v1h8V0h8v23H12z" />
            <path fill="#8ee0f6" d="M12 0h8v1h8V0h8v2h-8v1h-8V2h-8z" />
            <path fill="#358ec9" d="M32 3h3v20h-3z" />
            <path fill="#d5faff" d="M28 5h2v2h-2zm-9 4h1v1h-1z" />
          </g>
        )}
      </g>
      <path fill="#94c4d8" d="M14 32h20v2H14zM11 8h26v1H11z" />
      <path fill="#fff" d="M12 7h22v1H12zm2 4h2v7h-2zm1 9h2v3h-2zm1 13h6v1h-6z" />
      <path fill="#5B3B2A" d="M19 21h2v3h-2zm8 0h2v3h-2zm-5 3h1v1h2v-1h1v2h-4z" />
      <path fill="#f58980" d="M17 25h3v1h-3zm11 0h3v1h-3z" />
      {cups >= goal && (
        <path fill="#f4ad32" d="M6 10h1v3h1v1h2v1H8v1H7v3H6v-3H5v-1H3v-1h2v-1h1zM41 2h1v2h2v1h-2v2h-1V5h-2V4h2z" />
      )}
    </svg>
  );
}

function Week({ journal }: { journal: Journal }) {
  const { day, dailyGoal, history, reached } = journal;
  const { weekTotal, weekAverage, reachedDays, streak } = hydrationSummary(journal);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyReport() {
    if (!weekTotal) return;
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(formatHydrationWeekReport(journal));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className={w.week} aria-label="近 7 天饮水打卡">
      <div className={w.caption}>
        <h2>近 7 天打卡</h2>
        {streak >= 2 && <span className={w.streak}>连击 {streak} 天</span>}
        <span className={w.summary}>本周 {weekTotal} 杯 · 日均 {weekAverage.toFixed(1)} · 达标 {reachedDays} 天</span>
        {weekTotal > 0 && (
          <button
            type="button"
            className={w.copyWeek}
            aria-label="复制近 7 天饮水周报"
            data-copied={copied}
            onClick={copyReport}
          >
            <Icon name={copied ? "check" : "copy"} size={13} />
            <span role="status">{copied ? "已复制" : "复制周报"}</span>
          </button>
        )}
      </div>
      <ol>
        {week(day).map((key) => {
          const count = history[key] ?? 0;
          const goal = reached[key] ?? dailyGoal;
          const weekday = "日一二三四五六"[new Date(key).getUTCDay()];
          return (
            <li key={key} data-met={!!reached[key]} aria-current={key === day ? "date" : undefined}
              title={key + " · " + count + " 杯" + (reached[key] ? " · 已达标" : "")}>
              <b>{count} 杯</b>
              <div className={w.track} aria-hidden="true">
                <i style={{ height: Math.round(32 * Math.min(1, count / goal)) }} />
              </div>
              <time dateTime={key}>{key === day ? "今天" : "周" + weekday}</time>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function useDrinkUndo() {
  const pending = useRef(0);
  const [until, setUntil] = useState(0);

  // A remote request returns before the desktop writes. Wait for the actual +1.
  useEffect(() => useWaterStore.subscribe(({ journal, error }, prev) => {
    if (journal === prev.journal && !error) return;
    const { day, history } = journal;
    const delta = (history[day] ?? 0) - (prev.journal.history[day] ?? 0);
    if (!error && day === prev.journal.day && delta === 0) return;
    if (!error && delta > 0 && pending.current > Date.now()) setUntil(pending.current);
    else if (error || delta < 0 || day !== prev.journal.day) setUntil(0);
    pending.current = 0;
  }), []);

  useEffect(() => {
    if (!until) return;
    const timer = window.setTimeout(() => setUntil(0), until - Date.now());
    return () => clearTimeout(timer);
  }, [until]);

  function drink() {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    pending.current = Math.min(Date.now() + 6000, midnight.getTime());
    void requestHealth("drink");
  }
  function undo() {
    setUntil(0);
    if (until > Date.now() && useWaterStore.getState().journal.day === todayKey()) void requestHealth("undo");
  }
  return { drink, undo: until > Date.now() ? undo : undefined };
}

const presetIcons = { care: "eye", work: "water", quiet: "moon" } as const;

function useWaterPresets(water: DrinkWaterConfig, dailyGoal: number) {
  const [undo, setUndo] = useState<{
    previous: WaterPresetSnapshot;
    expected: WaterPresetSnapshot;
    expires: number;
  }>();
  const pendingGoals = useRef<number[]>([]);
  const goal = undo?.expected.dailyGoal ?? dailyGoal;
  const active = detectWaterPreset(water, goal);

  // The desktop can acknowledge several quick switches in one storage event.
  // Consume each expected write once, so a later return to the old goal is an edit.
  useEffect(() => useWaterStore.subscribe(({ journal, error }, prev) => {
    if (error && !prev.error) {
      pendingGoals.current = [];
      setUndo(undefined);
      return;
    }
    if (journal === prev.journal) return;
    const index = pendingGoals.current.indexOf(journal.dailyGoal);
    if (index >= 0) pendingGoals.current.splice(0, index + 1);
    else if (journal.dailyGoal !== prev.journal.dailyGoal) {
      pendingGoals.current = [];
      setUndo(undefined);
    }
  }), []);

  useEffect(() => {
    if (!undo) return;
    const { expected, expires } = undo;
    const timer = window.setTimeout(() => {
      pendingGoals.current = [];
      setUndo(undefined);
    }, expires - Date.now());
    const unsubscribe = useSettingsStore.subscribe(({ water }) => {
      if (!shallow(snapshotWaterPreset(water, expected.dailyGoal), expected)) setUndo(undefined);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [undo]);

  function writeGoal(next: number, previous: number) {
    if (next === previous) return;
    pendingGoals.current.push(next);
    void requestHealth(next, "preset");
  }

  function select(id: WaterPresetId) {
    const current = useSettingsStore.getState();
    const pending = pendingGoals.current;
    const currentGoal = pending[pending.length - 1] ?? dailyGoal;
    const next = applyWaterPreset(current.water, currentGoal, id);
    if (!next.changed) return;
    const previous = snapshotWaterPreset(current.water, currentGoal);
    current.update({ water: next.water });
    setUndo({ previous, expected: snapshotWaterPreset(next.water, next.dailyGoal), expires: Date.now() + 6000 });
    writeGoal(next.dailyGoal, currentGoal);
  }

  function restore() {
    setUndo(undefined);
    if (!undo || Date.now() >= undo.expires) return;
    const { dailyGoal, ...preferences } = undo.previous;
    const current = useSettingsStore.getState();
    current.update({ water: { ...current.water, ...preferences } });
    writeGoal(dailyGoal, goal);
  }

  function changeGoal(value: number) {
    setUndo(undefined);
    pendingGoals.current = [];
    void requestHealth(value);
  }

  return { active, goal, select, restore: undo ? restore : undefined, changeGoal };
}

function CopyWaterProfile({ text }: { text: string }) {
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
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button type="button" className={s.copyAudio} aria-label="复制当前健康节律"
      data-copied={copied} disabled={status === "writing"} onClick={copy}>
      <Icon name={copied ? "check" : "copy"} size={13} />
      {copied ? "已复制" : status === "failed" ? "无法复制" : "复制节律"}
    </button>
  );
}

function Interval({ label, value, options, change }: {
  label: string; value: number; options: number[]; change: (v: number) => void;
}) {
  return (
    <Row title="提醒间隔">
      <select aria-label={label} value={value} onChange={(e) => change(+e.target.value)}>
        {options.map((n) => <option key={n} value={n}>{n / 60} 分钟</option>)}
      </select>
    </Row>
  );
}

export default function Water() {
  const { water, update } = useSettingsStore();
  const { journal, error, filteredDistance, secondsSinceLastDrink, cupPresent, wasDrinking } = useWaterStore();
  const { day, history, dailyGoal, stretchToday } = journal;
  const count = history[day] ?? 0;
  const progress = hydrationProgress(count, dailyGoal);
  const avatar = useAvatar();
  const pet = useProfileStore((p) => companion(p.petAvatar));
  const { drink, undo } = useDrinkUndo();
  const preset = useWaterPresets(water, dailyGoal);
  const { connected, sensorData } = useHardwareStore();
  const hasDistance = connected && sensorData.distance !== null && !!filteredDistance;
  const waterSummary = formatWaterSummary(water, preset.goal, hasDistance);
  const waterProfileText = formatWaterProfileText(water, preset.goal, hasDistance);
  const left = Math.max(0, water.intervalSeconds - Math.floor(secondsSinceLastDrink));
  const timer = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
  const change = (patch: Partial<typeof water>) => update({ water: { ...water, ...patch } });
  return (
    <div className={w.page}>
      <div className={w.book}>
        <div className={w.hero}>
          <Glass cups={count} goal={dailyGoal} />
          <div className={w.progress}>
            <h2 aria-live="polite">今日饮水 <strong>{count}</strong> / {dailyGoal} 杯</h2>
            <div className={w.reminder}>{!water.enabled ? "饮水提醒已暂停" : left ? "下次提醒 " + timer : "该喝水啦"}
              <span aria-live="polite">已舒展 {stretchToday} 次</span>
            </div>
            <div className={w.meter} role="progressbar" aria-label="今日饮水目标进度"
              aria-valuemin={0} aria-valuemax={dailyGoal} aria-valuenow={Math.min(count, dailyGoal)}
              data-reached={progress.reached}>
              <i style={{ width: `${progress.percent}%` }} />
            </div>
            <div className={w.reward}>
              <span>
                {progress.reached && (
                  <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" shapeRendering="crispEdges">
                    <path fill="#b2662e" d="M6 0h4v3h1v2h5v4h-2v2h-2v5H9v-2H7v2H4v-5H2V9H0V5h5V3h1z" />
                    <path fill="#ffc24b" d="M7 1h2v3h1v2h5v2h-2v2h-2v4H9v-1H7v1H5v-4H3V8H1V6h5V4h1z" />
                  </svg>
                )}
                {progress.label}
              </span>
              <b>{progress.percent}%</b>
            </div>
          </div>
          <div className={w.actions}>
            <button className={s.primary} onClick={drink}>喝了一杯</button>
            <button className={s.secondary} onClick={() => requestHealth("stretch")}>伸个懒腰</button>
          </div>
        </div>
        <div className={w.care}>
          <p role="status">
            <img src={avatar} alt="" data-custom={!pet} />
            {hydrationTip(pet, count, dailyGoal, stretchToday)}
          </p>
          {count > 0 && undo && <button onClick={undo}>误点了？撤销 +1</button>}
        </div>
        <Week journal={journal} />
      </div>
      {error && <p className={s.error} role="alert">打卡记录暂时无法读写，请检查本机存储空间。</p>}
      <Group title="健康节律" action={
        <div className={s.presetAction}>
          {preset.restore ? (
            <button type="button" className={s.secondary} onClick={preset.restore}>
              <Icon name="reset" size={16} />
              撤销情景
            </button>
          ) : preset.active === null && <span>自定义节律</span>}
        </div>
      }>
        <div className={`${s.presets} ${w.rhythms}`} role="group" aria-label="健康节律情景">
          {waterPresets.map(({ id, title, description }) => (
            <button key={id} type="button" aria-pressed={preset.active === id}
              aria-label={title} aria-describedby={`water-preset-${id}`} onClick={() => preset.select(id)}>
              <strong>
                <Icon name={presetIcons[id]} size={18} />
                {title}
                {preset.active === id && <i><Icon name="check" size={14} /></i>}
              </strong>
              <small id={`water-preset-${id}`}>{description}</small>
            </button>
          ))}
        </div>
        <div className={s.audioSummary}>
          <span className={s.desktopSummary}>当前：{waterSummary}</span>
          <CopyWaterProfile key={waterProfileText} text={waterProfileText} />
        </div>
      </Group>
      <div className={w.settings}>
        <Group title="饮水与目标">
          <Toggle title="提醒我喝水" value={water.enabled} change={(enabled) => change({ enabled })} />
          <Interval label="饮水提醒间隔" value={water.intervalSeconds} options={intervals}
            change={(intervalSeconds) => change({ intervalSeconds })} />
          <Row title="每日目标" hint="每日首次达标 +6 暖星">
            <select aria-label="每日目标" value={dailyGoal} onChange={(e) => preset.changeGoal(+e.target.value)}>
              {goals.map((n) => <option key={n} value={n}>{n} 杯</option>)}
            </select>
          </Row>
        </Group>
        <Group title="久坐与护眼">
          <Toggle title="提醒我伸懒腰" value={water.stretchEnabled}
            change={(stretchEnabled) => change({ stretchEnabled })} />
          <Interval label="久坐提醒间隔" value={water.stretchIntervalSeconds} options={stretchIntervals}
            change={(stretchIntervalSeconds) => change({ stretchIntervalSeconds })} />
          <Row title="今日舒展" hint="每日首次舒展 +2 暖星">
            <strong className={w.stretches}>{stretchToday} 次</strong>
          </Row>
        </Group>
      </div>
      <Group title="水杯感应（STC-B 硬件）">
        <Row
          title="超声波测距"
          hint={hasDistance && water.enabled
            ? wasDrinking ? "正在喝水" : cupPresent ? "水杯在位" : "水杯已移开"
            : "开启提醒并连接 STC-B 的超声波模块后可自动记录"}
        >
          {hasDistance && water.enabled ? filteredDistance + " cm" : (
            <a href="#chip" className={s.link}>硬件连接<Icon name="right" size={14} /></a>
          )}
        </Row>
        <Row title="在位基准" hint={water.baselineDistance + " cm"}>
          <button className={s.secondary} disabled={!water.enabled || !hasDistance}
            onClick={() => { if (filteredDistance) change({ baselineDistance: filteredDistance }); }}>
            使用当前距离
          </button>
        </Row>
      </Group>
    </div>
  );
}
