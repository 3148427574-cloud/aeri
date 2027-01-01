import { useChatBusy } from "../../tauri/motion";
import { dueReminder, useWaterStore } from "../../stores/useWaterStore";
import { allowHealth, reminders, type Health } from "../../systems/water/journal";
import { requestInteraction } from "../../tauri/companion";
import { useCallback, useEffect, useRef, useState } from "react";
import { useChatStore } from "../../stores/useChatStore";
import { useGrowthStore } from "../../stores/useGrowthStore";
import { usePetStore } from "../../stores/usePetStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { changeFocus, saveDiary, usePresenceStore } from "../../stores/usePresenceStore";
import { companion } from "../../systems/companion/growth";
import { birthdayGreeting, isBirthdayToday, readCelebratedYear } from "../../systems/companion/passport";
import { noteAction, noteText } from "../../systems/companion/notes";
import { petId, type Action, type Pet } from "../../systems/animation/animations";
import { dailyWish, keepsakes, localDay, wishText } from "../../systems/companion/wishes";
import { focusFinishText, minute, period, recordEntry, reunion, suggest, type Signal } from "../../systems/companion/presence";
import { openSettings } from "../../tauri/windows";
import Keepsake from "../pet/Keepsake";
import { FocusTime, Hourglass } from "../pet/FocusTime";
import { useLocalDay } from "../pet/useLocalDay";
import s from "./GrowthNote.module.css";

const birthdayKey = "aeri_birthday_year_v1";

type Notice = {
  pet: Pet;
  at: number;
  text: string;
  action?: Action;
  reward?: number;
  invitation?: boolean;
  birthday?: boolean;
  signal?: Signal;
  finished?: boolean;
  health?: Health;
};

function lastSpoken() {
  return Math.max(...Object.values(usePresenceStore.getState().diaries).map((d) => d.data.spokenAt ?? 0));
}

