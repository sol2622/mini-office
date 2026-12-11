// 아이소메트릭 오피스 배경(뒤쪽 벽 두 면, 마름모 바닥, 러그, 벽걸이)과 가구를 코드로 그려요.
// 외부 이미지 없이 Canvas 2D 다각형으로만 그려요.
import { FURNITURE, TILE, type Furniture } from "../shared/map";
import { FLOOR_THICK, ROOM, VIEW_H, VIEW_W, WALL_H, toScreen } from "./iso";

/** 캔버스 해상도 배율(선명하게 그리고 스프라이트에서 1/R로 줄여요) */
export const ART_RES = 2;
const R = ART_RES;
const HALF_W = TILE; // 마름모 반폭(화면 px)
const HALF_H = TILE / 2; // 마름모 반높이
const LINE = "rgba(74, 44, 60, 0.55)";

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `#${((1 << 24) | (ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).slice(1)}`;
}

type Pt = { x: number; y: number };
type Proj = (a: number, b: number, z: number) => Pt;

/** a(바닥 x, 타일), b(바닥 y, 타일), z(높이 px) 공간에 다각형을 그려 주는 도우미 */
class Painter {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly P: Proj,
  ) {}
  poly(pts: Pt[], fill: string, stroke: string | null = LINE) {
    const c = this.ctx;
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 1;
      c.stroke();
    }
  }
  /** 바닥과 나란한 사각형(윗면) */
  top(a0: number, b0: number, a1: number, b1: number, z: number, fill: string, stroke: string | null = LINE) {
    const P = this.P;
    this.poly([P(a0, b0, z), P(a1, b0, z), P(a1, b1, z), P(a0, b1, z)], fill, stroke);
  }
  /** 화면 왼쪽 아래를 보는 면(b = 일정) */
  faceL(b: number, a0: number, a1: number, z0: number, z1: number, fill: string, stroke: string | null = LINE) {
    const P = this.P;
    this.poly([P(a0, b, z0), P(a1, b, z0), P(a1, b, z1), P(a0, b, z1)], fill, stroke);
  }
  /** 화면 오른쪽 아래를 보는 면(a = 일정) */
  faceR(a: number, b0: number, b1: number, z0: number, z1: number, fill: string, stroke: string | null = LINE) {
    const P = this.P;
    this.poly([P(a, b0, z0), P(a, b1, z0), P(a, b1, z1), P(a, b0, z1)], fill, stroke);
  }
  /** 상자: 보이는 세 면(왼쪽 앞, 오른쪽 앞, 윗면) */
  box(a0: number, b0: number, a1: number, b1: number, z0: number, z1: number, col: string) {
    this.faceL(b1, a0, a1, z0, z1, col);
    this.faceR(a1, b0, b1, z0, z1, shade(col, -0.18));
    this.top(a0, b0, a1, b1, z1, shade(col, 0.18));
  }
  blob(a: number, b: number, z: number, r: number, fill: string) {
    const p = this.P(a, b, z);
    const c = this.ctx;
    c.beginPath();
    c.ellipse(p.x, p.y, r, r * 0.85, 0, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = LINE;
    c.lineWidth = 1;
    c.stroke();
  }
}

function mk(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * R);
  c.height = Math.ceil(h * R);
  const ctx = c.getContext("2d")!;
  ctx.scale(R, R);
  ctx.lineJoin = "round";
  return { c, ctx };
}

/** 월드 좌표(타일, 높이 px) → 배경 캔버스 좌표 */
const worldProj: Proj = (a, b, z) => toScreen(a * TILE, b * TILE, z);

