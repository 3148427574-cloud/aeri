import { playSfx } from "../../stores/useAudioStore";
import { useRoomVisit } from "./useRoomVisit";
import { useDecorator, Workshop } from "./Decor";
import { formatAppearanceProfileText, formatAppearanceSummary } from "../../systems/companion/appearanceSummary";
import { companion } from "../../systems/companion/growth";
import { Scenery } from "./Room";
import RoomSnapshot from "./RoomSnapshot";
import ConfirmButton from "../ConfirmButton";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { useProfileStore } from "../../stores/useProfileStore";
import { accents, appearance, useSettingsStore } from "../../stores/useSettingsStore";
import { avatars, useAvatar } from "../pet/avatars";
import { PreviewSprite } from "../pet/PetSprite";
import { actions, CLIPS, petId, pickRandomAction, quickActions, type Action } from "../../systems/animation/animations";
import { Group, Row, Slider, Upload } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";

export function ResetAppearance() {
  const [undo, setUndo] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (!undo) return;
    const clear = () => setUndo(null);
    const timer = window.setTimeout(clear, 6000);
    const stopAppearance = useSettingsStore.subscribe(clear);
    const stopAvatar = useProfileStore.subscribe(clear);
    return () => {
      clearTimeout(timer);
      stopAppearance();
      stopAvatar();
    };
  }, [undo]);
  function reset() {
    const { size, opacity, accent, night, autoDayNight, indoors, dayLamp, nightLamp, update } = useSettingsStore.getState();
    const { petAvatar, updateProfile } = useProfileStore.getState();
    update(appearance);
    updateProfile({ petAvatar: "puppy" });
    setUndo(() => () => {
      update({ size, opacity, accent, night, autoDayNight, indoors, dayLamp, nightLamp });
      updateProfile({ petAvatar });
    });
  }
  return (
    <button
      className={s.secondary}
      onClick={() => {
        if (undo) {
          undo();
          setUndo(null);
        } else reset();
      }}
    >
      <Icon name="reset" size={16} />
      {undo ? "撤销恢复" : "恢复默认"}
    </button>
  );
}

function CopyAppearanceProfile({ text }: { text: string }) {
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
      if (!navigator.clipboard?.writeText) throw new Error("unavailable");
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button
      type="button"
      className={s.copyAudio}
      aria-label="复制当前外观配置"
      data-copied={copied}
      disabled={status === "writing"}
      onClick={copy}
    >
      <Icon name={copied ? "check" : "copy"} size={13} />
      {copied ? "已复制" : status === "failed" ? "无法复制" : "复制外观"}
    </button>
  );
}