export default function GrowthNote({ clearance, occupied }: { clearance: number; occupied: boolean }) {
  const due = useWaterStore(dueReminder);
  const remoteChat = useChatBusy();
  const idle = usePetStore((p) => p.currentClipName === "idle");
  const pet = useProfileStore((p) => companion(p.petAvatar));
  const birthday = useProfileStore((p) => p.birthday);
  const userName = useProfileStore((p) => p.userName);
  const enabled = useSettingsStore((p) => p.growthNotes);
  const proactive = useSettingsStore((s) => s.proactive && s.frequency !== "off");
  const focus = usePresenceStore((s) => s.focus);
  const busy = useChatStore((c) => c.showInput || c.isStreaming || !!c.currentReply);
  const state = usePetStore((p) => p.currentState);
  const day = useLocalDay();
  const wishDay = useGrowthStore((s) => pet && s[pet].data.wish?.day);
  const [pending, queue] = useState<Notice>();
  const [visible, show] = useState<Notice>();
  const health = visible?.health;
  const dismiss = useCallback(() => {
    if (health) useWaterStore.getState().dismissReminder(health);
    show(undefined);
  }, [health]);
  const [hidden, setHidden] = useState(document.hidden);
  const quiet = busy || remoteChat || state !== "IDLE" || !!focus;
  const healthQuiet = !allowHealth(state, !!focus, busy || remoteChat, occupied || !idle || hidden);
  const returned = usePresenceStore((s) => pet && s.diaries[pet].data.reunionDay);
  const gap = useRef<number>(0);

  useEffect(() => {
    queue(undefined);
    show(undefined);

    gap.current = 0;
    if (!pet) return;
    // Record the last time this pet was actually on screen, never inferred OS activity.
    let visited = false;
    function visit(id: Pet) {
      if (document.hidden) return;
      visited = true;
      const now = Date.now();
      const { seen } = usePresenceStore.getState().diaries[id].data;
      const recent = useGrowthStore.getState()[id].data.recent[0]?.at;
      const last = seen && Math.max(seen, recent ?? 0);
      const greeting = reunion(id, last, now);
      const days = last ? localDay(now) - localDay(last) : 0;
      const saved = saveDiary(id, (d) => {
        const next = { ...d, seen: now };
        return greeting && last && now - last >= 72 * 60 * minute
          ? recordEntry(next, { kind: "return", at: now, days })
          : next;
      });
      if (greeting && saved && !usePresenceStore.getState().focus && useSettingsStore.getState().proactive)
        queue({ pet: id, at: now, text: greeting.text, signal: greeting, action: greeting.action });
    }
    // Defer the first stamp past Strict Mode's mount rehearsal.
    const start = window.setTimeout(() => visit(pet), 0);
    const clock = window.setInterval(() => visit(pet), minute);
    const resume = () => {
      setHidden(document.hidden);
      visit(pet);
    };
    document.addEventListener("visibilitychange", resume);
    const completion = usePresenceStore.subscribe((s, prev) => {
      const event = s.diaries[pet].data.entries[0];
      if (event?.kind === "focus" && event.complete && event.at !== prev.diaries[pet].data.entries[0]?.at) {
        queue((current) =>
          current?.reward !== undefined
            ? current
            : {
                pet,
                at: event.at,
                finished: true,
                text: focusFinishText(event.minutes, s.focus?.pet === pet ? s.focus.tag : undefined),
                action: "happy",
              },
        );
      }
    });
    const growth = useGrowthStore.subscribe((s, prev) => {
      if (usePresenceStore.getState().focus) return;
      const { wish, notes } = s[pet].data;
      const before = prev[pet].data;
      const note = notes?.[0]?.at !== before.notes?.[0]?.at ? notes?.[0] : undefined;
      if (wish?.completedAt !== undefined && wish.completedAt !== before.wish?.completedAt) {
        const text = "心愿达成！送你「" + keepsakes[pet][wish.reward] + "」。";
        queue({ pet, at: wish.completedAt, reward: wish.reward, text, action: "happy" });
      } else if (
        note &&
        !(
          note.reason === "重逢" &&
          usePresenceStore.getState().diaries[pet].data.reunionDay === localDay(note.at)
        )
      ) {
        queue({ pet, at: note.at, text: noteText(pet, note), action: noteAction(note) });
      }
    });
    return () => {
      clearTimeout(start);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", resume);
      completion();
      growth();
      if (visited && !document.hidden) saveDiary(pet, (d) => ({ ...d, seen: Date.now() }));
    };
  }, [pet]);

  // Let the first visit, restored focus and any earlier paper settle before
  // offering a greeting. Reserve the year only when the queue can display it.
  const birthdayBusy = quiet || hidden || occupied || !idle || !!due;
  useEffect(() => {
    if (!pet || birthdayBusy || pending || visible || !isBirthdayToday(birthday, new Date())) return;
    const timer = window.setTimeout(() => {
      const now = new Date();
      if (document.hidden) return;
      try {
        if (readCelebratedYear(localStorage.getItem(birthdayKey)) === now.getFullYear()) return;
      } catch {
        return;
      }
      queue((current) => current ?? {
        pet, at: now.getTime(), birthday: true, text: birthdayGreeting(pet, userName), action: "happy",
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [pet, birthday, userName, day, birthdayBusy, pending, visible]);

  useEffect(() => {
    const disabled = visible?.signal ? !proactive : !enabled && !visible?.finished && !visible?.birthday;
    if (quiet || (health ? healthQuiet || health !== due : disabled)) show(undefined);
    if (focus) queue(undefined);
    if (quiet || !pending || pending.pet !== pet) return;
    if (visible?.birthday) return;
    if ((pending.finished || pending.signal) && visible && !health && !visible.signal) return;
    queue(undefined);
    if (Date.now() - pending.at > 60_000) return;
    if (pending.birthday) {
      const now = new Date();
      if (birthdayBusy || document.hidden || !isBirthdayToday(birthday, now)) return;
      try {
        const year = now.getFullYear();
        if (readCelebratedYear(localStorage.getItem(birthdayKey)) === year) return;
        localStorage.setItem(birthdayKey, String(year));
      } catch {
        return;
      }
    } else if (pending.signal ? !proactive : !pending.finished && !enabled) return;
    if (pending.signal) {
      saveDiary(pending.pet, (d) => ({ ...d, spokenAt: pending.at, reunionDay: localDay(pending.at) }));
    }
    gap.current = Date.now();
    show(pending);
    if (pending.action) usePetStore.getState().playAnimation(pending.action, true);
  }, [pending, enabled, pet, quiet, focus, proactive, visible, health, healthQuiet, due, birthday, birthdayBusy]);

  // Never put a reminder in chat. Re-evaluate a due timer after higher-priority
  // paper, focus or input clears. Only routine proactive lines may yield.
  useEffect(() => {
    if (!due || pending || healthQuiet || document.hidden) return;
    if (visible && (!visible.signal || visible.signal.tag === "return")) return;
    gap.current = Date.now();
    // Custom portraits can still use health reminders without inheriting a pet's diary.
    const text = pet ? reminders[due][pet] : due === "drink" ? "歇一会儿，喝口水吧。" : "伸个懒腰，看看远处吧。";
    show({ pet: pet ?? "puppy", at: gap.current, health: due, text });
  }, [due, healthQuiet, pet, pending, visible]);

  useEffect(() => {
    if (!visible) return;
    usePresenceStore.setState({ noteOpen: true });
    return () => usePresenceStore.setState({ noteOpen: false });
  }, [visible]);

  // Never queue low priority lines. Check again after the window is idle.
  useEffect(() => {
    if (!pet || !proactive || quiet || visible || pending || due) return;
    const offer = () => {
      const now = Date.now();
      if (
        document.hidden ||
        localDay(now) !== day ||
        now - gap.current < minute ||
        now - lastSpoken() < 18 * minute
      )
        return;
      const p = usePetStore.getState();
      const slot = useGrowthStore.getState()[pet];
      if (slot.error || p.currentClipName !== "idle" || p.currentState !== "IDLE") return;
      const diary = usePresenceStore.getState().diaries[pet];
      if (diary.error) return;
      const signal = suggest(pet, slot.data, diary.data, p.emotion, now, lastSpoken());
      if (!signal) return;
      if (
        !saveDiary(pet, (d) => ({
          ...d,
          day,
          spokenAt: now,
          signals: [...(d.day === day ? d.signals : []), signal.tag],
        }))
      )
        return;
      show({ pet, at: now, text: signal.text, signal });
      p.playAnimation(signal.action, true);
    };
    const initial = window.setTimeout(offer, 20_000);
    const poll = window.setInterval(offer, 30_000);
    return () => {
      clearTimeout(initial);
      clearInterval(poll);
    };
  }, [day, pet, proactive, quiet, visible, pending, due]);

  useEffect(() => {
    if (
      !pet ||
      !enabled ||
      !proactive ||
      (wishDay !== undefined && wishDay >= day) ||
      (visible?.invitation && localDay(visible.at) !== day)
    ) {
      if (visible?.invitation) show(undefined);
      return;
    }
    if (quiet || visible || pending || returned === day) return;
    const timer = window.setTimeout(() => {
      const key = "aeri_wish_seen_" + pet;
      const now = Date.now();
      if (period(now) === "深夜") return;
      if (
        document.hidden ||
        localDay(now) !== day ||
        now - gap.current < minute ||
        now - lastSpoken() < 18 * minute
      )
        return;
      try {
        if (Number(localStorage.getItem(key)) >= day) return;
        localStorage.setItem(key, String(day));
      } catch {
        return;
      }
      const slot = useGrowthStore.getState()[pet];
      const diary = usePresenceStore.getState().diaries[pet].data;
      if (
        slot.error ||
        (diary.day === day && diary.signals.length >= 5) ||
        !saveDiary(pet, (d) => ({
          ...d,
          day,
          spokenAt: now,
          signals: [...(d.day === day ? d.signals : []), "wish"],
        }))
      )
        return;
      const wish = dailyWish(pet, slot.data, day);
      show({ pet, at: now, text: wishText(pet, wish), invitation: true });
    }, 7000);
    return () => clearTimeout(timer);
  }, [day, pet, enabled, proactive, quiet, visible, pending, wishDay, returned]);

  if ((!pet && !health) || busy || state === "DRAGGED") return null;
  if (pet && focus?.pet === pet)
    return (
      <button
        className={s.clock}
        style={{ marginBottom: clearance - 3 }}
        aria-label="结束专注"
        title="结束专注"
        onClick={() => changeFocus(0)}
      >
        <Hourglass />
        <FocusTime focus={focus} />
      </button>
    );
  if (!visible || visible.pet !== (pet ?? "puppy") || quiet || (health && (healthQuiet || health !== due))) return null;
  return <NoteButton clearance={clearance} key={visible.at} notice={visible} dismiss={dismiss} />;
}

function NoteButton({
  clearance,
  notice,
  dismiss,
}: {
  clearance: number;
  notice: Notice;
  dismiss: () => void;
}) {
  const { pet, text, reward, invitation, signal, health, finished } = notice;
  const item = signal?.item;
  const gesture = signal?.gesture;
  const [hovered, setHovered] = useState<boolean>();
  const [focused, setFocused] = useState<boolean>();
  const remaining = useRef(8000);
  useEffect(() => {
    if (hovered || focused) return;
    const start = performance.now();
    const delay = hovered === undefined && focused === undefined ? (gesture ? 8000 : 4500) : 1500;
    const timer = window.setTimeout(dismiss, health || finished ? remaining.current : delay);
    return () => {
      clearTimeout(timer);
      remaining.current -= performance.now() - start;
    };
  }, [hovered, focused, dismiss, gesture, health, finished]);
  const label = health
    ? health === "drink" ? "喝了一杯" : "伸个懒腰"
    : gesture && { sleep: "歇会儿", play: "陪它玩", pat: "摸摸它" }[gesture];
  function takeBreak(kind: Health) {
    // record also plays the matching animation once when the pet is idle.
    useWaterStore.getState().record(kind);
    dismiss();
  }
  function accept() {
    if (health) {
      const store = useWaterStore.getState();
      if (dueReminder(store) === health && petId(useProfileStore.getState().petAvatar) === pet) store.record(health);
      return;
    }
    dismiss();
    if (
      gesture &&
      item !== undefined &&
      useProfileStore.getState().petAvatar === pet &&
      useGrowthStore.getState()[pet].data.wish?.counts[item] &&
      !usePresenceStore.getState().focus
    ) {
      const p = usePetStore.getState();
      if (p.currentState !== "IDLE") return;
      void requestInteraction(gesture);
      saveDiary(pet, (d) => recordEntry(d, { at: Date.now(), kind: "invite", item }));
    }
  }
  return (
    <div
      className={s.note}
      style={{ marginBottom: health ? 9 : clearance + (finished ? -6 : 4) }}
      data-signal={notice.birthday ? "birthday" : finished ? "focus-done" : health ?? signal?.tag}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") dismiss();
      }}
    >
      <div className={s.paper}>
        <button
          className={s.words}
          title={finished ? "关闭纸条" : invitation ? "查看今日小心愿" : "收起纸条"}
          aria-label={finished ? "关闭纸条" : undefined}
          onClick={() => {
            dismiss();
            if (invitation) openSettings("paw");
          }}
        >
          <span role="status">
            {health && <HealthIcon kind={health} />}
            {reward !== undefined && <Keepsake pet={pet} index={reward} size={16} />}
            {item !== undefined && <Keepsake pet={pet} index={item} size={16} />}
            {text}
          </span>
          {finished && <span aria-hidden="true">×</span>}
        </button>
        {finished && (
          <div className={s.breakActions}>
            <button className={s.reply} data-kind="stretch" onClick={() => takeBreak("stretch")}>
              一起伸懒腰
            </button>
            <button className={s.reply} data-kind="drink" onClick={() => takeBreak("drink")}>
              喝口水
            </button>
          </div>
        )}
        {label && (
          <button className={s.reply} data-kind={health} onClick={accept}>
            {label}
          </button>
        )}
      </div>
    </div>
  );
}

function HealthIcon({ kind }: { kind: Health }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {kind === "drink" ? (
        <>
          <path fill="#5B3B2A" d="M2 1h12v7h-1v6h-1v1H4v-1H3V8H2z" />
          <path fill="#e1f8ff" d="M3 2h10v5h-1v6H4V7H3z" />
          <path fill="#61bce6" d="M4 6h4v1h4v5H4z" />
          <path fill="#fff" d="M5 4h1v6H5zm4 4h2v1H9z" />
        </>
      ) : (
        <>
          <path fill="#355742" d="M1 4h5v1h2V4h2V2h5v5h-2v2H9v5H7v-4H4V9H2V8H1z" />
          <path fill="#8cc964" d="M2 5h3v1h2v3H4V8H3V7H2zm7 0h2V3h3v3h-2v2H9z" />
          <path fill="#d8f78d" d="M3 5h2v1H3zm8-1h2v1h-2zM7 10h1v4H7z" />
        </>
      )}
    </svg>
  );
}
