import { useCallback, useEffect, useState } from "react";
import { useChatStore } from "../../stores/useChatStore";
import { useGrowthStore } from "../../stores/useGrowthStore";
import { usePetStore } from "../../stores/usePetStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { companion } from "../../systems/companion/growth";
import { noteAction, noteText, type Note } from "../../systems/companion/notes";
import s from "./GrowthNote.module.css";

export default function GrowthNote({ clearance }: { clearance: number }) {
  const pet = useProfileStore((p) => companion(p.petAvatar));
  const enabled = useSettingsStore((p) => p.growthNotes);
  const busy = useChatStore((c) => c.showInput || c.isStreaming || !!c.currentReply);
  const state = usePetStore((p) => p.currentState);
  const [pending, queue] = useState<Note>();
  const [visible, show] = useState<Note>();
  const dismiss = useCallback(() => show(undefined), []);

  useEffect(() => {
    queue(undefined);
    show(undefined);
    if (!pet || !enabled) return;
    // Subscribe to new entries only. Reading an old save must never replay it.
    return useGrowthStore.subscribe((s, prev) => {
      const n = s[pet].data.notes?.[0];
      if (n && n.at !== prev[pet].data.notes?.[0]?.at) queue(n);
    });
  }, [pet, enabled]);

  useEffect(() => {
    if (busy || state !== "IDLE") {
      show(undefined);
      return;
    }
    if (!pending || !enabled || !pet) return;
    queue(undefined);
    if (Date.now() - pending.at > 60_000 || useGrowthStore.getState()[pet].data.notes?.[0]?.at !== pending.at)
      return;
    show(pending);
    const current = usePetStore.getState();
    if (current.currentClipName === "idle") current.playAnimation(noteAction(pending), true);
  }, [pending, enabled, pet, busy, state]);

  if (!visible || !pet || busy || state !== "IDLE" || !enabled) return null;
  return (
    <NoteButton clearance={clearance} key={visible.at} text={noteText(pet, visible)} dismiss={dismiss} />
  );
}

function NoteButton({ clearance, text, dismiss }: { clearance: number; text: string; dismiss: () => void }) {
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
      title="收起纸条，稍后可在成长手账中回看"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onClick={dismiss}
    >
      <span role="status">{text}</span>
    </button>
  );
}
