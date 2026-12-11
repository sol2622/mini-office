import type { AvatarConfig } from "../shared/avatar";

export interface Preset {
  id: string;
  label: string;
  avatar: AvatarConfig;
}

// 처음 고를 수 있는 기본 미니미 8종
export const PRESETS: Preset[] = [
  {
    id: "dev",
    label: "개발자",
    avatar: { skin: 1, hair: "short", hairColor: "#2d2a32", eyes: "dot", top: "hoodie", topColor: "#7a8597", bottom: "pants", bottomColor: "#34416b", shoes: "sneakers", shoeColor: "#f2f2f2", accessory: "glasses" },
  },
  {
    id: "designer",
    label: "디자이너",
    avatar: { skin: 0, hair: "bob", hairColor: "#8e5cc8", eyes: "sparkle", top: "tshirt", topColor: "#ffd25e", bottom: "skirt", bottomColor: "#3c3c4a", shoes: "boots", shoeColor: "#8a4b2a", accessory: "hat" },
  },
  {
    id: "casual",
    label: "캐주얼",
    avatar: { skin: 2, hair: "spiky", hairColor: "#7b4a2a", eyes: "smile", top: "tshirt", topColor: "#ffffff", bottom: "shorts", bottomColor: "#4f86c6", shoes: "sneakers", shoeColor: "#ff6f61", accessory: "none" },
  },
  {
    id: "suit",
    label: "정장",
    avatar: { skin: 1, hair: "short", hairColor: "#1f1c22", eyes: "dot", top: "suit", topColor: "#2f3b66", bottom: "pants", bottomColor: "#2f3b66", shoes: "boots", shoeColor: "#3a2a22", accessory: "none" },
  },
  {
    id: "hoodie",
    label: "후드티",
    avatar: { skin: 0, hair: "bun", hairColor: "#f0c27a", eyes: "sleepy", top: "hoodie", topColor: "#ff9ec4", bottom: "pants", bottomColor: "#f3efe6", shoes: "sneakers", shoeColor: "#ffffff", accessory: "headphones" },
  },
  {
    id: "dress",
    label: "원피스",
    avatar: { skin: 0, hair: "long", hairColor: "#5b3a29", eyes: "sparkle", top: "dress", topColor: "#7fd8be", bottom: "skirt", bottomColor: "#7fd8be", shoes: "sneakers", shoeColor: "#ffe08a", accessory: "none" },
  },
  {
    id: "sporty",
    label: "스포티",
    avatar: { skin: 3, hair: "bun", hairColor: "#1f1c22", eyes: "smile", top: "tshirt", topColor: "#e94f4f", bottom: "shorts", bottomColor: "#22252e", shoes: "sneakers", shoeColor: "#40c4ff", accessory: "headphones" },
  },
  {
    id: "artist",
    label: "아티스트",
    avatar: { skin: 4, hair: "long", hairColor: "#d65a7a", eyes: "dot", top: "tshirt", topColor: "#5dbb63", bottom: "pants", bottomColor: "#6b4f3a", shoes: "boots", shoeColor: "#22252e", accessory: "glasses" },
  },
];
