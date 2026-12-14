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

/** 상 전용 실사 가구 스프라이트 미리 로드 */
export async function preloadFurnitureSprites(): Promise<void> {
  if (furnitureLoaded || furnitureLoading) return;
  furnitureLoading = true;
  try {
    const entries = Object.entries(FURNITURE_URLS) as [FurnitureKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          furnitureCache.set(key, await loadImage(url));
        } catch (e) {
          console.warn(`Failed to load furniture: ${key}`, e);
        }
      }),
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

export function areFurnitureLoaded(): boolean {
  return furnitureLoaded;
}

export function areFurnitureLoading(): boolean {
  return furnitureLoading;
}

/** 고품질 텍스처 해제 */
export function unloadPhotorealTextures(): void {
  textureCache.clear();
  texturesLoaded = false;
}

export function unloadFurnitureSprites(): void {
  furnitureCache.clear();
  furnitureLoaded = false;
}

/** 텍스처 가져오기 */
export function getTextureImage(key: TextureKey): HTMLImageElement | null {
  return textureCache.get(key) ?? null;
}

export function getFurnitureImage(key: FurnitureKey): HTMLImageElement | null {
  return furnitureCache.get(key) ?? null;
}

/**
 * 바닥 UV 사각형(u0,v0)–(u1,v1)을 아이소 평행사변형에 아핀 매핑해서 텍스처를 그려요.
 * (축정렬 blit + 마름모 클립은 나뭇결이 화면축으로 남고 타일이 어긋나서 쓰지 않아요.)
 */
function drawTexturedIsoQuad(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  toneAdjust = 0,
): void {
  const top = toScreen(u0 * TILE, v0 * TILE);
  const right = toScreen(u1 * TILE, v0 * TILE);
  const left = toScreen(u0 * TILE, v1 * TILE);
  const a = right.x - top.x;
  const b = right.y - top.y;
  const c = left.x - top.x;
  const d = left.y - top.y;

  ctx.save();
  ctx.transform(a, b, c, d, top.x, top.y);
  // 살짝 키워 타일 사이 틈을 메워요
  ctx.drawImage(img, sx, sy, sw, sh, -0.02, -0.02, 1.04, 1.04);
  if (toneAdjust !== 0) {
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle =
      toneAdjust > 0
        ? `rgba(255, 242, 220, ${toneAdjust})`
        : `rgba(45, 22, 12, ${-toneAdjust})`;
    ctx.fillRect(0, 0, 1, 1);
  }
  ctx.restore();
}

