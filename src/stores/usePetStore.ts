import { growthOf, remember } from "./useGrowthStore";
import { companion, restoredMood } from "../systems/companion/growth";
import { useSettingsStore } from "./useSettingsStore";
import { create } from "zustand";
import { useProfileStore } from "./useProfileStore";
import { reaction, type Gesture } from "../systems/companion/interaction";
import { petId } from "../systems/animation/animations";
import {
  advance,
  play,
  start,
  transition,
  type Motion,
  type PetState,
} from "../systems/animation/controller";
import type { EmotionState, EmotionEvent } from "../systems/emotion/types";
import { decayEmotion, applyEmotionEvent } from "../systems/emotion/engine";

interface PetStore extends Motion {
  position: { x: number; y: number };
  emotion: EmotionState;
  facingDirection: 1 | -1;
  interactionId: number;
}

interface PetActions {
  /** 每帧心跳：衰减情绪 + 推进动画 */
  tickStore: (dt: number) => void;
  interact: (gesture: Gesture) => void;
  /** 播放指定动画片段 */
  playAnimation: (name: string, automatic?: boolean) => void;
  /**
   * FSM 状态切换
   * 铁律：当前为 DRAGGED 时拒绝一切外部状态变更
   */
  changeState: (newState: PetState) => void;
  setPosition: (pos: { x: number; y: number }) => void;
  setFacingDirection: (dir: 1 | -1) => void;
  /** 对情绪向量施加事件修正 */
  emitEmotionEvent: (event: EmotionEvent) => void;
}

function activePet() {
  return companion(useProfileStore.getState().petAvatar);
}
function moodFor(id: string) {
  const pet = companion(id);
  return restoredMood(pet && growthOf(pet));
}

export const usePetStore = create<PetStore & PetActions>((set, get) => ({
  position: { x: 0, y: 0 },
  ...start(),
  emotion: moodFor(useProfileStore.getState().petAvatar),
  facingDirection: 1,
  interactionId: 0,

  tickStore: (dt) => {
    const state = get();
    const next = advance(state, petId(useProfileStore.getState().petAvatar), dt);
    const emotion = decayEmotion(state.emotion, dt);
    const rested =
      state.currentState === "SLEEPING" && "currentState" in next && next.currentState === "IDLE";
    set({
      ...next,
      emotion: rested
        ? applyEmotionEvent(emotion, { type: "sleep" }, useSettingsStore.getState().sensitivity)
        : emotion,
    });
    const pet = activePet();
    if (rested && state.tuckedIn && pet) remember(pet, "sleep", get().emotion);
  },

  interact: (gesture) => {
    const state = get();
    const pet = activePet();
    const result = reaction(
      gesture,
      petId(useProfileStore.getState().petAvatar),
      state,
      state.emotion,
      Math.random(),
      pet && growthOf(pet),
    );
    if (!result) return;
    // Unlike a chat command, touch reactions yield as soon as a conversation starts.
    set({
      ...start(result.clip, result.clip === "sleep" ? "SLEEPING" : "IDLE"),
      tuckedIn: result.clip === "sleep",
      interactionId: state.interactionId + 1,
      emotion: result.event
        ? applyEmotionEvent(state.emotion, result.event, useSettingsStore.getState().sensitivity)
        : state.emotion,
    });
    if (pet && state.currentState === "SLEEPING") remember(pet, "wake", get().emotion);
    else if (pet && result.event) remember(pet, gesture, get().emotion);
  },

  playAnimation: (name, automatic) => set(play(get(), name, automatic)),
  changeState: (state) => set(transition(get(), state)),

  setPosition: (pos) => set({ position: pos }),

  setFacingDirection: (dir) => set({ facingDirection: dir }),

  emitEmotionEvent: (event: EmotionEvent) => {
    const { emotion } = get();
    set({ emotion: applyEmotionEvent(emotion, event, useSettingsStore.getState().sensitivity) });
  },
}));

export function listenPetSwitch() {
  return useProfileStore.subscribe(({ petAvatar }, prev) => {
    if (petAvatar !== prev.petAvatar)
      usePetStore.setState({ ...start(), emotion: moodFor(petAvatar), facingDirection: 1 });
  });
}
