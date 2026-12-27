import { getCurrentWindow } from "@tauri-apps/api/window";
import { useChatStore } from "../../stores/useChatStore";
import { usePetStore } from "../../stores/usePetStore";
import { openSettings, desktop } from "../../tauri/windows";

export default function DragLayer() {
  const toggleInput = useChatStore((s) => s.toggleInput);
  const isStreaming = useChatStore((s) => s.isStreaming);
  const changeState = usePetStore((s) => s.changeState);

  return (
    <div
      style={{ position: "absolute", inset: 0, cursor: "grab" }}
      onMouseDown={(e) => {
        if (!desktop || e.button !== 0) return;
        e.preventDefault();
        changeState("DRAGGED");
        void getCurrentWindow()
          .startDragging()
          .finally(() => changeState("IDLE"));
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        openSettings();
      }}
      onClick={() => {
        usePetStore.getState().emitEmotionEvent({ type: "user_interaction" });
        if (!isStreaming) toggleInput();
      }}
    />
  );
}
