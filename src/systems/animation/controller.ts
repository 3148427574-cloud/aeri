import { actions, sample, type Action, type Pet } from "./animations.ts";

export type PetState = "IDLE" | "DRAGGED" | "THINKING" | "TALKING" | "SLEEPING";

export interface Motion {
  currentState: PetState;
  currentClipName: Action;
  currentFrameIndex: number;
  animationElapsed: number;
  idleTimer: number;
  commanded: boolean;
  tuckedIn: boolean;
}

export function start(
  currentClipName: Action = "idle",
  currentState: PetState = "IDLE",
  commanded = false,
): Motion {
  return {
    currentState,
    currentClipName,
    currentFrameIndex: 0,
    animationElapsed: 0,
    idleTimer: 0,
    commanded,
    tuckedIn: false,
  };
}

export function play(m: Motion, name: string, automatic = false) {
  const action = actions.find((key) => key === name);
  if (!action || m.currentState === "DRAGGED") return {};
  if (automatic && (m.currentState !== "IDLE" || m.currentClipName !== "idle")) return {};
  return start(action, action === "sleep" ? "SLEEPING" : "IDLE", !automatic && action !== "idle");
}

export function transition(m: Motion, state: PetState) {
  if (m.currentState === state || (m.currentState === "DRAGGED" && state !== "IDLE")) return {};
  if (state === "DRAGGED") return start("idle", state);
  // Chat stream updates can arrive just after a direct command such as “跳一下”.
  if (m.commanded && (state === "THINKING" || state === "TALKING")) return {};
  if (state === "SLEEPING") return start("sleep", state);
  if (state === "THINKING") return start("thinking", state);
  if (state === "TALKING") return start("talking", state);
  return start();
}

export function advance(m: Motion, pet: Pet, dt: number) {
  const elapsed = m.animationElapsed + dt;
  const { frame, finished } = sample(pet, m.currentClipName, elapsed);
  // Stream / audio events own these loops. Expire even if the chat window was destroyed.
  const limit = m.currentState === "THINKING" ? 60000 : m.currentState === "TALKING" ? 15000 : 0;
  if (limit ? elapsed >= limit : finished) return start();
  return {
    currentFrameIndex: frame,
    animationElapsed: elapsed,
    idleTimer: m.currentState === "IDLE" && m.currentClipName === "idle" ? m.idleTimer + dt : 0,
  };
}
