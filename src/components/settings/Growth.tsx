import { useEffect, useState } from "react";
import { useProfileStore } from "../../stores/useProfileStore";
import { usePresenceStore } from "../../stores/usePresenceStore";
import { useConnectionStore, useKeyStatus } from "../../stores/useSettingsStore";
import type { Diary, Entry } from "../../systems/companion/presence";
import {
  exportGrowthJournal,
  filterMoments,
  formatGrowthSummaryText,
  formatMomentLine,
  isCompanionEntry,
  journalFilename,
  recentMoments,
  type MomentFilter,
} from "../../systems/companion/journalExport";
import type { Pet } from "../../systems/animation/animations";
import { useGrowthStore } from "../../stores/useGrowthStore";
import {
  companion,
  kinds,
  labels,
  personality,
  species,
  stages,
  thresholds,
  traits,
  type Growth as GrowthData,
  type Moment,
} from "../../systems/companion/growth";
import { noteText } from "../../systems/companion/notes";
import { avatars } from "../pet/avatars";
import { Wish, Collection } from "./Wish";
import Postcard from "./Postcard";
import Fortune from "./Fortune";
import Icon from "./Icon";
import s from "./Growth.module.css";

function Sprout({ rank }: { rank: number }) {
  return (
    <svg viewBox="0 0 32 32" width="66" height="66" shapeRendering="crispEdges" aria-hidden="true">
      <ellipse cx="16" cy="28" rx="11" ry="2" fill="#915842" opacity=".13" />
      <path fill="#366152" d="M15 20v-5h-5v-1H8v-2H7V8h6v1h2v2h2V9h2V7h6v5h-1v2h-2v1h-5v5z" />
      <path fill="#66b675" d="M15 14h-4v-1H9v-2H8V9h4v1h2v2h1zm2 0v-3h2V9h2V8h3v3h-1v2h-2v1z" />
      <path fill="#bbdf78" d="M9 9h3v1h2v2h-2v-1H9zm11 1V9h3v2h-3z" />
      {rank > 0 && (
        <>
          <path fill="#386044" d="M15 13V5h2v8z" />
          <path fill="#b95566" d="M12 3h3V2h3v1h3v4h-1v2h-2v1h-4V9h-1V7h-1z" />
          <path fill="#ff9487" d="M13 4h2v1h2V3h2v1h1v3h-2v2h-3V8h-1V6h-1z" />
        </>
      )}
      {rank === 2 && (
        <>
          <path fill="#f16d7e" d="M13 1h6v2h3v5h-3v3h-6V9h-3V4h3z" />
          <path fill="#ffb6af" d="M14 2h4v2h3v3h-3v3h-4V8h-3V5h3z" />
          <path fill="#ffed88" d="M14 4h4v4h-4z" />
        </>
      )}
      <path fill="#844444" d="M7 18h18v5h-2v4h-1v2H10v-2H9v-4H7z" />
      <path fill="#df7759" d="M10 20h12v6h-1v2H11v-2h-1z" />
      <path fill="#ffbb85" d="M8 19h16v3H8zM11 23h2v3h-2z" />
      <path fill="#ffe5ab" d="M9 19h7v1H9zm6 5h1v1h1v-1h1v2h-1v1h-1v-1h-1z" />
      <path fill="#f6ad38" d="M4 13h1v2h2v1H5v2H4v-2H2v-1h2zm23-8h1v1h1v1h-1v1h-1V7h-1V6h1z" />
    </svg>
  );
}
function time(at: number) {
  return new Date(at).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
function line(m: Moment | Entry, pet: Pet) {
  return (
    <>
      <time dateTime={new Date(m.at).toISOString()}>{time(m.at)}</time>
      {formatMomentLine(m, pet)}
    </>
  );
}

type JournalProps = { pet: Pet; growth: GrowthData; diary?: Diary };

function CopySummary({ pet, growth, diary }: JournalProps) {
  const keyStatus = useKeyStatus((state) => state.status);
  const blocked = keyStatus === "loading" || keyStatus === "failed";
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
      const { petName } = useProfileStore.getState();
      const { apiKey } = useConnectionStore.getState().config;
      await navigator.clipboard.writeText(formatGrowthSummaryText({ pet, petName, growth, diary, apiKey }));
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button type="button" className={s.copy} aria-label="复制成长手账摘要" data-copied={copied}
      disabled={blocked || status === "writing"} onClick={copy}>
      <Icon name={copied ? "check" : "copy"} size={16} />
      <span>{copied ? "已复制" : status === "failed" ? "无法复制" : "复制摘要"}</span>
    </button>
  );
}

