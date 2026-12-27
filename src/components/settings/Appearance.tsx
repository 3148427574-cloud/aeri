import ConfirmButton from "../ConfirmButton";
import { useCallback, useEffect, useState } from "react";
import { useProfileStore } from "../../stores/useProfileStore";
import { accents, appearance, useSettingsStore } from "../../stores/useSettingsStore";
import { avatars, useAvatar } from "../pet/avatars";
import { PreviewSprite } from "../pet/PetSprite";
import { actions, CLIPS, petId, type Action } from "../../systems/animation/animations";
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
    const { size, opacity, accent, night, update } = useSettingsStore.getState();
    const { petAvatar, updateProfile } = useProfileStore.getState();
    update(appearance);
    updateProfile({ petAvatar: "puppy" });
    setUndo(() => () => {
      update({ size, opacity, accent, night });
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

export default function Appearance() {
  const { size, opacity, accent, night, update } = useSettingsStore();
  const { petAvatar, customPet, updateProfile, petName } = useProfileStore();
  const [jump, setJump] = useState(0);
  const image = useAvatar();
  const custom = petAvatar === "custom" && !!customPet;
  const [action, setAction] = useState<Action>("idle");
  const finish = useCallback(() => setAction("idle"), []);
  const pets = customPet ? [...avatars, { id: "custom", label: "自定义", image: customPet }] : avatars;

  function cycle(step: number) {
    const index = pets.findIndex((p) => p.id === petAvatar);
    updateProfile({ petAvatar: pets[(index + step + pets.length) % pets.length].id });
  }

  function upload(data: string) {
    updateProfile({ customPet: data, petAvatar: "custom" });
  }

  return (
    <>
      <div className={s.scene} data-night={night}>
        <span className={s.live}>
          <i />
          {custom ? (
            "实时预览"
          ) : (
            <select
              aria-label="预览动作"
              value={action}
              onChange={(event) => setAction(event.target.value as Action)}
            >
              {actions.map((id) => (
                <option key={id} value={id}>
                  预览 · {CLIPS[id].label}
                </option>
              ))}
            </select>
          )}
        </span>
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
        <button
          className={s.pet}
          onClick={() => {
            if (!custom) setAction("bounce");
            setJump((v) => v + 1);
          }}
          title="点击跳跃"
          aria-label={"摸摸" + petName}
          style={{
            height: size * 0.44 + "%",
            bottom: Math.min(16, 16 - (size - 120) / 5) + "%",
            opacity: opacity / 100,
          }}
        >
          <div key={petAvatar + jump} data-custom={custom}>
            {(custom || action === "idle") && (
              <svg className={s.heart} viewBox="0 0 13 12" aria-hidden="true">
                <path
                  fill="#d64567"
                  d="M2 1h3v1h1v1h1V2h1V1h3v1h1v1h1v3h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v-1H5v-1H4V9H3V8H2V7H1V6H0V3h1V2h1Z"
                />
                <path
                  fill="#ff6681"
                  d="M2 1h3v1h1v1h1V2h1V1h3v1h1v3h-1v1h-1v1H9v1H8v1H7v1H5V9H4V8H3V7H2V6H1V2h1Z"
                />
                <path fill="#ffced2" d="M2 2h2v1H3v1H2z" />
              </svg>
            )}
            {custom ? (
              <img src={image} alt={petName} draggable={false} data-custom />
            ) : (
              <PreviewSprite
                key={action}
                pet={petId(petAvatar)}
                action={action}
                name={petName}
                onDone={finish}
              />
            )}
          </div>
        </button>
      </div>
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
        <Row title="主题色" icon="palette">
          <div className={s.swatches}>
            {(Object.keys(accents) as (keyof typeof accents)[]).map((key) => {
              const [label, color] = accents[key];
              return (
                <button
                  key={key}
                  style={{ background: color }}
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
      </Group>
    </>
  );
}
