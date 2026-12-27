import puppy from "../../assets/images/puppy.png";
import cat from "../../assets/studio/cat.png";
import bunny from "../../assets/studio/bunny.png";
import panda from "../../assets/studio/panda.png";
import chick from "../../assets/studio/chick.png";
import { useProfileStore } from "../../stores/useProfileStore";

export const avatars = [
  { id: "puppy", label: "小边牧", image: puppy },
  { id: "cat", label: "橘子猫", image: cat },
  { id: "bunny", label: "雪团兔", image: bunny },
  { id: "panda", label: "小熊猫", image: panda },
  { id: "chick", label: "小黄鸡", image: chick },
];

export function useAvatar() {
  return useProfileStore((s) => {
    if (s.petAvatar === "custom" && s.customPet) return s.customPet;
    return avatars.find(({ id }) => id === s.petAvatar)?.image ?? puppy;
  });
}
