import { useProfileStore } from "../../stores/useProfileStore";
import { usePetStore } from "../../stores/usePetStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useAvatar } from "../pet/avatars";
import { Group, Row, Slider, Toggle } from "./Controls";
import s from "./Studio.module.css";

export default function Behavior() {
  const { frequency, roam, bubbleSeconds, sensitivity, showName, update } = useSettingsStore();
  const { petName } = useProfileStore();
  const emotion = usePetStore((p) => p.emotion);
  const image = useAvatar();
  return (
    <>
      <div className={s.banner}>
        <img src={image} alt={petName} />
        {(
          [
            ["快乐", emotion.joy],
            ["活力", emotion.energy],
            ["好感", emotion.affection],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{Math.round(value * 100)}%</strong>
          </div>
        ))}
      </div>
      <Group title="桌面互动">
        <Toggle
          title="自主漫游"
          hint="散步和蹦跳时，让桌宠在屏幕上移动"
          value={roam}
          change={(roam) => update({ roam })}
        />
        <Row title="自主动作频率">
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
