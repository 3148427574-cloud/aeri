import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { useChatStore } from "../../stores/useChatStore";
import StandaloneChatWindow from "../chat/StandaloneChatWindow";
import Icon from "../settings/Icon";

export default function ChatInput() {
  const { showInput, closeChat, toggleInput } = useChatStore();
  return (
    <>
      <button
        className="toolbar-btn"
        onClick={() => invoke("toggle_chat_window").catch(toggleInput)}
        title="打开独立对话窗"
      >
        <Icon name="chat" size={17} />
      </button>
      {showInput &&
        createPortal(
          <div className="chat-input-overlay" onClick={closeChat}>
            <StandaloneChatWindow compact />
          </div>,
          document.body,
        )}
    </>
  );
}
