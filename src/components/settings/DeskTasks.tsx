import { useEffect, useState } from "react";
import { playSfx } from "../../stores/useAudioStore";
import type { Pet } from "../../systems/animation/animations";
import {
  MAX_DAILY_TASKS, MAX_TASK_LEN, TASKS_STORAGE_KEY, addTask, availableTaskStarters, emptyTaskBoard,
  formatDeskTasksText, readTaskBoard, removeTask, restoreTask, sanitizeTaskText, taskCheer, toggleTask,
  type DeskTask, type DeskTaskBoard,
} from "../../systems/companion/tasks";
import { requestTaskCheer } from "../../tauri/companion";
import { useAvatar } from "../pet/avatars";
import { useLocalDay } from "../pet/useLocalDay";
import Icon from "./Icon";
import s from "./DeskTasks.module.css";

function loadBoard() {
  try {
    return readTaskBoard(localStorage.getItem(TASKS_STORAGE_KEY), Date.now());
  } catch {
    return emptyTaskBoard(Date.now());
  }
}

function CompletedBadge() {
  return (
    <span className={s.badge}>
      <svg width="18" height="18" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
        <path fill="#c77c32" d="M7 0h2v2h1v2h1v1h5v3h-1v1h-1v1h-2v2h1v4h-2v-1H9v-1H7v1H5v1H3v-4h1v-2H2V9H1V8H0V5h5V4h1V2h1z"/>
        <path fill="#ffd477" d="M7 3h2v2h1v1h5v1h-1v1h-2v1h-1v3h1v2h-2v-1H6v1H4v-2h1V9H4V8H2V7H1V6h5V5h1z"/>
        <path fill="#fff4bd" d="M7 5h1v2H7v1H4V7h2V6h1z"/>
      </svg>
      今日小事全部完成
    </span>
  );
}

type Props = { pet?: Pet };
type Undo = { day: number; task: DeskTask; index: number; expiresAt: number };

export default function DeskTasks({ pet }: Props) {
  const day = useLocalDay();
  return <DailyList key={day} pet={pet} />;
}

