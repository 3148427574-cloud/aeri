import { useEffect, useRef, useState } from "react";
import { useDecorStore, useFamilyJournals } from "../../stores/useDecorStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { accessories } from "../../systems/companion/accessories";
import {
  buildFamilyMilestones, buildFamilyPassport, buildKeepsakeAlbum, filterFamilyMilestones,
  filterKeepsakeAlbum, formatFamilyPassportText, type KeepsakeFilter, type MilestoneFilter,
} from "../../systems/companion/passport";
import { keepsakes } from "../../systems/companion/wishes";
import { avatars } from "../pet/avatars";
import Keepsake from "../pet/Keepsake";
import FamilyPortrait from "./FamilyPortrait";
import Icon from "./Icon";
import s from "./FamilyPassport.module.css";
import studio from "./Studio.module.css";

const albumId = "family-keepsake-album";
const albumTitle = "全员像素纪念物图鉴";

export default function FamilyPassport() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { petAvatar, updateProfile } = useProfileStore();
  const decor = useDecorStore((state) => state.data);
  const journals = useFamilyJournals();
  const passport = buildFamilyPassport({ activeAvatar: petAvatar, ...journals, decor });
  const { members, totals } = passport;
  const collected = totals.totalKeepsakes;
  const total = members.length * 3;

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyPassport() {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(formatFamilyPassportText(passport));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function toggleAlbum() {
    setOpen(!open);
    if (!open) requestAnimationFrame(() => {
      trigger.current?.focus({ preventScroll: true });
      trigger.current?.scrollIntoView({ block: "start" });
    });
  }
  return (
    <section className={s.passport} aria-label="五宠陪伴总览">
      <div className={studio.sectionHead}>
        <h2>五宠陪伴总览</h2>
        <div className={s.passportTools}>
          <button
            type="button"
            className={studio.secondary + " " + s.copyPassport}
            aria-label="复制五宠陪伴档案"
            data-copied={copied}
            onClick={copyPassport}
          >
            <Icon name={copied ? "check" : "copy"} size={15} />
            <span role="status">{copied ? "已复制" : "复制档案"}</span>
          </button>
          <FamilyPortrait data={passport} />
        </div>
      </div>
      <dl className={s.totals}>
        <div><dt>累计成长点</dt><dd>{totals.totalPoints}</dd></div>
        <div><dt>累计专注</dt><dd>{totals.totalFocusMinutes} <small>分钟</small></dd></div>
        <div className={s.albumTotal}>
          <dt>
            <button type="button" aria-expanded={open} aria-controls={albumId} onClick={toggleAlbum}>
              像素纪念物
            </button>
          </dt>
          <dd>{collected} <small>/ {total}</small></dd>
        </div>
        <div><dt>可用暖星</dt><dd>{totals.availableStars}</dd></div>
      </dl>
      <div className={s.family}>
        {members.map(({ pet, species, stageLabel, persona, days, keepsakesCount, wearing, active }) => (
          <article key={pet} aria-label={species} className={s.member} data-active={active}>
            <div className={s.identity}>
              <img src={avatars.find((a) => a.id === pet)!.image} alt="" />
              <div>
                <strong>{species}</strong><span>{stageLabel}</span>
                <div>{persona}</div>
              </div>
            </div>
            <div className={s.detail}>
              <span>相伴 {days} 天</span>
              {wearing && <span title="正在穿戴">{accessories[wearing].name}</span>}
            </div>
            <div className={s.footer}>
              <div className={s.collection} role="group" aria-label={`纪念物 ${keepsakesCount}/3`}>
                {keepsakes[pet].map((name, i) =>
                  journals.growths[pet].data.wish?.counts[i] ? (
                    <span key={name} title={name}><Keepsake pet={pet} index={i} size={16} /></span>
                  ) : <i key={name} aria-hidden="true" />,
                )}
                {keepsakesCount}/3
              </div>
              <button
                type="button"
                aria-pressed={active}
                aria-disabled={active}
                onClick={() => !active && updateProfile({ petAvatar: pet })}
              >
                {active ? "当前陪伴中" : "换它陪伴"}
              </button>
            </div>
          </article>
        ))}
      </div>
      <FamilyMilestones totals={totals} />
      <div className={s.album}>
        <button
          className={s.albumToggle}
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-controls={albumId}
          onClick={toggleAlbum}
        >
          <Icon name="memory" size={19} />
          <strong>{albumTitle}</strong>
          <span className={s.badge}>已收集 {collected} / {total}</span>
          {collected === total && <span className={s.complete}>全图鉴达成</span>}
          <Icon name="right" size={16} />
        </button>
        <div
          className={s.progress}
          role="progressbar"
          aria-label="纪念物收集进度"
          aria-valuenow={collected}
          aria-valuemax={total}
        >
          <div style={{ width: `${collected / total * 100}%` }} />
        </div>
        <section id={albumId} aria-label={albumTitle} hidden={!open}>
          {open && <KeepsakeAlbum growths={journals.growths} />}
        </section>
      </div>
    </section>
  );
}

