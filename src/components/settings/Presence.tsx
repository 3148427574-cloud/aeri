import { useAudioStore } from "../../stores/useAudioStore";
import { ambientLabels } from "../../systems/audio/ambient";
import { useSeasonSound } from "./useSeasonSound";
import Icon from "./Icon";
import { useEffect, useState } from "react";
import { pets, type Pet } from "../../systems/animation/animations";
import {
  durations, familiarTime, focusTagLabels, focusTags, focusWeekPetTotals, focusWeekSummaryForScope,
  formatFocusWeekReport, todayFocusSummary, type Diary, type FocusTag, type FocusWeekScope,
} from "../../systems/companion/presence";
import { companion, species } from "../../systems/companion/growth";
import { useGrowthStore } from "../../stores/useGrowthStore";
import { usePresenceStore } from "../../stores/usePresenceStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { requestFocus } from "../../tauri/companion";
import { Hourglass, FocusTime } from "../pet/FocusTime";
import { Group, Toggle } from "./Controls";
import DeskTasks from "./DeskTasks";
import s from "./Presence.module.css";

// localDay encodes the local calendar date as a UTC day number.
const calendarDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "UTC", month: "long", day: "numeric", weekday: "short",
});

function CopyWeek({ report }: { report: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyReport() {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(report);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      className={s.copyWeek}
      aria-label="复制近 7 天专注周报"
      data-copied={copied}
      onClick={copyReport}
    >
      <Icon name={copied ? "check" : "copy"} size={13} />
      <span role="status">{copied ? "已复制" : "复制周报"}</span>
    </button>
  );
}

function FocusWeek({ diaries, now }: { diaries: Record<Pet, Diary>; now: number }) {
  const [scope, setScope] = useState<FocusWeekScope>("all");
  const petTotals = focusWeekPetTotals(diaries, now);
  const canFilter = petTotals.length >= 2;
  if (scope !== "all" && (!canFilter || !petTotals.some(({ pet }) => pet === scope))) {
    setScope("all");
  }
  const week = focusWeekSummaryForScope(diaries, now, scope);
  const { days, totalMinutes, totalSessions, activeDays, peakMinutes, streak, topPet } = week;

  return (
    <section className={s.week} aria-label="近 7 天专注">
      <header>
        <strong>近 7 天专注</strong>
        <span className={s.totals}>
          {totalSessions
            ? `共 ${totalMinutes} 分钟 · ${totalSessions} 次 · ${activeDays} 天`
            : "近 7 天还没有记录，满 3 分钟即会点亮"}
        </span>
        {streak >= 2 && <span className={s.streak}>连伴 {streak} 天</span>}
        {scope === "all" && topPet && (
          <span className={s.owner}>最常相伴：{species[topPet.pet]}（{topPet.minutes} 分钟）</span>
        )}
        {totalSessions > 0 && <CopyWeek key={scope} report={formatFocusWeekReport(week, scope)} />}
      </header>
      {canFilter && (
        <div className={s.scopes} role="group" aria-label="按伙伴筛选近 7 天专注">
          <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>全部</button>
          {petTotals.map(({ pet, minutes }) => (
            <button key={pet} type="button" aria-pressed={scope === pet} onClick={() => setScope(pet)}>
              {species[pet]} {minutes}m
            </button>
          ))}
        </div>
      )}
      <ol>
        {days.map(({ day, label, minutes, sessions, today }) => {
          const date = calendarDate.format(day * 86400000);
          const detail = sessions ? `专注 ${minutes} 分钟，${sessions} 次` : "未专注";
          const description = `${today ? "今天 " : ""}${date} · ${detail}`;
          return (
            <li key={day} title={description} aria-label={description} aria-current={today ? "date" : undefined}>
              <b>{minutes > 0 && `${minutes}m`}</b>
              <span className={s.track}>
                {minutes > 0 && <i style={{ height: `${minutes / peakMinutes * 100}%` }} />}
              </span>
              <span>{label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default function Presence() {
  const { proactive, frequency, focusMinutes, update } = useSettingsStore();
  const pet = useProfileStore((s) => companion(s.petAvatar));
  const focus = usePresenceStore((s) => s.focus);
  const records = usePresenceStore((s) => s.diaries);
  const growth = useGrowthStore((s) => pet && s[pet].data);
  const mode = useAudioStore((s) => s.ambientMode);
  const lastMode = useAudioStore((s) => s.lastAmbientMode);
  const seasonal = useSeasonSound(); // Also refreshes this card at local midnight.
  const enabled = mode !== "off";
  const [error, setError] = useState(false);
  const [tag, setTag] = useState<FocusTag>();
  const now = Date.now();
  const diaries = Object.fromEntries(pets.map((id) => [id, records[id].data])) as Record<Pet, Diary>;
  const today = todayFocusSummary(diaries, now);
  const hint = !pet
    ? "选择内置伙伴后，就能一起专注和收集回忆。"
    : frequency === "off"
      ? "自主动作频率已关闭，开启后才会主动问候。"
      : proactive && growth && familiarTime(growth, now)
        ? species[pet] +
          (familiarTime(growth, now, true)
            ? "记得，平时这会儿你常哄它睡觉。"
            : "记得，你们常在这个时间见面。")
        : "按作息与心情偶尔问候，或带收藏邀你玩。";
  return (
    <Group title="陪伴时光">
      <Toggle title="主动陪伴" value={proactive} hint={hint} change={(proactive) => update({ proactive })} />
      <div className={s.focus} data-running={!!focus}>
        <div>
          <strong>
            <Hourglass />
            专注陪伴
          </strong>
          <small className={s.summary} aria-live="polite">
            {today.sessions
              ? `今日已专注 ${today.minutes} 分钟 · ${today.sessions} 次`
              : "今日还没开始专注，选个时长一起静静吧"}
          </small>
          <small>
            {focus
              ? `${species[focus.pet]}正在安静陪你${focus.tag ? focusTagLabels[focus.tag] : "专注"}，切换伙伴会结束本次专注。`
              : "暂时收起纸条，停止漫游。满 3 分钟记入手账。"}
          </small>
          <button type="button" className={s.ambient} aria-pressed={enabled}
            title={enabled ? "关闭环境音" : "开启环境音 · " + ambientLabels[lastMode]}
            onClick={() => useAudioStore.getState().setAmbientMode(enabled ? "off" : lastMode)}>
            <Icon name="sound" size={14} />
            环境音：{ambientLabels[mode]}{mode === "auto" && " · " + seasonal}
          </button>
        </div>
        <div className={s.actions}>
          {focus ? (
            <FocusTime focus={focus} />
          ) : (
            <div className={s.choices} role="group" aria-label="专注时长">
              {durations.map((m) => (
                <button
                  key={m}
                  aria-label={m + " 分钟"}
                  aria-pressed={focusMinutes === m}
                  onClick={() => update({ focusMinutes: m })}
                >
                  {m}
                </button>
              ))}
              <small>分钟</small>
            </div>
          )}
          <button
            className={s.start}
            disabled={!pet && !focus}
            onClick={() => {
              setError(false);
              void requestFocus(focus ? 0 : focusMinutes, focus ? undefined : tag)
                .then(() => setTag(undefined))
                .catch(() => setError(true));
            }}
          >
            {focus ? "结束专注" : "开始陪伴"}
          </button>
          {!focus && (
            <div className={s.tags} role="group" aria-label="专注主题">
              {focusTags.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tag === id}
                  onClick={() => setTag(tag === id ? undefined : id)}
                >
                  {focusTagLabels[id]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {error && <p role="alert">暂时联系不上桌宠，请重试。</p>}
      <FocusWeek diaries={diaries} now={now} />
      <DeskTasks pet={pet} />
    </Group>
  );
}
