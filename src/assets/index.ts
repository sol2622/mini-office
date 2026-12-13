// 에셋 매니페스트: Vite를 통해 import하여 콘텐츠 해시가 포함된 URL을 얻어요.
// public/assets 대신 src/assets에서 import하면 빌드 시 파일명에 해시가 추가돼요.

// === 텍스처 ===
import woodFloorUrl from "./textures/wood-floor.webp";
import woodFloorAoUrl from "./textures/wood-floor-ao.webp";
import woodFloorNormalUrl from "./textures/wood-floor-normal.webp";
import wallPlasterUrl from "./textures/wall-plaster.webp";
import rugFabricUrl from "./textures/rug-fabric.webp";
import rugFabricPinkUrl from "./textures/rug-fabric-pink.webp";

// === 가구 스프라이트 (사실적인 버전) ===
import deskRealisticUrl from "./furniture/desk-realistic.webp";
import chairRealisticUrl from "./furniture/chair-realistic.webp";
import sofaLeftRealisticUrl from "./furniture/sofa-realistic-left.webp";
import sofaMidRealisticUrl from "./furniture/sofa-realistic-mid.webp";
import sofaRightRealisticUrl from "./furniture/sofa-realistic-right.webp";
import plantRealisticUrl from "./furniture/plant-realistic.webp";
import bookshelfRealisticUrl from "./furniture/bookshelf-realistic.webp";
import coffeeTableRealisticUrl from "./furniture/coffeetable-realistic.webp";
import counterRealisticUrl from "./furniture/counter-realistic.webp";
import coffeeMachineRealisticUrl from "./furniture/coffeemachine-realistic.webp";

/** 텍스처 URL 맵 */
export const TEXTURE_URLS = {
  woodFloor: woodFloorUrl,
  woodFloorAo: woodFloorAoUrl,
  woodFloorNormal: woodFloorNormalUrl,
  wallPlaster: wallPlasterUrl,
  rugFabric: rugFabricUrl,
  rugFabricPink: rugFabricPinkUrl,
} as const;

/** 가구 스프라이트 URL 맵 */
export const FURNITURE_URLS = {
  desk: deskRealisticUrl,
  chair: chairRealisticUrl,
  sofaLeft: sofaLeftRealisticUrl,
  sofaMid: sofaMidRealisticUrl,
  sofaRight: sofaRightRealisticUrl,
  plant: plantRealisticUrl,
  bookshelf: bookshelfRealisticUrl,
  coffeeTable: coffeeTableRealisticUrl,
  counter: counterRealisticUrl,
  coffeeMachine: coffeeMachineRealisticUrl,
} as const;

export type TextureKey = keyof typeof TEXTURE_URLS;
export type FurnitureKey = keyof typeof FURNITURE_URLS;