export default function Appearance() {
  const { size, opacity, accent, night, indoors, update } = useSettingsStore();
  const { petAvatar, customPet, updateProfile, petName } = useProfileStore();
  const [jump, setJump] = useState(0);
  const image = useAvatar();
  const custom = petAvatar === "custom" && !!customPet;
  const [action, setAction] = useState<Action>("idle");
  const [poseRun, setPoseRun] = useState(0);
  // Switching through a custom image unmounts the preview before onDone runs.
  // Clear its pending action before painting the next companion.
  useLayoutEffect(() => setAction("idle"), [petAvatar]);
  const pet = companion(petAvatar);
  const [editing, setEditing] = useState(false);
  const trip = useRoomVisit(petAvatar, indoors && action === "idle" && !editing);
  const activeAction = trip.action ?? action;
  const editor = useDecorator(pet, indoors, trip.stage, editing, setEditing);
  useLayoutEffect(() => {
    if (editing) setAction("idle");
  }, [editing]);
  const finish = useCallback(() => setAction("idle"), []);
  const pets = customPet ? [...avatars, { id: "custom", label: "自定义", image: customPet }] : avatars;
  const appearanceInput = { petAvatar, indoors, night, accentLabel: accents[accent][0], size, opacity };
  const appearanceSummary = formatAppearanceSummary(appearanceInput);
  const appearanceText = formatAppearanceProfileText(appearanceInput);

  function playPose(next: Action) {
    setAction(next);
    setPoseRun((n) => n + 1);
  }

  function cycle(step: number) {
    const index = pets.findIndex((p) => p.id === petAvatar);
    updateProfile({ petAvatar: pets[(index + step + pets.length) % pets.length].id });
  }

  function upload(data: string) {
    updateProfile({ customPet: data, petAvatar: "custom" });
  }

  return (
    <>
      <div
        ref={trip.stage}
        className={s.scene}
        data-night={night}
        data-indoors={indoors}
        onKeyDown={(e) => {
          if (editor.active || e.metaKey || e.ctrlKey || e.altKey) return;
          const target = e.target as HTMLElement | null;
          if (target?.matches("input, select, textarea")) return;
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            cycle(-1);
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            cycle(1);
          }
        }}
      >
        <Scenery
          visible={trip.visible}
          onVisit={trip.onVisit}
          onFurniture={trip.onFurniture}
          editor={editor.active ? editor : undefined}
        />
        {!editor.active && (
          <>
            <span className={s.live}>
              <i />
              {custom ? (
                "实时预览"
              ) : (
                <select
                  aria-label="预览动作"
                  value={action}
                  onChange={(event) => playPose(event.target.value as Action)}
                >
                  {actions.map((id) => (
                    <option key={id} value={id}>
                      预览 · {CLIPS[id].label}
                    </option>
                  ))}
                </select>
              )}
            </span>
            {indoors && pet && <RoomSnapshot key={pet} pet={pet} />}
            <button
              className={s.day}
              onClick={() => update({ night: !night })}
              title={night ? "切换到白天" : "切换到夜晚"}
            >
              <Icon name={night ? "moon" : "sun"} size={18} />
            </button>
            <button className={s.prev} onClick={() => cycle(-1)} aria-label="上一个形象">
              <Icon name="left" />
            </button>
            <button className={s.next} onClick={() => cycle(1)} aria-label="下一个形象">
              <Icon name="right" />
            </button>
          </>
        )}
        <button
          disabled={editor.active}
          ref={trip.actor}
          className={s.pet}
          onClick={() => {
            if (!custom) setAction("bounce");
            if (activeAction !== "sleep") playSfx("play");
            setJump((v) => v + 1);
          }}
          title="点击跳跃"
          aria-label={"预览" + petName + "跳跃"}
          style={{
            height: size * 0.44 - Math.max(0, size - 120) * 0.1 + "%",
            bottom: Math.min(16, 16 - (size - 120) / 5) + "%",
            opacity: opacity / 100,
            ...trip.style,
          }}
        >
          <div key={petAvatar + jump} data-custom={custom}>
            {custom ? (
              <img src={image} alt={petName} draggable={false} data-custom />
            ) : (
              <PreviewSprite
                preview={editor.active ? editor.trial : undefined}
                visible={trip.visible}
                key={trip.key ?? `${action}-${poseRun}`}
                pet={petId(petAvatar)}
                action={activeAction}
                name={petName}
                onDone={trip.action ? undefined : finish}
              />
            )}
          </div>
        </button>
      </div>
      {!custom && !editor.active && (
        <div className={s.poseBar} role="group" aria-label="快速点播动作">
          {quickActions.map((id) => (
            <button key={id} aria-pressed={activeAction === id} onClick={() => playPose(id)}>
              {CLIPS[id].label}
            </button>
          ))}
          <button className={s.randomPose} onClick={() => playPose(pickRandomAction(activeAction))}>
            <Icon name="swap" size={15} />
            随机动作
          </button>
        </div>
      )}
      {pet && indoors && <Workshop key={pet} pet={pet} editor={editor} />}
      <section>
        <div className={s.sectionHead}>
          <h2>宠物形象</h2>
          {customPet && (
            <div className={s.inline}>
              <Upload label="更换图片" change={upload} className={s.link}>
                更换图片
              </Upload>
              <ConfirmButton
                className={s.link}
                question="从本机移除这张自定义形象？"
                confirm="移除"
                onConfirm={() =>
                  updateProfile({ customPet: "", petAvatar: petAvatar === "custom" ? "puppy" : petAvatar })
                }
              >
                移除图片
              </ConfirmButton>
            </div>
          )}
        </div>
        <div className={s.pets}>
          {pets.map(({ id, label, image }) => (
            <button
              key={id}
              className={s.choice}
              aria-pressed={petAvatar === id}
              onClick={() => updateProfile({ petAvatar: id })}
            >
              {petAvatar === id && (
                <i>
                  <Icon name="check" size={13} />
                </i>
              )}
              <img src={image} alt="" draggable={false} data-custom={id === "custom"} />
              {label}
            </button>
          ))}
          {!customPet && (
            <Upload label="上传形象" className={s.upload} change={upload}>
              <span>
                <Icon name="plus" size={25} />
              </span>
              自定义
            </Upload>
          )}
        </div>
      </section>
      <Group title="显示设置">
        <Slider
          icon="size"
          title="桌宠大小"
          min={50}
          max={150}
          step={5}
          value={size}
          change={(size) => update({ size })}
        />
        <Slider
          icon="opacity"
          title="不透明度"
          min={20}
          max={100}
          step={5}
          value={opacity}
          change={(opacity) => update({ opacity })}
        />
        <Row title="主题色" icon="palette" hint={"当前：" + accents[accent][0]}>
          <div className={s.swatches} role="group" aria-label="选择主题色">
            {(Object.keys(accents) as (keyof typeof accents)[]).map((key) => {
              const [label, color] = accents[key];
              return (
                <button
                  key={key}
                  style={{ background: color }}
                  aria-label={label}
                  aria-pressed={accent === key}
                  title={label}
                  onClick={() => update({ accent: key })}
                >
                  {accent === key && <Icon name="check" size={16} />}
                </button>
              );
            })}
          </div>
        </Row>
        <div className={s.audioSummary}>
          <span className={s.desktopSummary}>当前外观：{appearanceSummary}</span>
          <CopyAppearanceProfile key={appearanceText} text={appearanceText} />
        </div>
      </Group>
    </>
  );
}
