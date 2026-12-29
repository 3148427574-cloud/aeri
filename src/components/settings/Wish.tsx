import { needsRest } from "../../systems/emotion/engine";
import { useState } from "react";
import type { Pet } from "../../systems/animation/animations";
import type { Growth } from "../../systems/companion/growth";
import { dailyWish, keepsakes, wishText } from "../../systems/companion/wishes";
import { requestInteraction } from "../../tauri/companion";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { readLayout, moveItem, originalLayout } from "../../systems/companion/room";
import { usePetStore } from "../../stores/usePetStore";
import Keepsake from "../pet/Keepsake";
import { useLocalDay } from "../pet/useLocalDay";
import Icon from "./Icon";
import s from "./Wish.module.css";

type Props = { pet: Pet; growth: Growth };

export function Wish({ pet, growth, openAlbum }: Props & { openAlbum: () => void }) {
  const day = useLocalDay();
  const wish = dailyWish(pet, growth, day);
  const done = wish.completedAt !== undefined;
  const { indoors, layouts, update } = useSettingsStore();
  const stored = readLayout(layouts?.[pet])[wish.reward] === -1;
  function findGift() {
    if (stored) openAlbum();
    else if (!indoors) update({ indoors: true });
    // The target may not mount until the scene or journal opens. Focus only
    // the original companion's gift, never a different pet's first item.
    const id = (stored ? "placement" : "keepsake") + "-" + pet + "-" + wish.reward;
    requestAnimationFrame(() => {
      const target = document.getElementById(id);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center", inline: "nearest" });
    });
  }
  const state = usePetStore((p) => p.currentState);
  const tired = usePetStore((p) => needsRest(p.emotion.energy));
  const [error, setError] = useState(false);
  if (!done && day < wish.day) {
    return (
      <div className={s.row} role="group" aria-label="今日小心愿">
        <div className={s.words} role="status">
          <b>今日小心愿</b>
          <div>本机日期早于手账记录，日期同步后就能继续完成心愿。</div>
        </div>
      </div>
    );
  }
  const gesture = wish.activity === "chat" ? "pat" : wish.activity;
  const resting = state === "SLEEPING";
  const needRest = tired && gesture === "play";
  const busy = state !== "IDLE";
  const name = keepsakes[pet][wish.reward];
  let text = wishText(pet, wish);
  if (done) text = "送你「" + name + "」，谢谢你陪我！";
  else if (error) text = "暂时联系不上桌宠，请重试。";
  else if (resting) text = "嘘，等我睡醒再来吧。";
  else if (needRest) text = "先让我睡一会儿，醒来再玩吧。";

  const actions = { chat: "摸摸回应", sleep: "哄睡 10 秒", play: "陪它玩", pat: "摸摸它" };
  const label = resting ? "睡梦中" : busy ? "稍等一下" : needRest ? "先哄睡" : actions[wish.activity];
  async function respond() {
    setError(false);
    try {
      await requestInteraction(needRest ? "sleep" : gesture);
    } catch {
      setError(true);
    }
  }
  return (
    <div className={s.row} data-done={done} role="group" aria-label="今日小心愿">
      <div className={s.tile}>
        <Keepsake pet={pet} index={wish.reward} />
      </div>
      <div className={s.words} role="status">
        <div>
          <b>{done ? "心愿达成" : "今日小心愿"}</b>
          <span>{done ? "已收藏 × " + wish.counts[wish.reward] : "神秘纪念物"}</span>
        </div>
        <div>{text}</div>
      </div>
      {done ? (
        <button
          type="button"
          className={s.seal}
          onClick={findGift}
          title={stored ? "选择「" + name + "」的摆放位置" : "在小屋中找到「" + name + "」"}
        >
          <Icon name={stored ? "memory" : "home"} size={15} />
          {stored ? "摆放礼物" : indoors ? "找礼物" : "去小屋"}
        </button>
      ) : (
        <button onClick={respond} disabled={busy}>
          {label}
        </button>
      )}
    </div>
  );
}

export function Collection({ pet, growth }: Props) {
  const counts = growth.wish?.counts ?? [0, 0, 0];
  const { layouts, update } = useSettingsStore();
  const layout = readLayout(layouts?.[pet]);
  const custom = layout.some((slot, i) => slot !== i);
  return (
    <section aria-label="像素纪念物" className={s.album}>
      <h3>
        像素纪念物 <span>{counts.filter(Boolean).length} / 3</span>
      </h3>
      <div className={s.shelf}>
        {keepsakes[pet].map((name, i) => (
          <div key={name} data-locked={!counts[i]}>
            <Keepsake pet={pet} index={i} size={40} />
            <div>
              <strong>{name}</strong>
              <small>{counts[i] ? "已收藏 × " + counts[i] : "待收集"}</small>
              {counts[i] > 0 && (
                <select
                  id={"placement-" + pet + "-" + i}
                  aria-label={name + "的摆放位置"}
                  value={layout[i]}
                  onChange={(e) =>
                    update({
                      layouts: { ...layouts, [pet]: moveItem(layout, counts, i, Number(e.target.value)) },
                    })
                  }
                >
                  <option value={0}>墙架</option>
                  <option value={1}>垫旁</option>
                  <option value={2}>矮柜</option>
                  <option value={-1}>收起</option>
                </select>
              )}
            </div>
          </div>
        ))}
      </div>
      {counts.some(Boolean) && (
        <div className={s.arrange}>
          <span>选位置来布置小屋，放在同一处的物件会换位。</span>
          {custom && (
            <button onClick={() => update({ layouts: { ...layouts, [pet]: originalLayout } })}>
              恢复摆放
            </button>
          )}
        </div>
      )}
    </section>
  );
}
