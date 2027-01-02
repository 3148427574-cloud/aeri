import {
  TASKS_STORAGE_KEY, TASKS_UPDATED_EVENT, emptyTaskBoard, readTaskBoard, type DeskTaskBoard,
} from "../../systems/companion/tasks";

export function loadBoard() {
  try {
    return readTaskBoard(localStorage.getItem(TASKS_STORAGE_KEY), Date.now());
  } catch {
    return emptyTaskBoard(Date.now());
  }
}

export function saveBoard(board: DeskTaskBoard): boolean {
  try {
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(board));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(TASKS_UPDATED_EVENT));
  return true;
}

export function subscribeToTasks(sync: (event: Event) => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === TASKS_STORAGE_KEY || event.key === null) sync(event);
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener("aeri-restored", sync);
  window.addEventListener(TASKS_UPDATED_EVENT, sync);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("aeri-restored", sync);
    window.removeEventListener(TASKS_UPDATED_EVENT, sync);
  };
}
