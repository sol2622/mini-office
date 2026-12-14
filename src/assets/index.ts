// 에셋 매니페스트: Vite를 통해 import하여 콘텐츠 해시가 포함된 URL을 얻어요.
// 가구는 아이소 앵커가 맞는 절차적 렌더를 쓰고, 여기서는 바닥·벽·러그 텍스처만 묶어요.

import woodFloorUrl from "./textures/wood-floor.webp";
import woodFloorAoUrl from "./textures/wood-floor-ao.webp";
import woodFloorNormalUrl from "./textures/wood-floor-normal.webp";
import wallPlasterUrl from "./textures/wall-plaster.webp";
import rugFabricUrl from "./textures/rug-fabric.webp";
import rugFabricPinkUrl from "./textures/rug-fabric-pink.webp";

/** 텍스처 URL 맵 (상 품질 포토리얼 배경) */
export const TEXTURE_URLS = {
  woodFloor: woodFloorUrl,
  woodFloorAo: woodFloorAoUrl,
  woodFloorNormal: woodFloorNormalUrl,
  wallPlaster: wallPlasterUrl,
  rugFabric: rugFabricUrl,
  rugFabricPink: rugFabricPinkUrl,
} as const;

export type TextureKey = keyof typeof TEXTURE_URLS;