function FamilyMilestones({ totals }: Pick<ReturnType<typeof buildFamilyPassport>, "totals">) {
  const [filter, setFilter] = useState<MilestoneFilter>("all");
  const { items, unlockedCount, totalCount } = buildFamilyMilestones(totals);
  const pendingCount = totalCount - unlockedCount;
  const visible = filterFamilyMilestones(items, filter);
  const filters = [
    ["all", "全部", totalCount],
    ["unlocked", "已达成", unlockedCount],
    ["pending", "进行中", pendingCount],
  ] as const;
  return (
    <section className={s.milestones} aria-label="陪伴里程碑">
      <div className={s.milestoneHead}>
        <h3>陪伴里程碑</h3>
        <span className={unlockedCount === totalCount ? s.complete : s.badge}>
          {unlockedCount} / {totalCount} 已达成
        </span>
        <div className={s.filters} role="tablist" aria-label="筛选陪伴里程碑">
          {filters.map(([key, label, count]) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}>
              {label} ({count})
            </button>
          ))}
        </div>
      </div>
      {visible.length > 0 ? (
        <ul className={s.milestoneList}>
          {visible.map(({ id, title, current, target, unit, unlocked }) => (
            <li key={id} data-unlocked={unlocked}>
              <strong>{title}</strong>
              {unlocked ? (
                <span className={s.earned}><Icon name="check" size={14} />已达成</span>
              ) : (
                <>
                  <span>{Math.min(current, target)} / {target} {unit}</span>
                  <div className={s.track} role="progressbar" aria-label={title} aria-valuenow={current} aria-valuemax={target}>
                    <div style={{ width: `${current / target * 100}%` }} />
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className={s.empty} role="status">
          {filter === "unlocked"
            ? "还没有达成陪伴里程碑，继续和伙伴互动就会点亮第一枚徽章。"
            : `全部 ${totalCount} 枚陪伴里程碑都已达成，真棒！`}
        </div>
      )}
    </section>
  );
}

function KeepsakeAlbum({ growths }: Pick<ReturnType<typeof useFamilyJournals>, "growths">) {
  const [filter, setFilter] = useState<KeepsakeFilter>("all");
  const { petAvatar, updateProfile } = useProfileStore();
  const layouts = useSettingsStore((state) => state.layouts);
  const album = buildKeepsakeAlbum({ growths, layouts, activeAvatar: petAvatar });
  const groups = filterKeepsakeAlbum(album.groups, filter);
  const filters = [
    ["all", "全部", album.total],
    ["collected", "已收集", album.collected],
    ["locked", "待收集", album.locked],
  ] as const;
  return (
    <>
      <div className={s.albumTools}>
        <span>共获赠 {album.totalEarned} 次 · {album.completePets} / {album.groups.length} 只伙伴已集齐</span>
        <div className={s.filters} role="group" aria-label="纪念物筛选">
          {filters.map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label} ({count})
            </button>
          ))}
        </div>
      </div>
      {groups.map(({ pet, species, active, collected, items }) => (
        <div key={pet} role="group" aria-label={species} className={s.albumGroup}>
          <div className={s.groupHead}>
            <img src={avatars.find((a) => a.id === pet)!.image} alt="" />
            <strong>{species}</strong>
            <span className={s.badge}>{collected}/3</span>
            {collected === 3 ? <span className={s.complete}>已集齐</span> : (
              <a href="#paw" onClick={() => !active && updateProfile({ petAvatar: pet })}>
                {active ? "去完成今日心愿 →" : "换它去许愿 →"}
              </a>
            )}
          </div>
          <div className={s.shelf}>
            {items.map(({ index, name, count, unlocked, placementLabel }) => (
              <div key={index} className={s.gift} data-locked={!unlocked}>
                <Keepsake pet={pet} index={index} size={32} />
                <strong>{name} {unlocked && <span>×{count}</span>}</strong>
                <span>{placementLabel}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
      {!groups.length && (
        <div className={s.empty} role="status">
          {filter === "collected" ? (
            <>还没有收到像素纪念物，去「互动行为」完成今日小心愿就能点亮第一件啦。 <a href="#paw">前往互动行为</a></>
          ) : "五只伙伴的 15 件像素纪念物已全部集齐！"}
        </div>
      )}
    </>
  );
}