function DailyList({ pet }: Props) {
  const avatar = useAvatar();
  const [board, setBoard] = useState(loadBoard);
  const [draft, setDraft] = useState("");
  const [cheering, setCheering] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [copied, setCopied] = useState(false);
  const done = board.items.filter((task) => task.done).length;
  const full = board.items.length === MAX_DAILY_TASKS;
  const starters = availableTaskStarters(board, pet);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (!board.items.length) setCopied(false);
  }, [board.items.length]);

  async function copyBoard() {
    if (!board.items.length) return;
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(formatDeskTasksText(board, pet));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), undo.expiresAt - Date.now());
    return () => window.clearTimeout(timer);
  }, [undo]);

  useEffect(() => {
    // Discard yesterday's text on opening the list or rolling over at midnight.
    // Read again in case another window already started today's list.
    try {
      const raw = localStorage.getItem(TASKS_STORAGE_KEY);
      if (raw && !readTaskBoard(raw, Date.now()).items.length) localStorage.removeItem(TASKS_STORAGE_KEY);
    } catch {
      // The list also works in memory when storage is blocked.
    }
    function sync(event: StorageEvent) {
      if (event.key !== TASKS_STORAGE_KEY && event.key !== null) return;
      setBoard(loadBoard());
      setUndo(null);
      setCheering(false);
      setTemporary(false);
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function save(next: DeskTaskBoard, completedNow = false) {
    setBoard(next);
    if (next.items.length === MAX_DAILY_TASKS) setUndo(null);
    try {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
    setCheering(completedNow);
    if (completedNow) {
      playSfx("note");
      requestTaskCheer();
    }
  }

  // Another window may have saved just before the storage event arrives.
  const latest = () => temporary ? board : loadBoard();

  function deleteTask(id: string) {
    const current = latest();
    const index = current.items.findIndex((item) => item.id === id);
    if (index < 0) return;
    setUndo({ day: current.day, task: current.items[index], index, expiresAt: Date.now() + 6000 });
    save(removeTask(current, id));
  }

  function undoDelete() {
    if (!undo) return;
    const current = latest();
    setUndo(null);
    if (current.day !== undo.day || Date.now() >= undo.expiresAt) return;
    const next = restoreTask(current, undo.task, undo.index);
    if (next !== current) save(next);
  }

  return (
    <section className={s.desk} aria-label="今日三件小事">
      <header>
        <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true" shapeRendering="crispEdges">
          <path fill="currentColor" fillRule="evenodd" d="M0 2h12v12H0zM1 3v10h10V3zM3 6h1v1H3zm2 0h4v1H5zM3 9h1v1H3zm2 0h4v1H5z" />
          <path fill="#eea34b" d="M3 1h2V0h2v1h2v3H3z" />
        </svg>
        <strong>今日三件小事</strong>
        <div className={s.meta}>
          {board.items.length > 0 && (
            <button
              type="button"
              className={s.copyTasks}
              aria-label="复制今日三件小事"
              data-copied={copied}
              onClick={copyBoard}
            >
              <Icon name={copied ? "check" : "copy"} size={13} />
              <span>{copied ? "已复制" : "复制清单"}</span>
            </button>
          )}
          <span className={s.count}>{done} / {MAX_DAILY_TASKS}</span>
        </div>
      </header>
      <div className={s.progress} role="progressbar" aria-label="今日小事进度"
        aria-valuemin={0} aria-valuemax={MAX_DAILY_TASKS} aria-valuenow={done}>
        {Array.from({ length: MAX_DAILY_TASKS }, (_, i) => (
          <span key={i} data-done={i < done} />
        ))}
      </div>
      {board.items.map(({ id, text, done }) => (
        <div className={s.row} key={id}>
          <label>
            <input type="checkbox" checked={done} aria-label={"完成任务：" + text}
              onChange={() => {
                const current = latest();
                if (current.items.find((item) => item.id === id)?.done !== done) return;
                const result = toggleTask(current, id);
                save(result.board, result.completedNow);
              }} />
            <span>{text}</span>
          </label>
          <button type="button" aria-label="删除任务" title="删除任务"
            onClick={() => deleteTask(id)}>
            <Icon name="remove" size={15} />
          </button>
        </div>
      ))}
      {done === MAX_DAILY_TASKS ? <CompletedBadge /> : full ? (
        <small>今日三件小事已记满，专注先做完手头这一件吧</small>
      ) : (
        <form onSubmit={(event) => {
          event.preventDefault();
          const current = latest();
          const next = addTask(current, draft, Date.now(), undo?.task.id);
          if (next === current) return;
          save(next);
          setDraft("");
        }}>
          <input aria-label="今日小事" placeholder="写下今天最想完成的一件小事…" maxLength={MAX_TASK_LEN}
            value={draft} onChange={(event) => setDraft(event.target.value)} />
          <button type="submit" disabled={!sanitizeTaskText(draft)}>添加</button>
        </form>
      )}
      {!full && starters.length > 0 && (
        <div className={s.starters} role="group" aria-label="快捷灵感">
          快捷添加：
          {starters.map((text) => (
            <button type="button" key={text} onClick={() => {
              const current = latest();
              if (!availableTaskStarters(current, pet).includes(text)) return;
              save(addTask(current, text, Date.now(), undo?.task.id));
            }}>{text}</button>
          ))}
        </div>
      )}
      {undo && (
        <div className={s.undo} role="status">
          <span>已删除「{undo.task.text}」</span>
          <button type="button" onClick={undoDelete}>撤销删除</button>
        </div>
      )}
      <div className={s.cheer} role="status" aria-live="polite">
        {cheering && <>
          <img src={avatar} alt="" width="30" height="30" data-pixel={!!pet && pet !== "puppy"} />
          {taskCheer(pet, done, board.items.length)}
        </>}
      </div>
      {temporary && <small>暂时无法保存，这份清单只在当前页面可用。</small>}
    </section>
  );
}