/** 벽(두 면), 바닥, 러그, 벽걸이(창문·화이트보드)까지 한 장에 그린 배경 */
export function drawBackground(): HTMLCanvasElement {
  const { c, ctx } = mk(VIEW_W, VIEW_H);
  const g = new Painter(ctx, worldProj);
  const { u0, v0, u1, v1 } = ROOM;
  const H = WALL_H;
  const T = 0.3; // 벽 두께(타일)

  // 바닥 옆면(두께)
  g.faceL(v1, u0, u1, -FLOOR_THICK, 0, "#c99a62");
  g.faceR(u1, v0, v1, -FLOOR_THICK, 0, "#b3854f");
  // 마루 타일
  for (let v = v0; v < v1; v++)
    for (let u = u0; u < u1; u++) {
      g.top(u, v, u + 1, v + 1, 0, (u + v) % 2 ? "#eac793" : "#e3bb83", "rgba(176, 126, 76, 0.35)");
      // 나뭇결(바닥 x축과 나란한 판자 줄)
      g.top(u + 0.06, v + 0.48, u + 0.94, v + 0.52, 0, "rgba(201, 150, 96, 0.45)", null);
    }
  // 러그
  for (const r of FURNITURE.filter((f) => f.kind === "rug")) {
    g.top(r.x + 0.15, r.y + 0.15, r.x + r.w - 0.15, r.y + r.h - 0.15, 0, "#b7e3e4", "rgba(80, 140, 150, 0.6)");
    ctx.setLineDash([5, 4]);
    g.top(r.x + 0.5, r.y + 0.5, r.x + r.w - 0.5, r.y + r.h - 0.5, 0, "rgba(0,0,0,0)", "#ffffff");
    ctx.setLineDash([]);
    g.top(r.x + 1.6, r.y + 1.6, r.x + r.w - 1.6, r.y + r.h - 1.6, 0, "#ffd1e0", null);
  }

  // 뒤쪽 오른편 벽(바닥 y = v0 평면)
  g.faceL(v0, u0, u1, 0, H, "#fde3ea");
  for (let u = u0; u < u1; u += 0.5) g.faceL(v0, u, u + 0.25, 0, H, "#fbd5df", null);
  for (let u = u0 + 0.25; u < u1; u += 1) for (let z = 18; z < H - 10; z += 26) g.faceL(v0, u, u + 0.06, z, z + 3, "#ffffff", null);
  // 뒤쪽 왼편 벽(바닥 x = u0 평면) - 빛을 덜 받아 살짝 어둡게
  g.faceR(u0, v0, v1, 0, H, "#f7d3de");
  for (let v = v0; v < v1; v += 0.5) g.faceR(u0, v, v + 0.25, 0, H, "#f2c6d3", null);
  for (let v = v0 + 0.25; v < v1; v += 1) for (let z = 18; z < H - 10; z += 26) g.faceR(u0, v, v + 0.06, z, z + 3, "#fff4f7", null);
  // 걸레받이
  g.faceL(v0, u0, u1, 0, 8, "#b98a5b");
  g.faceR(u0, v0, v1, 0, 8, "#a87a4d");
  // 벽 윗면(두께)과 끝면
  g.top(u0 - T, v0 - T, u1, v0, H, "#f2c4d0");
  g.top(u0 - T, v0, u0, v1, H, "#f2c4d0");
  g.faceR(u1, v0 - T, v0, -FLOOR_THICK, H, "#e2a9ba");
  g.faceL(v1, u0 - T, u0, -FLOOR_THICK, H, "#ecb8c7");
  // 벽 모서리 선
  g.poly([worldProj(u0, v0, 0), worldProj(u0, v0, H)], "rgba(0,0,0,0)", "rgba(150, 90, 110, 0.5)");

  // 벽걸이: 창문, 화이트보드 (지도에서 y=0 줄에 있는 것들을 뒤 오른편 벽에 걸어요)
  for (const it of FURNITURE) {
    const a0 = it.x;
    const a1 = it.x + it.w;
    if (it.kind === "window") {
      g.faceL(v0, a0 + 0.05, a1 - 0.05, 30, 92, "#ffffff");
      g.faceL(v0, a0 + 0.18, a1 - 0.18, 37, 85, "#a8dcff");
      g.faceL(v0, a0 + 0.35, a0 + 0.8, 70, 76, "#ffffff", null); // 구름
      g.faceL(v0, a1 - 0.9, a1 - 0.45, 52, 57, "#ffffff", null);
      g.faceL(v0, (a0 + a1) / 2 - 0.03, (a0 + a1) / 2 + 0.03, 37, 85, "#ffffff", null);
      g.faceL(v0, a0 + 0.18, a1 - 0.18, 60, 62, "#ffffff", null);
      g.faceL(v0, a0 - 0.1, a0 + 0.12, 28, 96, "#ffc1da"); // 커튼
      g.faceL(v0, a1 - 0.12, a1 + 0.1, 28, 96, "#ffc1da");
    }
    if (it.kind === "whiteboard") {
      g.faceL(v0, a0 + 0.1, a1 - 0.1, 26, 86, "#9aa3b2");
      g.faceL(v0, a0 + 0.2, a1 - 0.2, 30, 82, "#ffffff");
      g.faceL(v0, a0 + 0.45, a0 + 1.4, 70, 72, "#4f86c6", null);
      g.faceL(v0, a0 + 0.45, a0 + 2.0, 60, 62, "#e94f4f", null);
      g.faceL(v0, a0 + 0.45, a0 + 1.1, 50, 52, "#5dbb63", null);
      g.faceL(v0, a1 - 1.5, a1 - 0.6, 46, 74, "#ffd25e");
      g.faceL(v0, a1 - 1.25, a1 - 0.85, 54, 66, "#ff9ec4", null);
      g.faceL(v0, a0 + 0.2, a1 - 0.2, 24, 27, "#9aa3b2"); // 펜 받침
      g.faceL(v0, a0 + 0.6, a0 + 0.9, 27, 29, "#e94f4f", null);
    }
  }
  // 왼편 벽 장식: 액자와 시계
  g.faceR(u0, 5.2, 7.0, 40, 82, "#b07a4a");
  g.faceR(u0, 5.35, 6.85, 45, 77, "#ffe9a8");
  g.faceR(u0, 5.6, 6.1, 50, 64, "#ff9ec4", null);
  g.faceR(u0, 6.2, 6.6, 52, 70, "#7fd387", null);
  const clock = worldProj(u0, 10.5, 66);
  ctx.save();
  ctx.translate(clock.x, clock.y);
  ctx.transform(1, 0.5, 0, 1, 0, 0); // 벽 평면에 맞게 기울이기
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#e9739f";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = "#2a1f2e";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -9);
  ctx.moveTo(0, 0);
  ctx.lineTo(6, 2);
  ctx.stroke();
  ctx.restore();
  return c;
}

