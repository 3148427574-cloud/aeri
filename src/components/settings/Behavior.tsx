import { avatars } from "../pet/avatars";
import { pets } from "../../systems/animation/animations";
import { companions, roster } from "../../systems/ecosystem/flock";
import s from "./Studio.module.css";
import Presence from "./Presence";
import { useProfileStore } from "../../stores/useProfileStore";
import Growth from "./Growth";
import { useMemoryStore } from "../../stores/useMemoryStore";
import Companion from "./Companion";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { Group, Row, Slider, Toggle } from "./Controls";

export default function Behavior() {
  const memory = useMemoryStore((s) => s.enabled);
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
  } = useSettingsStore();
  const { petName, petAvatar } = useProfileStore();
  const guests = roster(petAvatar, multiPet, petsAtHome);
  return (
    <>
      <Companion />
      <Growth />
      <Presence />
      <Group title="桌面互动">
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
          change={(enabled) => update({ multiPet: enabled,
            petsAtHome: enabled && !roster(petAvatar, true, petsAtHome).length ? [] : petsAtHome })}
        />
        {multiPet && (
          <div className={s.flock} role="group" aria-label="同伴点选">
            {companions(petAvatar, pets).map(id => {
              const avatar = avatars.find(a => a.id === id)!;
              const active = guests.includes(id);
              return <button key={id} type="button" aria-pressed={active}
                onClick={() => update({ petsAtHome: active ? [...petsAtHome, id] : petsAtHome.filter(p => p !== id) })}>
                <img width="22" height="22" alt="" src={avatar.image} />{avatar.label}
              </button>;
            })}
            <span aria-live="polite">已出场 {guests.length + 1} / 5</span>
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
            memory ? "向模型提供当前伙伴的性格与相处阶段，手账内容留在本机" : "先在记忆管理中开启「使用记忆」"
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
