import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface UserProfile {
  userName: string;
  userAvatar: string;
  petName: string;
  petAvatar: string;
  customPet: string;
}

export const PRESET_AVATARS = [
  "🦊",
  "🐱",
  "🐰",
  "🐼",
  "🐻",
  "🐨",
  "🦁",
  "🐯",
  "👑",
  "🌟",
  "🚀",
  "🎮",
  "☕",
  "🌸",
  "🍀",
  "🎵",
];

export const useProfileStore = create<
  UserProfile & {
    updateProfile: (profile: Partial<UserProfile>) => void;
  }
>()(
  persist(
    (set) => ({
      userName: "主人",
      userAvatar: "🦊",
      petName: "Aeri",
      petAvatar: "puppy",
      customPet: "",
      updateProfile: (profile) => set(profile),
    }),
    { name: "aeri_user_profile" },
  ),
);
