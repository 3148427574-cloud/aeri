import { create } from "zustand";
import { emitTo, listen } from "@tauri-apps/api/event";
import { usePetStore } from "../stores/usePetStore";
import { desktop, role } from "./windows";

// The separate chat window has its own Zustand instance. Send only motion names,
// never the reply text, and preserve the order of stream start, action and end.
const channel =
  !desktop && typeof BroadcastChannel !== "undefined" && role !== "settings"
    ? new BroadcastChannel("aeri-pet-motion")
    : null;
if (import.meta.hot) import.meta.hot.dispose(() => channel?.close());

let writing = false;
let streaming = false;
export const useChatBusy = create<boolean>(() => false);
export const chatBusy = useChatBusy.getState;

function receive(event: string) {
  if (event === "input-focus" || event === "input-blur") {
    writing = event === "input-focus";
    useChatBusy.setState(writing || streaming);
    return;
  }
  if (event.startsWith("stream-")) {
    streaming = event === "stream-start";
    useChatBusy.setState(writing || streaming);
  }
  const pet = usePetStore.getState();
  if (event === "stream-start") {
    pet.changeState("THINKING");
  } else if (event === "stream-end") {
    pet.changeState("TALKING");
  } else if (event === "stream-empty") {
    if (pet.currentState === "THINKING") pet.changeState("IDLE");
  } else pet.playAnimation(event);
}

export function sendMotion(name: string) {
  if (role !== "chat") receive(name);
  else if (desktop) void emitTo("main", "pet-motion", name);
  else channel?.postMessage(name);
}

export function listenMotion() {
  if (desktop) {
    const off = listen<string>("pet-motion", ({ payload }) => receive(payload));
    return () => void off.then((stop) => stop());
  }
  if (channel) channel.onmessage = ({ data }) => receive(data);
  return () => {
    if (channel) channel.onmessage = null;
  };
}