export interface FurnitureArt {
  /** 사람보다 뒤에 그려지는 층 */
  canvas: HTMLCanvasElement;
  /** 사람보다 앞에 그려지는 층(의자·소파 등받이처럼 앉은 사람을 가리는 부분) */
  front?: HTMLCanvasElement;
  /** 캔버스 왼쪽 위 → 가구 바닥 꼭짓점(x, y 타일 모서리)까지 거리(화면 px) */
  anchorX: number;
  anchorY: number;
  /** 같은 깊이일 때 순서 보정 */
  depthBias?: number;
}

const WOOD = "#b07a4a";
const WOOD_D = "#8a5a33";
const WOOD_L = "#d9a46c";

/** 가구 한 개의 아이소 그림. 바닥 footprint(w x h 타일)를 마름모로 투영하고 위로 top px 여유를 둬요. */
function isoArt(it: Furniture, top: number, back: (g: Painter) => void, front?: (g: Painter) => void, depthBias = 0): FurnitureArt {
  const w = (it.w + it.h) * HALF_W;
  const h = (it.w + it.h) * HALF_H + top + 2;
  const P: Proj = (a, b, z) => ({ x: (it.h + a - b) * HALF_W, y: top + (a + b) * HALF_H - z });
  const b = mk(w, h);
  back(new Painter(b.ctx, P));
  let f: HTMLCanvasElement | undefined;
  if (front) {
    const m = mk(w, h);
    front(new Painter(m.ctx, P));
    f = m.c;
  }
  return { canvas: b.c, front: f, anchorX: it.h * HALF_W, anchorY: top, depthBias };
}