/** 한 타일(1×1) 나무 바닥 */
function drawIsoTile(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  u: number,
  v: number,
  toneAdjust = 0,
): void {
  const sx = ((((u % 4) + 4) % 4) * img.width) / 4;
  const sy = ((((v % 4) + 4) % 4) * img.height) / 4;
  const sw = img.width / 4;
  const sh = img.height / 4;
  drawTexturedIsoQuad(ctx, img, u, v, u + 1, v + 1, sx, sy, sw, sh, toneAdjust);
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

  // 바닥 테두리선 (올바른 아이소 꼭짓점)
  ctx.strokeStyle = "rgba(176, 126, 76, 0.22)";
  ctx.lineWidth = 0.5;
  for (let v = v0; v < v1; v++) {
    for (let u = u0; u < u1; u++) {
      const top = toScreen(u * TILE, v * TILE);
      const right = toScreen((u + 1) * TILE, v * TILE);
      const bottom = toScreen((u + 1) * TILE, (v + 1) * TILE);
      const left = toScreen(u * TILE, (v + 1) * TILE);
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(right.x, right.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(left.x, left.y);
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

    const fillRug = (
      img: HTMLImageElement,
      x0: number,
      y0: number,
      x1: number,
      y1: number,
    ) => {
      const wu = Math.max(0.001, x1 - x0);
      const hv = Math.max(0.001, y1 - y0);
      const top = toScreen(x0 * TILE, y0 * TILE);
      const right = toScreen(x1 * TILE, y0 * TILE);
      const left = toScreen(x0 * TILE, y1 * TILE);
      const a = right.x - top.x;
      const b = right.y - top.y;
      const c = left.x - top.x;
      const d = left.y - top.y;
      ctx.save();
      ctx.transform(a, b, c, d, top.x, top.y);
      // 타일마다 패브릭이 반복되도록 UV 공간에 나눠 그려요
      const tilesU = Math.max(1, Math.ceil(wu));
      const tilesV = Math.max(1, Math.ceil(hv));
      for (let iv = 0; iv < tilesV; iv++) {
        for (let iu = 0; iu < tilesU; iu++) {
          ctx.drawImage(
            img,
            0,
            0,
            img.width,
            img.height,
            iu / tilesU,
            iv / tilesV,
            1 / tilesU,
            1 / tilesV,
          );
        }
      }
      ctx.restore();
    };

    fillRug(rugImg, r.x + 0.15, r.y + 0.15, r.x + r.w - 0.15, r.y + r.h - 0.15);
    fillRug(rugPinkImg, r.x + 1.6, r.y + 1.6, r.x + r.w - 1.6, r.y + r.h - 1.6);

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

/** 창문에서 들어오는 따뜻한 바닥 워시 (상 품질 전용, 끊김 없는 연속 빛) */
export function drawWarmWindowLight(ctx: CanvasRenderingContext2D): void {
  const { u0, v0, u1, v1 } = ROOM;

  ctx.save();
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

  for (const win of FURNITURE.filter((f) => f.kind === "window")) {
    // 창 전체 폭에서 바닥으로 이어지는 한 덩어리 사다리꼴 (중간 가로 끊김 없음)
    const near0 = toScreen((win.x + 0.15) * TILE, (v0 + 0.15) * TILE);
    const near1 = toScreen((win.x + win.w - 0.15) * TILE, (v0 + 0.15) * TILE);
    const far0 = toScreen((win.x + 0.15 + 2.2) * TILE, (v0 + 5.8) * TILE);
    const far1 = toScreen((win.x + win.w - 0.15 + 2.2) * TILE, (v0 + 5.8) * TILE);
    const mid0 = toScreen((win.x + win.w / 2) * TILE, (v0 + 0.2) * TILE);
    const mid1 = toScreen((win.x + win.w / 2 + 2.2) * TILE, (v0 + 5.8) * TILE);

    const gradient = ctx.createLinearGradient(mid0.x, mid0.y, mid1.x, mid1.y);
    gradient.addColorStop(0, "rgba(255, 248, 220, 0.32)");
    gradient.addColorStop(0.55, "rgba(255, 245, 200, 0.16)");
    gradient.addColorStop(1, "rgba(255, 245, 200, 0)");

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(near0.x, near0.y);
    ctx.lineTo(near1.x, near1.y);
    ctx.lineTo(far1.x, far1.y);
    ctx.lineTo(far0.x, far0.y);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/** 벽 평행사변형에 텍스처를 아핀 매핑해요 */
function drawTexturedWallQuad(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  p00: { x: number; y: number },
  p10: { x: number; y: number },
  p01: { x: number; y: number },
  tilesU: number,
  tilesV: number,
  shadeOverlay = 0,
): void {
  const a = p10.x - p00.x;
  const b = p10.y - p00.y;
  const c = p01.x - p00.x;
  const d = p01.y - p00.y;
  ctx.save();
  ctx.transform(a, b, c, d, p00.x, p00.y);
  const tu = Math.max(1, Math.ceil(tilesU));
  const tv = Math.max(1, Math.ceil(tilesV));
  for (let iv = 0; iv < tv; iv++) {
    for (let iu = 0; iu < tu; iu++) {
      ctx.drawImage(img, 0, 0, img.width, img.height, iu / tu, iv / tv, 1 / tu, 1 / tv);
    }
  }
  if (shadeOverlay > 0) {
    ctx.fillStyle = `rgba(80, 40, 55, ${shadeOverlay})`;
    ctx.fillRect(0, 0, 1, 1);
  }
  // 따뜻한 하이라이트
  const g = ctx.createLinearGradient(0, 0, 0, 1);
  g.addColorStop(0, "rgba(255, 250, 245, 0.12)");
  g.addColorStop(0.35, "rgba(255, 240, 230, 0.04)");
  g.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
}

/** 포토리얼 벽 텍스처를 그려요 (상 품질 전용) */
export function drawPhotorealWalls(ctx: CanvasRenderingContext2D): boolean {
  const wallImg = getTextureImage("wallPlaster");
  if (!wallImg) return false;

  const { u0, v0, u1, v1 } = ROOM;
  const H = WALL_H;

  // 오른쪽 벽 (v = v0): u 방향 × 높이
  drawTexturedWallQuad(
    ctx,
    wallImg,
    toScreen(u0 * TILE, v0 * TILE, H),
    toScreen(u1 * TILE, v0 * TILE, H),
    toScreen(u0 * TILE, v0 * TILE, 0),
    u1 - u0,
    H / 32,
    0.02,
  );

  // 왼쪽 벽 (u = u0): 약간 어둡게
  drawTexturedWallQuad(
    ctx,
    wallImg,
    toScreen(u0 * TILE, v0 * TILE, H),
    toScreen(u0 * TILE, v1 * TILE, H),
    toScreen(u0 * TILE, v0 * TILE, 0),
    v1 - v0,
    H / 32,
    0.1,
  );

  return true;
}
