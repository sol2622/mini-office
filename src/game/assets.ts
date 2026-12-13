// 포토리얼 에셋 로더: 텍스처와 가구 스프라이트를 lazy하게 로드해요.
// 상 품질에서만 로드하고, 품질을 바꾸면 해제해요.

import { Texture, Assets } from "pixi.js";

const TEXTURE_BASE = "/assets/textures";
const FURNITURE_BASE = "/assets/furniture";

/** 로드 가능한 텍스처 목록 */
export const TEXTURE_MANIFEST = {
  woodFloor: `${TEXTURE_BASE}/wood-floor.webp`,
  woodFloorNormal: `${TEXTURE_BASE}/wood-floor-normal.webp`,
  woodFloorAO: `${TEXTURE_BASE}/wood-floor-ao.webp`,
  wallPlaster: `${TEXTURE_BASE}/wall-plaster.webp`,
  rugFabric: `${TEXTURE_BASE}/rug-fabric.webp`,
  rugFabricPink: `${TEXTURE_BASE}/rug-fabric-pink.webp`,
} as const;

export const FURNITURE_MANIFEST = {
  desk: `${FURNITURE_BASE}/desk.webp`,
  chair: `${FURNITURE_BASE}/chair.webp`,
  plant: `${FURNITURE_BASE}/plant.webp`,
  sofaLeft: `${FURNITURE_BASE}/sofa-left.webp`,
  sofaMid: `${FURNITURE_BASE}/sofa-mid.webp`,
  sofaRight: `${FURNITURE_BASE}/sofa-right.webp`,
  bookshelf: `${FURNITURE_BASE}/bookshelf.webp`,
} as const;

export type TextureKey = keyof typeof TEXTURE_MANIFEST;
export type FurnitureKey = keyof typeof FURNITURE_MANIFEST;

/** 로드된 텍스처 캐시 */
let loadedTextures: Map<string, Texture> = new Map();
let loading = false;
let loaded = false;

/** 모든 고품질 에셋을 미리 로드해요 (상 품질 전환 시 한 번만) */
export async function preloadHighQualityAssets(): Promise<void> {
  if (loaded || loading) return;
  loading = true;
  
  try {
    const allPaths = [...Object.values(TEXTURE_MANIFEST), ...Object.values(FURNITURE_MANIFEST)];
    
    // Assets.load는 같은 경로를 중복 로드하지 않아요
    for (const path of allPaths) {
      try {
        const tex = await Assets.load<Texture>(path);
        loadedTextures.set(path, tex);
      } catch (e) {
        console.warn(`Failed to load asset: ${path}`, e);
      }
    }
    
    loaded = true;
  } finally {
    loading = false;
  }
}

/** 특정 텍스처를 가져와요. 로드되지 않았으면 null */
export function getTexture(key: TextureKey): Texture | null {
  const path = TEXTURE_MANIFEST[key];
  return loadedTextures.get(path) ?? null;
}

/** 특정 가구 텍스처를 가져와요. 로드되지 않았으면 null */
export function getFurnitureTexture(key: FurnitureKey): Texture | null {
  const path = FURNITURE_MANIFEST[key];
  return loadedTextures.get(path) ?? null;
}

/** 로드 여부 확인 */
export function areAssetsLoaded(): boolean {
  return loaded;
}

/** 로딩 중 여부 확인 */
export function areAssetsLoading(): boolean {
  return loading;
}

/** 모든 고품질 에셋을 해제해요 (품질 전환 시) */
export function unloadHighQualityAssets(): void {
  for (const path of loadedTextures.keys()) {
    Assets.unload(path);
  }
  loadedTextures.clear();
  loaded = false;
}

/** 텍스처를 isometric 마름모로 클리핑해서 그려요 */
export function drawTextureToIsometricTile(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  x: number,
  y: number,
  tileW: number,
  tileH: number
): void {
  ctx.save();
  
  // 마름모 클리핑 패스
  ctx.beginPath();
  ctx.moveTo(x + tileW / 2, y);           // top
  ctx.lineTo(x + tileW, y + tileH / 2);   // right
  ctx.lineTo(x + tileW / 2, y + tileH);   // bottom
  ctx.lineTo(x, y + tileH / 2);           // left
  ctx.closePath();
  ctx.clip();
  
  // 텍스처를 클리핑된 영역에 그려요
  ctx.drawImage(img, x, y, tileW, tileH);
  
  ctx.restore();
}

/** 이미지를 Canvas에 로드해요 */
export function loadImageToCanvas(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}
