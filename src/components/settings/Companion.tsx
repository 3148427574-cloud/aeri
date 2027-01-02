import { energyPercent, formatMoodSnapshot, moodWhisper, needsRest } from "../../systems/emotion/engine";
import { useRoomVisit } from "./useRoomVisit";
import { Scenery } from "./Room";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useEffect, useState } from "react";
import { useProfileStore } from "../../stores/useProfileStore";
import { usePetStore } from "../../stores/usePetStore";
import { CLIPS, petId } from "../../systems/animation/animations";
import { canInteract, type Gesture } from "../../systems/companion/interaction";
import { requestInteraction } from "../../tauri/companion";
import CompanionIcon from "../pet/CompanionIcon";
import { avatars } from "../pet/avatars";
import { PreviewSprite } from "../pet/PetSprite";
import { useToyPlay } from "../pet/ToyOverlay";
import { usePresenceStore } from "../../stores/usePresenceStore";
import { companion } from "../../systems/companion/growth";
import { canTossToy } from "../../systems/companion/toy";
import Icon from "./Icon";
import s from "./Studio.module.css";

const labels = { pat: "摸摸", play: "逗玩", sleep: "哄睡", wake: "叫醒" };
const meters = [
  ["joy", "快乐", "#ed8392"],
  ["energy", "活力", "#efa547"],
  ["affection", "好感", "#9478ed"],
] as const;

export default function Companion() {
  const { petAvatar, customPet, petName, updateProfile } = useProfileStore();
  const indoors = useSettingsStore((s) => s.indoors);
  const action = usePetStore((p) => p.currentClipName);
  const state = usePetStore((p) => p.currentState);
  const trip = useRoomVisit(petAvatar, indoors && state === "IDLE" && action === "idle");
  const play = useToyPlay(trip.visible, trip.actor);
  const focus = usePresenceStore(s => !!s.focus);
  const emotion = usePetStore((p) => p.emotion);
  const ready = canTossToy({ pet: companion(petAvatar), state, energy: emotion.energy, focus });
  const count = usePetStore((p) => p.interactionId);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setCopied(false);
  }, [petAvatar]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const sleeping = state === "SLEEPING";
  const busy = !canInteract(state);
  const tired = needsRest(emotion.energy);
  const whisper = moodWhisper(emotion, { sleeping, focus });
  // A room nap is only a preview. Keep the real care prompt visible until
  // the user tucks the pet in or it has enough energy to play again.
  const preview = trip.action === "sleep" ? "打盹预览" : trip.action ? CLIPS[trip.action].label : "陪伴中";
  const status =
    state === "DRAGGED"
      ? "移动中"
      : play || action !== "idle"
        ? CLIPS[play?.action ?? action].label
        : tired
          ? "累啦，先哄睡"
          : preview;
  const buttons: Gesture[] = ["pat", "play", sleeping ? "wake" : "sleep"];
  async function touch(gesture: Gesture, target?: { x: number; y: number }) {
    setError(false);
    try {
      await requestInteraction(gesture, target);
    } catch {
      setError(true);
    }
  }
  async function copyMood() {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(formatMoodSnapshot(petName, emotion, status, whisper));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <section className={s.companion} data-indoors={indoors} aria-label="和桌宠互动">
      <div ref={trip.stage} className={s.garden} onClick={(event) => {
        if (!ready || (event.target as Element).closest("button")) return;
        const box = event.currentTarget.getBoundingClientRect();
        void touch("play", { x: event.clientX - box.left, y: event.clientY - box.top });
      }}>
        <Scenery compact visible={trip.visible} onVisit={trip.onVisit} onFurniture={trip.onFurniture} />
        <button
          ref={trip.actor}
          className={s.friend}
          style={trip.style}
          onClick={() => touch(sleeping ? "wake" : "pat")}
          aria-label={(sleeping ? "叫醒" : "摸摸") + petName}
          disabled={busy}
          title={sleeping ? "叫醒" : "摸摸"}
        >
          {petAvatar === "custom" && customPet ? (
            <img src={customPet} alt={petName} draggable={false} />
          ) : (
            <PreviewSprite
              visible={trip.visible}
              key={play ? petAvatar + play.action + count : trip.key ?? petAvatar + action + count}
              pet={petId(petAvatar)}
              action={play?.action ?? trip.action ?? action}
              name={petName}
            />
          )}
        </button>
        {play?.overlay}
      </div>
      <div className={s.companionInfo}>
        <div className={s.petTitle}>
          <h2>{petName}</h2>
          <span role="status">{status}</span>
          <button
            type="button"
            className={s.copyMood}
            aria-label="复制当前心情"
            data-copied={copied}
            onClick={copyMood}
          >
            <Icon name={copied ? "check" : "copy"} size={13} />
            {copied ? "已复制" : "复制心情"}
          </button>
        </div>
        <div className={s.meters}>
          {meters.map(([key, label, color]) => {
            const value = key === "energy" ? energyPercent(emotion.energy) : Math.round(emotion[key] * 100);
            return (
              <div key={key}>
                <div>
                  <span>{label}</span>
                  <b>{value}%</b>
                </div>
                <div
                  role="meter"
                  aria-label={label}
                  aria-valuenow={value}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <i style={{ width: value + "%", backgroundColor: color }} />
                </div>
              </div>
            );
          })}
        </div>
        <p className={s.moodWhisper}>{whisper}</p>
        <div className={s.reactions}>
          {buttons.map((gesture) => (
            <button
              key={gesture}
              title={gesture === "play" && tired && !sleeping ? "活力不足 25%，先哄睡再玩吧" : undefined}
              disabled={busy || (sleeping && gesture !== "wake")}
              onClick={() => touch(gesture)}
            >
              <CompanionIcon gesture={gesture} />
              {labels[gesture]}
            </button>
          ))}
        </div>
        {error && <small role="alert">没有连接到桌宠，请重新打开 Aeri。</small>}
      </div>
      <div className={s.companionSwitch} role="group" aria-label="快捷切换互动伙伴">
        <span>换只互动</span>
        {avatars.map((item) => (
          <button
            key={item.id}
            type="button"
            data-pet={item.id}
            aria-pressed={petAvatar === item.id}
            onClick={() => petAvatar !== item.id && updateProfile({ petAvatar: item.id })}
          >
            <img src={item.image} alt="" draggable={false} />
            {item.label}
          </button>
        ))}
      </div>
    </section>
  );
}