function JournalDownload({ pet, growth, diary }: JournalProps) {
  const keyStatus = useKeyStatus((state) => state.status);
  const [result, setResult] = useState<"idle" | "saved" | "failed">("idle");
  const blocked = keyStatus === "loading" || keyStatus === "failed";
  const saved = result === "saved";

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setResult("idle"), 3000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  function download() {
    if (blocked || saved) return;
    try {
      const { petName, userName } = useProfileStore.getState();
      const { apiKey } = useConnectionStore.getState().config;
      const exportedAt = new Date();
      const content = exportGrowthJournal({ pet, petName, userName, growth, diary, apiKey, exportedAt });
      const link = document.createElement("a");
      link.download = journalFilename(pet, exportedAt);
      const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
      try {
        link.href = url;
        link.click();
        setResult("saved");
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setResult("failed");
    }
  }

  return (
    <>
      <button type="button" className={s.download} title="导出当前伙伴的成长手账 (Markdown)"
        disabled={blocked || saved} onClick={download}>
        <Icon name="download" size={16} /> 导出手账
      </button>
      {keyStatus === "loading" ? (
        <span role="status">正在读取钥匙串，请稍后导出。</span>
      ) : keyStatus === "failed" ? (
        <span role="alert">无法读取钥匙串，恢复访问后再导出手账。</span>
      ) : result === "failed" ? (
        <span role="alert">这次没能导出手账，请再试一次。</span>
      ) : saved && (
        <span role="status"><Icon name="check" size={15} /> 已导出手账</span>
      )}
    </>
  );
}

export default function Growth() {
  const { petAvatar, updateProfile } = useProfileStore();
  const pet = companion(petAvatar);
  const slot = useGrowthStore((state) => pet && state[pet]);
  const [open, setOpen] = useState(false);
  const [momentFilter, setMomentFilter] = useState<MomentFilter>("all");
  const g = slot?.data;
  const presence = usePresenceStore((s) => pet && s.diaries[pet]);
  const diary = presence?.data;
  const recent = recentMoments(g, diary);
  const companionCount = recent.filter(isCompanionEntry).length;
  const interactionCount = recent.length - companionCount;
  const showMomentFilters = (interactionCount > 0 && companionCount > 0) || momentFilter !== "all";
  const visibleRecent = filterMoments(recent, momentFilter);
  const { rank, seed, trait, title } = pet && g ? personality(pet, g) : { rank: 0 };
  const target = thresholds[rank + 1];

  useEffect(() => {
    setMomentFilter("all");
  }, [pet]);
  return (
    <section className={s.book} aria-label="成长手账">
      <div className={s.head}>
        <h2>成长手账</h2>
        <div role="group" aria-label="切换桌宠和手账">
          {avatars.map((a) => (
            <button
              key={a.id}
              aria-label={"切换到" + a.label}
              title={"切换到" + a.label}
              aria-pressed={a.id === pet}
              onClick={() => updateProfile({ petAvatar: a.id })}
            >
              <img src={a.image} alt="" />
            </button>
          ))}
        </div>
      </div>
      {!pet || !g ? (
        <p>自定义形象不记录成长。选一只伙伴，开始写下你们的故事。</p>
      ) : (
        <div className={s.paper}>
          <Wish key={pet} pet={pet} growth={g} openAlbum={() => setOpen(true)} />
          <div className={s.summary}>
            <Sprout rank={rank} />
            <div className={s.detail}>
              <div className={s.name}>
                <strong>{species[pet]}</strong>
                <b>{stages[rank]}</b>
                <span>
                  {rank ? title : seed} · {trait}
                </span>
              </div>
              <div className={s.progress}>
                <span
                  style={{
                    width: (target ? (100 * g.points) / target : 100) + "%",
                  }}
                />
              </div>
              <div className={s.hint}>
                <span>相伴 {g.days} 天</span>
                <span>
                  {target ? (
                    <>
                      {g.points} / {target} 点 · 通往{stages[rank + 1]}
                    </>
                  ) : (
                    <>已达默契 · {g.points} 点</>
                  )}
                </span>
              </div>
            </div>
          </div>
          <button className={s.latest} aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name="memory" size={17} />
            <span>
              {open ? "相处记录" : recent.length ? line(recent[0], pet) : "摸摸我的头，写下第一段回忆吧。"}
            </span>
            <strong>{open ? "收起" : "翻看手账"}</strong>
            <Icon name="right" size={15} />
          </button>
          {open && (
            <div className={s.entries}>
              <div className={s.traits}>
                {traits.map((name, i) => (
                  <div key={name}>
                    {name} <strong>{Math.round(g.scores[i])}</strong>
                    <div>
                      <i style={{ width: g.scores[i] + "%" }} />
                    </div>
                  </div>
                ))}
              </div>
              <details className={s.help}>
                <summary>性格和成长点如何变化？</summary>
                <p>
                  摸摸和聊天会更黏人，逗玩和叫醒会更活泼，哄到自然醒会更慵懒。同类互动每 30 秒最多增加 1
                  点，达到 6 点熟稔，24 点默契。
                </p>
              </details>
              <div className={s.counts}>
                {kinds.map((k) => (
                  <span key={k}>
                    {labels[k]} <b>{g.counts[k]}</b>
                  </span>
                ))}
                {!!diary?.sessions && (
                  <span>
                    专注 <b>{diary.sessions}</b> 次 · {diary.minutes} 分钟
                  </span>
                )}
              </div>
              <Collection pet={pet} growth={g} />
              <div className={s.prints}>
                <Postcard pet={pet} growth={g} diary={diary} />
                <Fortune pet={pet} />
                <CopySummary key={`summary-${pet}`} pet={pet} growth={g} diary={diary} />
                <JournalDownload key={pet} pet={pet} growth={g} diary={diary} />
              </div>
              {!!g.notes?.length && (
                <>
                  <h3>成长小纸条 · {g.notes.length}</h3>
                  <div className={s.letters}>
                    {g.notes.map((n) => (
                      <article key={n.at}>
                        <header>
                          <b>{n.reason}</b>
                          <time dateTime={new Date(n.at).toISOString()}>{time(n.at)}</time>
                        </header>
                        {noteText(pet, n)}
                      </article>
                    ))}
                  </div>
                </>
              )}
              {recent.length > 0 && (
                <>
                  <div className={s.momentsHead}>
                    <h3>最近的互动</h3>
                    {showMomentFilters && (
                      <div className={s.momentFilters} role="group" aria-label="筛选互动记录">
                        {(
                          [
                            ["all", "全部", recent.length],
                            ["interaction", "日常互动", interactionCount],
                            ["companion", "专注与健康", companionCount],
                          ] as const
                        ).map(([key, label, count]) => (
                          <button
                            key={key}
                            type="button"
                            aria-pressed={momentFilter === key}
                            onClick={() => setMomentFilter(key)}
                          >
                            {label} {count}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <ol>
                    {visibleRecent.map((m, i) => (
                      <li key={`${m.kind}-${m.at}-${i}`}>{line(m, pet)}</li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
          {presence?.error && <p role="alert">陪伴记录暂时无法保存，原有手账仍保留。</p>}
          {slot.error && <p role="alert">本机存档无法读写，新的互动暂时只保存在这个窗口中。</p>}
        </div>
      )}
    </section>
  );
}
