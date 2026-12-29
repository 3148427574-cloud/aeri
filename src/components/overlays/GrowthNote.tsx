import { useCallback, useEffect, useState } from "react";
import { useChatStore } from "../../stores/useChatStore";
import { useGrowthStore } from "../../stores/useGrowthStore";
import { usePetStore } from "../../stores/usePetStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { companion } from "../../systems/companion/growth";
import { noteAction, noteText, type Note } from "../../systems/companion/notes";
import type { Pet } from "../../systems/animation/animations";
import { dailyWish, keepsakes, localDay, wishText } from "../../systems/companion/wishes";
import { openSettings } from "../../tauri/windows";
import Keepsake from "../pet/Keepsake";
import { useLocalDay } from "../pet/useLocalDay";
import s from "./GrowthNote.module.css";

type Notice = { pet: Pet; at: number; text: string; reward?: number; invitation?: boolean; note?: Note };

export default function GrowthNote({ clearance }: { clearance: number }) {
  const pet = useProfileStore((p) => companion(p.petAvatar));
  const enabled = useSettingsStore((p) => p.growthNotes);
  const busy = useChatStore((c) => c.showInput || c.isStreaming || !!c.currentReply);
  const state = usePetStore((p) => p.currentState);
  const day = useLocalDay();
  const proactive = useSettingsStore((s) => s.frequency !== "off");
  const wishDay = useGrowthStore((s) => pet && s[pet].data.wish?.day);
  const [pending, queue] = useState<Notice>();
  const [visible, show] = useState<Notice>();
  const dismiss = useCallback(() => show(undefined), []);

  useEffect(() => {
    queue(undefined);
    show(undefined);
    if (!pet) return;
    // Reading an old save must never replay a celebration.
    return useGrowthStore.subscribe((s, prev) => {
      const { wish, notes } = s[pet].data;
      const before = prev[pet].data;
      const note = notes?.[0]?.at !== before.notes?.[0]?.at ? notes?.[0] : undefined;
      if (wish?.completedAt !== undefined && wish.completedAt !== before.wish?.completedAt) {
        const text = "心愿达成！送你「" + keepsakes[pet][wish.reward] + "」。";
        queue({ pet, at: wish.completedAt, note, reward: wish.reward, text });
      } else if (note) {
        queue({ pet, at: note.at, note, text: noteText(pet, note) });
      }
    });
  }, [pet]);

  useEffect(() => {
    if (!enabled || busy || state !== "IDLE") show(undefined);
    if (busy || state !== "IDLE") {
      return;
    }
    if (!pending || pending.pet !== pet) return;
    queue(undefined);
    if (Date.now() - pending.at > 60_000) return;
    if (enabled) show(pending);
    const current = usePetStore.getState();
    if (current.currentClipName !== "idle") return;
    if (pending.reward !== undefined) current.playAnimation("happy", true);
    else if (enabled && pending.note) current.playAnimation(noteAction(pending.note), true);
  }, [pending, enabled, pet, busy, state]);

  // One quiet invitation per local day. Merely seeing it never adds growth.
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
    if (busy || state !== "IDLE" || visible || pending) return;
    const timer = window.setTimeout(() => {
      const key = "aeri_wish_seen_" + pet;
      try {
        if (localDay() !== day || Number(localStorage.getItem(key)) >= day) return;
        localStorage.setItem(key, String(day));
      } catch {
        return;
      }
      const wish = dailyWish(pet, useGrowthStore.getState()[pet].data, day);
      show({ pet, at: Date.now(), text: wishText(pet, wish), invitation: true });
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [day, pet, enabled, proactive, busy, state, visible, pending, wishDay]);

  if (!visible || visible.pet !== pet || busy || state !== "IDLE" || !enabled) return null;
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
  const { pet, text, reward, invitation } = notice;
  const gift = reward !== undefined ? keepsakes[pet][reward] : undefined;
  const [hovered, setHovered] = useState<boolean>();
  const [focused, setFocused] = useState<boolean>();

  useEffect(() => {
    if (hovered || focused) return;
    // Both are unset until the first interaction with this note.
    const delay = hovered === undefined && focused === undefined ? 4500 : 1500;
    const timer = window.setTimeout(dismiss, delay);
    return () => window.clearTimeout(timer);
  }, [hovered, focused, dismiss]);

  return (
    <button
      className={s.note}
      style={{ marginBottom: clearance + 4 }}
      title={
        invitation
          ? "查看今日小心愿"
          : gift
            ? "收起纸条，已收藏「" + gift + "」"
            : "收起纸条，稍后可在成长手账中回看"
      }
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onClick={() => {
        dismiss();
        if (invitation) openSettings("paw");
      }}
    >
      <span role="status">
        {reward !== undefined && <Keepsake pet={pet} index={reward} size={16} />}
        {text}
      </span>
    </button>
  );
}