/** 가구 하나를 그려요. 같은 종류는 크기만 다르고 그림 규칙이 같아요. */
function drawFurniture(it: Furniture): FurnitureArt | null {
  const W = it.w;
  const D = it.h;
  switch (it.kind) {
    case "desk":
      return isoArt(it, 64, (g) => {
        g.box(0.1, 0.12, W - 0.1, 0.24, 6, 26, WOOD); // 뒤판
        g.box(0.08, 0.12, 0.2, D - 0.1, 0, 26, WOOD_D);
        g.box(W - 0.2, 0.12, W - 0.08, D - 0.1, 0, 26, WOOD_D);
        g.box(0, 0, W, D, 26, 31, WOOD_L); // 상판
        for (const m of [0.22, W / 2 + 0.18]) {
          g.box(m + 0.24, 0.2, m + 0.36, 0.3, 31, 37, "#3b3f4e");
          g.box(m, 0.14, m + 0.6, 0.24, 37, 58, "#3b3f4e");
          g.faceL(0.24, m + 0.05, m + 0.55, 40, 55, "#7ec8ff", null);
          g.faceL(0.24, m + 0.08, m + 0.25, 50, 54, "#c9ecff", null);
          g.box(m + 0.05, 0.5, m + 0.55, 0.68, 31, 33, "#f4f4f4"); // 키보드
        }
        g.box(W / 2 - 0.06, 0.62, W / 2 + 0.06, 0.74, 31, 38, "#ff8fb1"); // 머그
      });
    case "chair":
      return isoArt(
        it,
        44,
        (g) => {
          g.box(0.25, 0.46, 0.75, 0.54, 0, 3, "#3b3f4e");
          g.box(0.46, 0.25, 0.54, 0.75, 0, 3, "#3b3f4e");
          g.box(0.45, 0.45, 0.55, 0.55, 3, 12, "#3b3f4e");
          g.box(0.15, 0.15, 0.85, 0.85, 12, 17, "#7d89ec"); // 방석
        },
        (g) => {
          g.box(0.47, 0.84, 0.53, 0.9, 12, 20, "#3b3f4e");
          g.box(0.16, 0.86, 0.84, 0.96, 20, 38, "#4a55b8"); // 등받이(화면 앞쪽)
        },
      );
    case "sofa": {
      const leftEnd = it.id === "sofa1";
      const rightEnd = it.id === "sofa5";
      return isoArt(
        it,
        44,
        (g) => {
          g.box(0, 0.08, 1, 0.92, 0, 14, "#ff9ec4"); // 방석
          g.top(0.08, 0.16, 0.92, 0.6, 14, "#ffc1da", null);
          if (leftEnd) g.box(0, 0.08, 0.18, 0.92, 14, 24, "#d9608c");
        },
        (g) => {
          g.box(0, 0.72, 1, 0.96, 14, 36, "#e9739f"); // 등받이(화면 앞쪽)
          g.faceL(0.96, 0.45, 0.55, 18, 32, "#f58ab3", null);
          if (rightEnd) g.box(0.82, 0.08, 1, 0.96, 14, 26, "#d9608c");
        },
      );
    }
    case "coffeeTable":
      return isoArt(it, 34, (g) => {
        for (const [a, b] of [
          [0.15, 0.15],
          [W - 0.25, 0.15],
          [0.15, D - 0.25],
          [W - 0.25, D - 0.25],
        ])
          g.box(a, b, a + 0.1, b + 0.1, 0, 14, WOOD_D);
        g.box(0.05, 0.05, W - 0.05, D - 0.05, 14, 19, WOOD_L);
        g.box(0.4, 0.35, 0.58, 0.53, 19, 26, "#ffffff"); // 컵
        g.top(0.43, 0.38, 0.55, 0.5, 26, "#7a4a2a", null);
        g.box(W - 0.9, 0.3, W - 0.3, 0.7, 19, 21, "#ffd25e"); // 과자 접시
        g.blob(W - 0.6, 0.5, 24, 4, "#e98a5b");
        g.box(W / 2 - 0.1, 0.4, W / 2 + 0.1, 0.6, 19, 25, "#e98a5b"); // 작은 화분
        g.blob(W / 2, 0.5, 31, 6, "#5dbb63");
      });
    case "counter":
      return isoArt(it, 46, (g) => {
        g.box(0, 0, W, D, 0, 38, "#cfd8e3");
        for (let i = 0; i < W; i++) {
          g.faceL(D, i + 0.08, i + 0.92, 4, 34, "#e2e9f1");
          g.faceL(D, i + 0.78, i + 0.84, 18, 26, "#8a97a8", null);
        }
        g.box(-0.02, -0.02, W + 0.02, D + 0.02, 38, 42, "#f3efe6"); // 상판
      });
    case "coffeeMachine":
      return isoArt(
        it,
        96,
        (g) => {
          g.box(0.18, 0.15, 0.82, 0.78, 42, 86, "#3b3f4e");
          g.faceL(0.78, 0.24, 0.76, 74, 83, "#e94f4f");
          g.faceL(0.78, 0.3, 0.4, 77, 80, "#ffd25e", null);
          g.faceL(0.78, 0.3, 0.7, 46, 68, "#22252e");
          g.box(0.42, 0.62, 0.58, 0.78, 44, 52, "#ffffff"); // 컵
          g.top(0.44, 0.64, 0.56, 0.76, 52, "#7a4a2a", null);
        },
        undefined,
        2, // 카운터 위에 올라가 있어서 카운터보다 앞에
      );
    case "plant":
      return isoArt(it, 60, (g) => {
        g.box(0.3, 0.3, 0.7, 0.7, 0, 16, "#e98a5b");
        g.box(0.26, 0.26, 0.74, 0.74, 16, 19, "#f4a37a");
        g.blob(0.5, 0.5, 28, 11, "#5dbb63");
        g.blob(0.3, 0.6, 36, 9, "#43a24f");
        g.blob(0.65, 0.35, 40, 9, "#4fae5a");
        g.blob(0.45, 0.45, 48, 8, "#7fd387");
      });
    case "bookshelf":
      return isoArt(it, 92, (g) => {
        g.box(0, 0.1, W, D - 0.05, 0, 84, WOOD);
        const colors = ["#e94f4f", "#4f86c6", "#ffd25e", "#5dbb63", "#8e5cc8", "#ff9ec4", "#ffffff"];
        const fb = D - 0.05;
        for (const [k, z] of [6, 32, 58].entries()) {
          g.faceL(fb, 0.08, W - 0.08, z, z + 22, WOOD_D, null);
          for (let a = 0.14, i = k * 5; a < W - 0.2; a += 0.15, i++) {
            const hgt = i % 3 === 0 ? 14 : 18;
            g.faceL(fb, a, a + 0.11, z + 1, z + hgt, colors[i % colors.length]);
          }
        }
      });
    case "window":
    case "whiteboard":
    case "rug":
      return null; // 배경에 같이 그려요
  }
}

const furnitureCache = new Map<string, FurnitureArt | null>();
/** 같은 종류·크기(소파는 양 끝 모양까지)면 그림이 같아서 한 번만 그려요. */
function furnitureKey(it: Furniture): string {
  const variant = it.kind === "sofa" ? (it.id === "sofa1" ? "L" : it.id === "sofa5" ? "R" : "M") : "";
  return `${it.kind}:${it.w}x${it.h}${variant}`;
}
export function cachedFurnitureArt(it: Furniture): { key: string; art: FurnitureArt } | null {
  const key = furnitureKey(it);
  if (!furnitureCache.has(key)) furnitureCache.set(key, drawFurniture(it));
  const art = furnitureCache.get(key);
  return art ? { key, art } : null;
}
