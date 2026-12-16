// 광장 상점의 이동 수단. 가격·속도는 클라이언트 진행도(localStorage)에만 있고, Durable Object에는 적지 않아요.
// 속도는 신발(기본의 1.2배)을 기준으로 더 빨라지고, 사이버트럭만 기본 속도의 2배예요.
import type { RideId } from "./protocol";

/** 신발을 신었을 때 이동 배율. 기본 걷기의 1.2배(+20%). */
export const SHOE_MULT = 1.2;

export const SHOP_SHOES = {
  id: "shoes" as const,
  name: "운동화",
  price: 5,
  speedBonus: SHOE_MULT - 1,
  desc: "이동 속도 +20%",
};

export interface RideSpec {
  id: RideId;
  name: string;
  price: number;
  /** 걷기(1) 기준 이동 배율. 커피 버프는 여기에 따로 곱해요. */
  mult: number;
  icon: string;
  desc: string;
  /** 앉아서 타는 탈것. 서 있는 걷기 프레임 대신 앉은 자세를 써요. */
  seated: boolean;
  /** 움직이는 동안 모션이 바뀌는 빠르기 */
  anim: number;
  /** 발보다 얼마나 위에 앉히는지(화면 px) */
  lift: number;
}

const shoe = SHOE_MULT;

export const RIDES: Record<RideId, RideSpec> = {
  board: { id: "board", name: "보드", price: 15, mult: shoe * 1.1, icon: "🛹", desc: "신발보다 10% 빠름", seated: false, anim: 6, lift: 4 },
  inline: { id: "inline", name: "인라인", price: 25, mult: shoe * 1.2, icon: "🛼", desc: "신발보다 20% 빠름", seated: false, anim: 8, lift: 2 },
  bicycle: { id: "bicycle", name: "자전거", price: 35, mult: shoe * 1.3, icon: "🚲", desc: "신발보다 30% 빠름", seated: true, anim: 8, lift: 8 },
  ebike: { id: "ebike", name: "전기자전거", price: 45, mult: shoe * 1.4, icon: "⚡", desc: "신발보다 40% 빠름", seated: true, anim: 7, lift: 8 },
  motorcycle: { id: "motorcycle", name: "오토바이", price: 55, mult: shoe * 1.5, icon: "🏍️", desc: "신발보다 50% 빠름", seated: true, anim: 12, lift: 9 },
  cybertruck: { id: "cybertruck", name: "사이버트럭", price: 105, mult: 2, icon: "🛻", desc: "기본 속도의 2배", seated: true, anim: 10, lift: 10 },
};

export const RIDE_LIST: RideSpec[] = [
  RIDES.board,
  RIDES.inline,
  RIDES.bicycle,
  RIDES.ebike,
  RIDES.motorcycle,
  RIDES.cybertruck,
];

/** 사이버트럭 2배 × 커피 5%보다 조금 위. 이 배율을 넘는 속도는 잘라요. */
export const MAX_SPEED_MULT = 2.2;

/** 지금 신고 있는 신발·타고 있는 탈것의 이동 배율. 탈것이 있으면 신발을 대체해요. */
export function travelMult(shoes: boolean, ride: RideId | null): number {
  if (ride) return RIDES[ride].mult;
  return shoes ? SHOE_MULT : 1;
}

/** 움직이는 중이면 0/1 모션 칸. 서 있으면 0. */
export function rideAnimFrame(ride: RideId, animT: number, moving: boolean): number {
  if (!moving) return 0;
  return Math.floor(animT * RIDES[ride].anim) % 2;
}
