import { useAudioStore } from "../../stores/useAudioStore";
import { ambientLabels } from "../../systems/audio/ambient";
import { useSeasonSound } from "./useSeasonSound";
import Icon from "./Icon";
import { useState } from "react";
import { durations, familiarTime } from "../../systems/companion/presence";
import { companion, species } from "../../systems/companion/growth";
import { useGrowthStore } from "../../stores/useGrowthStore";
import { usePresenceStore } from "../../stores/usePresenceStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { requestFocus } from "../../tauri/companion";
import { Hourglass, FocusTime } from "../pet/FocusTime";
import { Group, Toggle } from "./Controls";
import s from "./Presence.module.css";

export default function Presence() {
  const { proactive, frequency, focusMinutes, update } = useSettingsStore();
  const pet = useProfileStore((s) => companion(s.petAvatar));
  const focus = usePresenceStore((s) => s.focus);
  const growth = useGrowthStore((s) => pet && s[pet].data);
  const mode = useAudioStore((s) => s.ambientMode);
  const lastMode = useAudioStore((s) => s.lastAmbientMode);
  const seasonal = useSeasonSound();
  const enabled = mode !== "off";
  const [error, setError] = useState(false);
  const now = Date.now();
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
          <small>
            {focus
              ? species[focus.pet] + "在安静陪你，切换伙伴会结束本次专注。"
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
              void requestFocus(focus ? 0 : focusMinutes).catch(() => setError(true));
            }}
          >
            {focus ? "结束专注" : "开始陪伴"}
          </button>
        </div>
      </div>
      {error && <p role="alert">暂时联系不上桌宠，请重试。</p>}
    </Group>
  );
}
