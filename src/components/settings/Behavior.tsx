import { useEffect, useState } from "react";
import { shallow } from "zustand/shallow";
import { setMultiPet } from "../../tauri/tray";
import { avatars } from "../pet/avatars";
import { pets } from "../../systems/animation/animations";
import { companions, roster } from "../../systems/ecosystem/flock";
import {
  activeDesktopPreset, allGuestsHome, buildDesktopPresetPatch, captureDesktopSnapshot,
  desktopPresets, formatDesktopProfileText, formatDesktopSummary, type BehaviorSnapshot,
} from "../../systems/ecosystem/presets";
import s from "./Studio.module.css";
import Presence from "./Presence";
import { useProfileStore } from "../../stores/useProfileStore";
import Growth from "./Growth";
import { useMemoryStore } from "../../stores/useMemoryStore";
import Companion from "./Companion";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { Group, Row, Slider, Toggle } from "./Controls";
import Icon from "./Icon";

const presetIcons = { lively: "sun", gentle: "heart", quiet: "moon" } as const;
type Notice = { message: string; snapshot?: BehaviorSnapshot; expires: number };

function CopyDesktopProfile({ text }: { text: string }) {
  const [status, setStatus] = useState<"writing" | "copied" | "failed">();
  const copiedDesktop = status === "copied";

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
    <button type="button" className={s.copyAudio} aria-label="复制当前桌面互动配置"
      data-copied={copiedDesktop} disabled={status === "writing"} onClick={copy}>
      <Icon name={copiedDesktop ? "check" : "copy"} size={13} />
      {copiedDesktop ? "已复制" : status === "failed" ? "无法复制" : "复制配置"}
    </button>
  );
}

