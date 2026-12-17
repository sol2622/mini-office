// 에셋 매니페스트: 그림을 바꿔 끼우는 곳이에요.
// 지금은 전부 코드로 그린 픽셀아트(절차적 생성)라 외부 이미지 파일이 없어요.
// PNG로 바꾸고 싶으면 아래 FURNITURE_ART에 { src, offsetY } 를 넣으면
// 해당 가구는 코드로 그린 그림 대신 그 이미지를 써요.
// 아이소메트릭 기준: 이미지 크기는 가로 (w+h)*32, 세로 (w+h)*16 + offsetY px이고,
// 바닥 마름모(가구 footprint)가 이미지 아래쪽에 오도록 그려 주세요.
import type { FurnitureKind } from "../shared/map";
import type { Accessory, BottomStyle, EyeStyle, HairStyle, ShoeStyle, TopStyle } from "../shared/avatar";

export interface ArtOverride {
  src: string;
  /** 바닥 마름모보다 위로 튀어나오는 높이(px) */
  offsetY?: number;
}

export const FURNITURE_ART: Partial<Record<FurnitureKind, ArtOverride>> = {
  // 예) desk: { src: "/assets/desk.png", offsetY: 16 },
};

/** 미니미 시트를 PNG로 바꾸려면 24x32 프레임, 3열(서기/왼발/오른발) x 4행(down=SW/left=NW/right=SE/up=NE) 레이아웃을 맞춰 주세요. */
export const PART_LABELS = {
  hair: { short: "짧은 머리", bob: "단발", long: "긴 머리", spiky: "삐죽 머리", bun: "똥머리" } satisfies Record<HairStyle, string>,
  eyes: { dot: "콩눈", smile: "웃는 눈", sparkle: "반짝 눈", sleepy: "졸린 눈" } satisfies Record<EyeStyle, string>,
  top: { tshirt: "티셔츠", hoodie: "후드티", suit: "정장", dress: "원피스" } satisfies Record<TopStyle, string>,
  bottom: { pants: "긴 바지", shorts: "반바지", skirt: "치마" } satisfies Record<BottomStyle, string>,
  shoes: { sneakers: "운동화", boots: "부츠" } satisfies Record<ShoeStyle, string>,
  accessory: { none: "없음", glasses: "안경", hat: "모자", headphones: "헤드폰" } satisfies Record<Accessory, string>,
};

export const SWATCHES = {
  hair: ["#1f1c22", "#5b3a29", "#7b4a2a", "#f0c27a", "#d65a7a", "#8e5cc8", "#4f86c6", "#c8c8d0"],
  cloth: ["#ffffff", "#22252e", "#7a8597", "#2f3b66", "#4f86c6", "#7fd8be", "#5dbb63", "#ffd25e", "#ff9ec4", "#e94f4f", "#8e5cc8", "#6b4f3a"],
};
