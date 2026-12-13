// 포토리얼 그래픽: CC0 텍스처를 사용한 고품질 렌더링
// 상 품질에서만 로드하고, 중·하에서는 기존 절차적 그래픽을 사용해요.
// Vite를 통해 import하여 콘텐츠 해시가 포함된 URL을 얻어요.
import { FURNITURE, TILE } from "../shared/map";
import { ROOM, WALL_H, toScreen } from "./iso";
import { TEXTURE_URLS, FURNITURE_URLS, type TextureKey, type FurnitureKey } from "../assets";

/** 로드된 이미지 캐시 */
const textureCache = new Map<string, HTMLImageElement>();
const furnitureCache = new Map<string, HTMLImageElement>();
let texturesLoading = false;
let texturesLoaded = false;
let furnitureLoading = false;
let furnitureLoaded = false;

/** 이미지 로드 헬퍼 */
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load: ${url}`));
    img.src = url;
  });
}

/** 모든 고품질 텍스처를 미리 로드해요 */
export async function preloadPhotorealTextures(): Promise<void> {
  if (texturesLoaded || texturesLoading) return;
  texturesLoading = true;
  
  try {
    const entries = Object.entries(TEXTURE_URLS) as [TextureKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const img = await loadImage(url);
          textureCache.set(key, img);
        } catch (e) {
          console.warn(`Failed to load texture: ${key}`, e);
        }
      })
    );
    texturesLoaded = true;
  } finally {
    texturesLoading = false;
  }
}

/** 모든 가구 스프라이트를 미리 로드해요 */
export async function preloadFurnitureSprites(): Promise<void> {
  if (furnitureLoaded || furnitureLoading) return;
  furnitureLoading = true;
  
  try {
    const entries = Object.entries(FURNITURE_URLS) as [FurnitureKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const img = await loadImage(url);
          furnitureCache.set(key, img);
        } catch (e) {
          console.warn(`Failed to load furniture: ${key}`, e);
        }
      })
    );
    furnitureLoaded = true;
  } finally {
    furnitureLoading = false;
  }
}

/** 텍스처 로드 여부 */
export function areTexturesLoaded(): boolean {
  return texturesLoaded;
}

/** 텍스처 로딩 중 여부 */
export function areTexturesLoading(): boolean {
  return texturesLoading;
}

/** 가구 스프라이트 로드 여부 */
export function areFurnitureLoaded(): boolean {
  return furnitureLoaded;
}

/** 가구 스프라이트 로딩 중 여부 */
export function areFurnitureLoading(): boolean {
  return furnitureLoading;
}

/** 고품질 텍스처 해제 */
export function unloadPhotorealTextures(): void {
  textureCache.clear();
  texturesLoaded = false;
}

/** 가구 스프라이트 해제 */
export function unloadFurnitureSprites(): void {
  furnitureCache.clear();
  furnitureLoaded = false;
}

/** 텍스처 가져오기 */
export function getTextureImage(key: TextureKey): HTMLImageElement | null {
  return textureCache.get(key) ?? null;
}

/** 가구 스프라이트 가져오기 */
export function getFurnitureImage(key: FurnitureKey): HTMLImageElement | null {
  return furnitureCache.get(key) ?? null;
}

/** 텍스처를 isometric 마름모 타일에 그려요 */
function drawIsoTile(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  u: number,
  v: number,
  toneAdjust = 0
): void {
  const tileW = TILE * 2;
  const tileH = TILE;
  const { x, y } = toScreen(u * TILE, v * TILE);

  ctx.save();

  // 마름모 클리핑 패스
  ctx.beginPath();
  ctx.moveTo(x + tileW / 2, y); // top
  ctx.lineTo(x + tileW, y + tileH / 2); // right
  ctx.lineTo(x + tileW / 2, y + tileH); // bottom
  ctx.lineTo(x, y + tileH / 2); // left
  ctx.closePath();
  ctx.clip();

  // 텍스처 그리기
  const sx = (u % 4) * (img.width / 4);
  const sy = (v % 4) * (img.height / 4);
  const sw = img.width / 4;
  const sh = img.height / 4;
  
  ctx.drawImage(img, sx, sy, sw, sh, x, y, tileW, tileH);

  // 톤 조절 (밝거나 어둡게)
  if (toneAdjust !== 0) {
    ctx.globalCompositeOperation = toneAdjust > 0 ? "lighter" : "darken";
    ctx.fillStyle = `rgba(255, 240, 220, ${Math.abs(toneAdjust)})`;
    ctx.fill();
  }

  ctx.restore();
}

/** 포토리얼 바닥을 그려요 (상 품질 전용) */
export function drawPhotorealFloor(ctx: CanvasRenderingContext2D): boolean {
  const woodImg = getTextureImage("woodFloor");
  if (!woodImg) return false;

  const { u0, v0, u1, v1 } = ROOM;

  // 나무 바닥 타일
  for (let v = v0; v < v1; v++) {
    for (let u = u0; u < u1; u++) {
      // 체커보드 패턴으로 약간의 톤 차이
      const tone = (u + v) % 2 ? 0.03 : -0.02;
      drawIsoTile(ctx, woodImg, u, v, tone);
    }
  }

  // 바닥 테두리선 (부드럽게)
  ctx.strokeStyle = "rgba(176, 126, 76, 0.25)";
  ctx.lineWidth = 0.5;
  for (let v = v0; v < v1; v++) {
    for (let u = u0; u < u1; u++) {
      const tileW = TILE * 2;
      const tileH = TILE;
      const { x, y } = toScreen(u * TILE, v * TILE);
      ctx.beginPath();
      ctx.moveTo(x + tileW / 2, y);
      ctx.lineTo(x + tileW, y + tileH / 2);
      ctx.lineTo(x + tileW / 2, y + tileH);
      ctx.lineTo(x, y + tileH / 2);
      ctx.closePath();
      ctx.stroke();
    }
  }

  return true;
}

/** 포토리얼 러그를 그려요 (상 품질 전용) */
export function drawPhotorealRug(ctx: CanvasRenderingContext2D): boolean {
  const rugImg = getTextureImage("rugFabric");
  const rugPinkImg = getTextureImage("rugFabricPink");
  if (!rugImg || !rugPinkImg) return false;

  for (const r of FURNITURE.filter((f) => f.kind === "rug")) {
    const P = (a: number, b: number) => toScreen(a * TILE, b * TILE);
    
    // 러그 테두리 (청록색 바깥 영역)
    const outer = [
      P(r.x + 0.15, r.y + 0.15),
      P(r.x + r.w - 0.15, r.y + 0.15),
      P(r.x + r.w - 0.15, r.y + r.h - 0.15),
      P(r.x + 0.15, r.y + r.h - 0.15),
    ];
    
    ctx.save();
    ctx.beginPath();
    outer.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.clip();

    // 패브릭 텍스처 그리기
    const bounds = {
      minX: Math.min(...outer.map((p) => p.x)),
      maxX: Math.max(...outer.map((p) => p.x)),
      minY: Math.min(...outer.map((p) => p.y)),
      maxY: Math.max(...outer.map((p) => p.y)),
    };
    
    // 청록색 패브릭을 패턴으로 채우기
    const pattern = ctx.createPattern(rugImg, "repeat");
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
    }
    
    ctx.restore();

    // 핑크색 가운데 영역
    const inner = [
      P(r.x + 1.6, r.y + 1.6),
      P(r.x + r.w - 1.6, r.y + 1.6),
      P(r.x + r.w - 1.6, r.y + r.h - 1.6),
      P(r.x + 1.6, r.y + r.h - 1.6),
    ];

    ctx.save();
    ctx.beginPath();
    inner.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.clip();

    const pinkPattern = ctx.createPattern(rugPinkImg, "repeat");
    if (pinkPattern) {
      ctx.fillStyle = pinkPattern;
      const innerBounds = {
        minX: Math.min(...inner.map((p) => p.x)),
        maxX: Math.max(...inner.map((p) => p.x)),
        minY: Math.min(...inner.map((p) => p.y)),
        maxY: Math.max(...inner.map((p) => p.y)),
      };
      ctx.fillRect(innerBounds.minX, innerBounds.minY, innerBounds.maxX - innerBounds.minX, innerBounds.maxY - innerBounds.minY);
    }
    
    ctx.restore();

    // 테두리 장식선
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.lineWidth = 1;
    const mid = [
      P(r.x + 0.5, r.y + 0.5),
      P(r.x + r.w - 0.5, r.y + 0.5),
      P(r.x + r.w - 0.5, r.y + r.h - 0.5),
      P(r.x + 0.5, r.y + r.h - 0.5),
    ];
    ctx.beginPath();
    mid.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  return true;
}

/** 가구 아래 부드러운 접지 그림자 (상·중 품질) */
export function drawContactShadows(ctx: CanvasRenderingContext2D): void {
  const { u0, v0, u1, v1 } = ROOM;

  ctx.save();

  // 바닥 영역으로 클리핑
  ctx.beginPath();
  const floorPts = [
    toScreen(u0 * TILE, v0 * TILE),
    toScreen(u1 * TILE, v0 * TILE),
    toScreen(u1 * TILE, v1 * TILE),
    toScreen(u0 * TILE, v1 * TILE),
  ];
  floorPts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();

  for (const f of FURNITURE) {
    if (!f.solid) continue;

    const cx = (f.x + f.w / 2) * TILE;
    const cy = (f.y + f.h / 2) * TILE;
    const { x, y } = toScreen(cx, cy);

    // 그림자 크기를 가구 크기에 비례하게
    const shadowW = f.w * TILE * 1.2;
    const shadowH = f.h * TILE * 0.6;

    // 부드러운 타원형 그림자
    const gradient = ctx.createRadialGradient(x, y + 5, 0, x, y + 5, Math.max(shadowW, shadowH));
    gradient.addColorStop(0, "rgba(40, 20, 30, 0.25)");
    gradient.addColorStop(0.5, "rgba(40, 20, 30, 0.12)");
    gradient.addColorStop(1, "rgba(40, 20, 30, 0)");

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(x, y + 5, shadowW, shadowH, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** 창문에서 들어오는 따뜻한 빛 (상 품질 전용) */
export function drawWarmWindowLight(ctx: CanvasRenderingContext2D): void {
  const { u0, v0, u1, v1 } = ROOM;

  ctx.save();

  // 바닥 영역으로 클리핑
  ctx.beginPath();
  const floorPts = [
    toScreen(u0 * TILE, v0 * TILE),
    toScreen(u1 * TILE, v0 * TILE),
    toScreen(u1 * TILE, v1 * TILE),
    toScreen(u0 * TILE, v1 * TILE),
  ];
  floorPts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();

  // 창문에서 들어오는 빛 영역
  for (const win of FURNITURE.filter((f) => f.kind === "window")) {
    const lightStart = toScreen((win.x + win.w / 2) * TILE, v0 * TILE, 60);
    const lightEnd = toScreen((win.x + win.w / 2) * TILE + 3 * TILE, (v0 + 5) * TILE);

    // 사다리꼴 빛줄기
    const lightPts = [
      toScreen(win.x * TILE, v0 * TILE, 85),
      toScreen((win.x + win.w) * TILE, v0 * TILE, 85),
      toScreen((win.x + win.w) * TILE + 4 * TILE, (v0 + 6) * TILE),
      toScreen(win.x * TILE + 2 * TILE, (v0 + 6) * TILE),
    ];

    const gradient = ctx.createLinearGradient(lightStart.x, lightStart.y, lightEnd.x, lightEnd.y);
    gradient.addColorStop(0, "rgba(255, 248, 220, 0.12)");
    gradient.addColorStop(0.5, "rgba(255, 245, 200, 0.06)");
    gradient.addColorStop(1, "rgba(255, 245, 200, 0)");

    ctx.fillStyle = gradient;
    ctx.beginPath();
    lightPts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/** 포토리얼 벽 텍스처를 그려요 (상 품질 전용) */
export function drawPhotorealWalls(ctx: CanvasRenderingContext2D): boolean {
  const wallImg = getTextureImage("wallPlaster");
  if (!wallImg) return false;

  const { u0, v0, u1, v1 } = ROOM;
  const H = WALL_H;

  // 오른쪽 벽 (v = v0)
  ctx.save();
  const rightWallPts = [
    toScreen(u0 * TILE, v0 * TILE, H),
    toScreen(u1 * TILE, v0 * TILE, H),
    toScreen(u1 * TILE, v0 * TILE, 0),
    toScreen(u0 * TILE, v0 * TILE, 0),
  ];
  ctx.beginPath();
  rightWallPts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();

  // 패턴으로 채우기
  const pattern = ctx.createPattern(wallImg, "repeat");
  if (pattern) {
    ctx.fillStyle = pattern;
    const bounds = {
      minX: Math.min(...rightWallPts.map((p) => p.x)),
      maxX: Math.max(...rightWallPts.map((p) => p.x)),
      minY: Math.min(...rightWallPts.map((p) => p.y)),
      maxY: Math.max(...rightWallPts.map((p) => p.y)),
    };
    ctx.fillRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
  }
  ctx.restore();

  // 왼쪽 벽 (u = u0) - 약간 어둡게
  ctx.save();
  const leftWallPts = [
    toScreen(u0 * TILE, v0 * TILE, H),
    toScreen(u0 * TILE, v1 * TILE, H),
    toScreen(u0 * TILE, v1 * TILE, 0),
    toScreen(u0 * TILE, v0 * TILE, 0),
  ];
  ctx.beginPath();
  leftWallPts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();

  if (pattern) {
    ctx.fillStyle = pattern;
    const bounds = {
      minX: Math.min(...leftWallPts.map((p) => p.x)),
      maxX: Math.max(...leftWallPts.map((p) => p.x)),
      minY: Math.min(...leftWallPts.map((p) => p.y)),
      maxY: Math.max(...leftWallPts.map((p) => p.y)),
    };
    ctx.fillRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);

    // 약간 어둡게 오버레이
    ctx.fillStyle = "rgba(0, 0, 0, 0.08)";
    ctx.fillRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
  }
  ctx.restore();

  return true;
}