export default function Behavior() {
  const memory = useMemoryStore((s) => s.enabled);
  const settings = useSettingsStore();
  const {
    growthNotes,
    growthInChat,
    frequency,
    roam,
    windowPerch,
    cursorReaction,
    multiPet,
    petsAtHome,
    doubleTap,
    bubbleSeconds,
    sensitivity,
    showName,
    update,
  } = settings;
  const { petName, petAvatar } = useProfileStore();
  const partners = companions(petAvatar, pets);
  const guests = roster(petAvatar, multiPet, petsAtHome);
  const activePreset = activeDesktopPreset(settings);
  const activePetsCount = guests.length + 1;
  const desktopSummary = formatDesktopSummary(settings, activePetsCount);
  const profileText = formatDesktopProfileText(settings, activePetsCount);
  const [notice, setNotice] = useState<Notice>();

  useEffect(() => {
    if (!notice) return;
    const clear = () => setNotice(undefined);
    const timer = window.setTimeout(clear, notice.expires - Date.now());
    // Include edits from other windows, but keep roster and unrelated changes undoable independently.
    const unsubscribe = useSettingsStore.subscribe((next, prev) => {
      if (!shallow(captureDesktopSnapshot(next), captureDesktopSnapshot(prev))) clear();
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [notice]);

  function apply({ multiPet: enabled, ...rest }: BehaviorSnapshot) {
    if (enabled !== multiPet) setMultiPet(enabled, { preserveRoster: true });
    update(rest);
  }

  function selectPreset({ id, title }: typeof desktopPresets[number]) {
    if (activePreset === id) return;
    const snapshot = captureDesktopSnapshot(settings);
    apply(buildDesktopPresetPatch(id));
    setNotice({ message: `已切换为「${title}」`, snapshot, expires: Date.now() + 6000 });
  }

  function undo() {
    if (!notice?.snapshot || Date.now() >= notice.expires) return setNotice(undefined);
    apply(notice.snapshot);
    setNotice({ message: "已恢复原互动设置", expires: Date.now() + 3000 });
  }

  return (
    <>
      <Companion />
      <Growth />
      <Presence />
      <Group title="桌面互动" action={
        <div className={s.presetAction}>
          <span role="status">{notice?.message}</span>
          {notice?.snapshot && (
            <button type="button" className={s.secondary} onClick={undo}>
              <Icon name="reset" size={16} />
              撤销模式
            </button>
          )}
        </div>
      }>
        <div className={s.presets} role="group" aria-label="桌面陪伴模式">
          {desktopPresets.map(preset => (
            <button key={preset.id} type="button" aria-pressed={activePreset === preset.id}
              aria-label={preset.title} aria-describedby={`desktop-${preset.id}`}
              onClick={() => selectPreset(preset)}>
              <strong>
                <Icon name={presetIcons[preset.id]} size={18} />
                {preset.title}
                {activePreset === preset.id && <i><Icon name="check" size={14} /></i>}
              </strong>
              <small id={`desktop-${preset.id}`}>{preset.description}</small>
            </button>
          ))}
        </div>
        <div className={s.audioSummary}>
          <span className={s.desktopSummary}>当前：{desktopSummary}</span>
          <CopyDesktopProfile key={profileText} text={profileText} />
        </div>
        <Toggle
          title="双击摸摸"
          hint={doubleTap ? "单击聊天，双击摸摸，右键打开设置" : "单击立即聊天，也可以点击桌宠下方的爱心"}
          value={doubleTap}
          change={(doubleTap) => update({ doubleTap })}
        />
        <Toggle
          title="自主漫游"
          hint="散步时在桌面走动，指针靠近时停下"
          value={roam}
          change={(roam) => update({ roam })}
        />
        <Toggle
          title="爬上应用窗口"
          hint="靠近窗口顶边时落脚漫步、坐下垂腿，并可跨窗跳跃"
          value={windowPerch}
          change={(windowPerch) => update({ windowPerch })}
        />
        <Toggle
          title="鼠标靠近反应"
          hint="指针靠近时转头张望或轻摇尾巴，专注和睡眠时不打扰"
          value={cursorReaction}
          change={(cursorReaction) => update({ cursorReaction })}
        />
        <Toggle
          title="多宠同屏"
          hint="让其他伙伴一起到桌面上追逐、玩耍和依偎，专注时保持安静"
          value={multiPet}
          change={setMultiPet}
        />
        {multiPet && (
          <div className={s.flock} role="group" aria-label="同伴点选">
            {partners.map(id => {
              const avatar = avatars.find(a => a.id === id)!;
              const active = guests.includes(id);
              return <button key={id} type="button" aria-pressed={active}
                onClick={() => update({ petsAtHome: active ? [...petsAtHome, id] : petsAtHome.filter(p => p !== id) })}>
                <img width="22" height="22" alt="" src={avatar.image} />{avatar.label}
              </button>;
            })}
            <div className={s.flockActions}>
              <span aria-live="polite">已出场 {activePetsCount} / 5</span>
              <button type="button" disabled={guests.length === partners.length}
                onClick={() => update({ petsAtHome: [] })}>全员出场</button>
              <button type="button" disabled={!guests.length}
                onClick={() => update({ petsAtHome: allGuestsHome(petAvatar, pets) })}>暂回小屋</button>
            </div>
          </div>
        )}
        <Row title="自主动作频率" hint="关闭后仍可手动互动">
          <select
            aria-label="自主动作频率"
            value={frequency}
            onChange={(e) => update({ frequency: e.target.value as typeof frequency })}
          >
            <option value="often">活泼</option>
            <option value="normal">适中</option>
            <option value="rare">安静</option>
            <option value="off">关闭</option>
          </select>
        </Row>
        <Toggle
          title="桌面成长小纸条"
          hint="在桌面显示心愿和成长纸条，关闭后仍会收进手账"
          value={growthNotes}
          change={(growthNotes) => update({ growthNotes })}
        />
        <Toggle
          title="聊天时体现性格"
          hint={
            memory ? "向当前模型提供相处阶段、互动偏好、专注与纪念物摘要" : "先在记忆管理中开启「使用记忆」"
          }
          value={growthInChat && memory}
          disabled={!memory}
          change={(growthInChat) => update({ growthInChat })}
        />
        <Slider
          title="情绪敏感度"
          min={0.5}
          max={2}
          step={0.1}
          suffix="×"
          value={sensitivity}
          change={(sensitivity) => update({ sensitivity })}
        />
      </Group>
      <Group title="文字与气泡">
        <Toggle
          title="显示桌宠昵称"
          hint={petName}
          value={showName}
          change={(showName) => update({ showName })}
        />
        <Row title="回复气泡停留时间">
          <select
            aria-label="回复气泡停留时间"
            value={bubbleSeconds}
            onChange={(e) => update({ bubbleSeconds: +e.target.value })}
          >
            <option value={0}>随字数调整</option>
            {[5, 10, 20, 30].map((n) => (
              <option value={n} key={n}>
                {n} 秒
              </option>
            ))}
          </select>
        </Row>
      </Group>
    </>
  );
}
