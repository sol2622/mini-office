// 아이소메트릭 오피스 배경(뒤쪽 벽 두 면, 마름모 바닥, 러그, 벽걸이)과 가구를 코드로 그려요.
// 중·하 품질은 Canvas 2D 다각형으로, 상 품질은 CC0 텍스처로 그려요.
import { FURNITURE, TILE, getMap, type Furniture, type MapId } from "../shared/map";
import { FLOOR_THICK, ROOM, VIEW_H, VIEW_W, WALL_H, toScreen } from "./iso";
import { SCONCES } from "./artfx";
import {
  areTexturesLoaded,
  areFurnitureLoaded,
  getFurnitureImage,
  drawPhotorealFloor,
  drawPhotorealRug,
  drawPhotorealWalls,
  drawContactShadows,
  drawWarmWindowLight,
} from "./photoreal";
import type { FurnitureKey } from "../assets";

/** 지금 그리고 있는 그림의 디테일 단계(0 기본 = '하', 1 = '중', 2 = '상'). drawBackground/drawFurniture가 정해요. */
let curLevel = 0;

/** 같은 입력이면 같은 값이 나오는 0~1 난수(그림이 그릴 때마다 달라지지 않게) */
function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a * 73856093 ^ b * 19349663 ^ c * 83492791, 2654435761);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return ((h >>> 0) % 10000) / 10000;
}

/** 캔버스 해상도 배율(선명하게 그리고 스프라이트에서 1/R로 줄여요) */
export const ART_RES = 2;
const R = ART_RES;
const HALF_W = TILE; // 마름모 반폭(화면 px)
const HALF_H = TILE / 2; // 마름모 반높이
const LINE = "rgba(74, 44, 60, 0.55)";
const FLOOR_BASE = "#f5cfae";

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
  /** 세로 그라데이션으로 칠한 다각형(pts 첫 두 점이 아래, 나머지가 위) */
  polyGrad(pts: Pt[], from: Pt, to: Pt, stops: [number, string][], stroke: string | null = LINE) {
    const c = this.ctx;
    const g = c.createLinearGradient(from.x, from.y, to.x, to.y);
    for (const [o, col] of stops) g.addColorStop(o, col);
    this.poly(pts, g as unknown as string, stroke);
  }
  /** 상자: 보이는 세 면(왼쪽 앞, 오른쪽 앞, 윗면). 중·상에서는 윗모서리 하이라이트, 상에서는 면에 그라데이션. */
  box(a0: number, b0: number, a1: number, b1: number, z0: number, z1: number, col: string) {
    const P = this.P;
    if (curLevel >= 2 && z1 - z0 >= 6) {
      const side = (get: (z: number) => Pt[], mid: (z: number) => Pt, c: string) =>
        this.polyGrad([...get(z0), ...get(z1).reverse()], mid(z0), mid(z1), [[0, shade(c, -0.1)], [1, shade(c, 0.1)]]);
      side((z) => [P(a0, b1, z), P(a1, b1, z)], (z) => P((a0 + a1) / 2, b1, z), col);
      side((z) => [P(a1, b0, z), P(a1, b1, z)].reverse(), (z) => P(a1, (b0 + b1) / 2, z), shade(col, -0.18));
    } else {
      this.faceL(b1, a0, a1, z0, z1, col);
      this.faceR(a1, b0, b1, z0, z1, shade(col, -0.18));
    }
    this.top(a0, b0, a1, b1, z1, shade(col, 0.18));
    if (curLevel >= 1) {
      const c = this.ctx;
      c.save();
      c.strokeStyle = curLevel >= 2 ? "rgba(255, 255, 255, 0.6)" : "rgba(255, 255, 255, 0.45)";
      c.lineWidth = 1;
      c.beginPath();
      const p0 = P(a0, b1, z1);
      const p1 = P(a1, b1, z1);
      const p2 = P(a1, b0, z1);
      c.moveTo(p0.x, p0.y);
      c.lineTo(p1.x, p1.y);
      c.lineTo(p2.x, p2.y);
      c.stroke();
      c.restore();
    }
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
  /** 테두리 없는 빛(포탈·글로우) */
  /** 면 위에 글자(가운데 정렬). plane L = b 일정한 면, R = a 일정한 면 */
  text(a: number, b: number, z: number, txt: string, px: number, color: string, plane: "L" | "R" = "L") {
    planeText(this.ctx, this.P, plane, a, b, z, txt, px, color);
  }
  glow(a: number, b: number, z: number, rx: number, ry: number, fill: string) {
    const p = this.P(a, b, z);
    const c = this.ctx;
    c.beginPath();
    c.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  }
}

/**
 * 벽·상자 면 위에 글자/도형을 올리는 도우미. 면의 가로 방향을 따라 기울여서 그려요.
 * plane "L": b 일정인 면(화면 왼쪽 아래를 봄, 글자는 +a 방향으로 읽어요).
 * plane "R": a 일정인 면(화면 오른쪽 아래를 봄, 글자는 -b 방향으로 읽어요).
 */
function planeMatrix(P: Proj, plane: "L" | "R", a: number, b: number, z: number): [number, number, number, number, number, number] {
  const o = P(a, b, z);
  const e = plane === "L" ? P(a + 1, b, z) : P(a, b - 1, z);
  return [(e.x - o.x) / TILE, (e.y - o.y) / TILE, 0, 1, o.x, o.y];
}

function planeText(ctx: CanvasRenderingContext2D, P: Proj, plane: "L" | "R", a: number, b: number, z: number, txt: string, px: number, color: string, font = "700", family = '"Malgun Gothic", "Gothic A1", sans-serif') {
  ctx.save();
  ctx.transform(...planeMatrix(P, plane, a, b, z));
  ctx.font = font + " " + px + "px " + family;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(txt, 0, 0);
  ctx.restore();
}

function planeBlob(ctx: CanvasRenderingContext2D, P: Proj, plane: "L" | "R", a: number, b: number, z: number, rx: number, ry: number, color: string) {
  ctx.save();
  ctx.transform(...planeMatrix(P, plane, a, b, z));
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/**
 * 좌우 반전(a↔b) 그리기. 앞면이 +y(S)를 보게 그린 그림을 앞면이 +x(E)를 보게 돌려 줘요.
 * (왼쪽 벽에 붙는 카운터·책장·진열장·커피머신이 써요)
 */
class Refl extends Painter {
  constructor(private readonly base: Painter) {
    super(base.ctx, (a, b, z) => base.P(b, a, z));
  }
  top(a0: number, b0: number, a1: number, b1: number, z: number, fill: string, stroke: string | null = LINE) {
    this.base.top(b0, a0, b1, a1, z, fill, stroke);
  }
  faceL(b: number, a0: number, a1: number, z0: number, z1: number, fill: string, stroke: string | null = LINE) {
    this.base.faceR(b, a0, a1, z0, z1, fill, stroke);
  }
  faceR(a: number, b0: number, b1: number, z0: number, z1: number, fill: string, stroke: string | null = LINE) {
    this.base.faceL(a, b0, b1, z0, z1, fill, stroke);
  }
  box(a0: number, b0: number, a1: number, b1: number, z0: number, z1: number, col: string) {
    this.base.box(b0, a0, b1, a1, z0, z1, col);
  }
  blob(a: number, b: number, z: number, r: number, fill: string) {
    this.base.blob(b, a, z, r, fill);
  }
  glow(a: number, b: number, z: number, rx: number, ry: number, fill: string) {
    this.base.glow(b, a, z, rx, ry, fill);
  }
  text(a: number, b: number, z: number, txt: string, px: number, color: string) {
    this.base.text(b, a, z, txt, px, color, "R");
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

/** 벽(두 면), 바닥, 러그, 벽걸이(창문·화이트보드)까지 한 장에 그린 배경. level 0=하, 1=중, 2=상 */
export function drawBackground(level = 0, mapId: MapId = "office"): HTMLCanvasElement {
  curLevel = level;
  if (mapId === "plaza") return drawPlazaBackground(level);

  const { c, ctx } = mk(VIEW_W, VIEW_H);
  const g = new Painter(ctx, worldProj);
  const { u0, v0, u1, v1 } = ROOM;
  const H = WALL_H;
  const T = 0.3; // 벽 두께(타일)

  // 바닥 옆면(두께) — 크림·오트밀 팔레트
  g.faceL(v1, u0, u1, -FLOOR_THICK, 0, "#c9a574");
  g.faceR(u1, v0, v1, -FLOOR_THICK, 0, "#b89262");
  
  // 상 품질 + 텍스처 로드 완료 시 포토리얼 렌더링
  const usePhotoreal = level >= 2 && areTexturesLoaded();
  
  if (usePhotoreal) {
    // 포토리얼 바닥 (CC0 나무 텍스처)
    drawPhotorealFloor(ctx);
    // 포토리얼 러그 (CC0 패브릭 텍스처)
    drawPhotorealRug(ctx);
    // 부드러운 접지 그림자
    drawContactShadows(ctx);
    // 따뜻한 창문 빛
    drawWarmWindowLight(ctx);
  } else {
    // 중·하 품질: 기존 절차적 렌더링
    // 마루: 방 전체를 한 장으로 먼저 칠하고, 판자는 방 끝에서 끝까지 이어지는 줄로 깔아요.
    // 타일 단위로 칠하지 않아서 타일 이음새·체크무늬가 보이지 않아요(판자 사이 이음선만 보여요).
    g.poly([worldProj(u0, v0, 0), worldProj(u1, v0, 0), worldProj(u1, v1, 0), worldProj(u0, v1, 0)], FLOOR_BASE, null);
    const PLANK = 0.5; // 판자 폭(타일)
    const rows = Math.round((v1 - v0) / PLANK);
    for (let r = 0; r < rows; r++) {
      const bb0 = v0 + r * PLANK;
      const bb1 = bb0 + PLANK;
      // 줄마다 판자 길이와 시작 위치를 달리해서 끝 이음이 엇갈려요
      let a = u0 - hash(r, 3, 91) * 3.2;
      let k = 0;
      while (a < u1) {
        const len = 2.6 + hash(r, k, 92) * 2.4;
        const s0 = Math.max(u0, a);
        const s1 = Math.min(u1, a + len);
        if (s1 > s0) {
          const tone = level >= 1 ? (hash(r, k, 93) - 0.5) * 0.1 : (hash(r, k, 93) - 0.5) * 0.04;
          g.top(s0, bb0, s1, bb1, 0, shade(FLOOR_BASE, tone), null);
          if (level >= 1) {
            // 결: 판자 안에서 길게 이어지는 가는 줄
            for (let i = 0; i < 2; i++) {
              const gb = bb0 + (0.18 + 0.64 * hash(r, k, 100 + i)) * PLANK;
              const ga0 = s0 + (s1 - s0) * 0.08 * hash(r, k, 110 + i);
              const ga1 = s1 - (s1 - s0) * (0.1 + 0.4 * hash(r, k, 120 + i));
              if (ga1 > ga0) g.top(ga0, gb, ga1, gb + 0.012, 0, "rgba(150, 96, 52, 0.2)", null);
            }
          }
          // 판자 끝 이음(짧은 세로 선)
          if (a > u0) g.top(a - 0.006, bb0, a + 0.006, bb1, 0, "rgba(140, 92, 52, 0.28)", null);
        }
        a += len;
        k++;
      }
      // 판자 줄 이음선(방 끝에서 끝까지 한 번에)
      if (r > 0) g.top(u0, bb0 - 0.006, u1, bb0 + 0.006, 0, "rgba(140, 92, 52, 0.3)", null);
    }
    // 바닥 가장자리 테두리(한 번에)
    g.poly([worldProj(u0, v0, 0), worldProj(u1, v0, 0), worldProj(u1, v1, 0), worldProj(u0, v1, 0)], "rgba(0,0,0,0)", "rgba(168, 130, 80, 0.4)");
    // 러그(크림·소프트 핑크, 세이지 포인트)
    for (const r of FURNITURE.filter((f) => f.kind === "rug")) {
      g.top(r.x + 0.15, r.y + 0.15, r.x + r.w - 0.15, r.y + r.h - 0.15, 0, "#f3ebe0", "rgba(148, 120, 110, 0.45)");
      ctx.setLineDash([5, 4]);
      g.top(r.x + 0.5, r.y + 0.5, r.x + r.w - 0.5, r.y + r.h - 0.5, 0, "rgba(0,0,0,0)", "#fffdfb");
      ctx.setLineDash([]);
      g.top(r.x + 1.6, r.y + 1.6, r.x + r.w - 1.6, r.y + r.h - 1.6, 0, "#f5d6de", null);
      if (level >= 1) rugPattern(g, ctx, r, level);
    }
    if (level >= 1) floorShadows(g, ctx, level);
  }

  // 뒤쪽 벽: 상은 석고 텍스처, 중·하는 소프트 핑크 절차적
  const wallsOk = usePhotoreal && drawPhotorealWalls(ctx);
  if (!wallsOk) {
    g.faceL(v0, u0, u1, 0, H, "#f6e0e6");
    for (let u = u0; u < u1; u += 0.5) g.faceL(v0, u, u + 0.25, 0, H, "#f0d4dc", null);
    for (let u = u0 + 0.25; u < u1; u += 1) for (let z = 18; z < H - 10; z += 26) g.faceL(v0, u, u + 0.06, z, z + 3, "#fffdfb", null);
    g.faceR(u0, v0, v1, 0, H, "#efd5dd");
    for (let v = v0; v < v1; v += 0.5) g.faceR(u0, v, v + 0.25, 0, H, "#e8c8d2", null);
    for (let v = v0 + 0.25; v < v1; v += 1) for (let z = 18; z < H - 10; z += 26) g.faceR(u0, v, v + 0.06, z, z + 3, "#fff8f6", null);
    if (level >= 1) wallDetail(g, level);
  } else {
    // 텍스처 벽 위에도 은은한 패널 라인만 얹어요
    for (let u = u0 + 0.25; u < u1; u += 2) g.faceL(v0, u, u + 0.04, 12, H - 8, "rgba(255,255,255,0.18)", null);
    for (let v = v0 + 0.25; v < v1; v += 2) g.faceR(u0, v, v + 0.04, 12, H - 8, "rgba(255,255,255,0.12)", null);
  }
  // 걸레받이
  g.faceL(v0, u0, u1, 0, 8, "#c4a06a");
  g.faceR(u0, v0, v1, 0, 8, "#b08e5c");
  if (level >= 1) {
    g.faceL(v0, u0, u1, 7, 8.5, "rgba(255, 235, 200, 0.55)", null); // 걸레받이 윗선 하이라이트
    g.faceR(u0, v0, v1, 7, 8.5, "rgba(255, 235, 200, 0.4)", null);
  }
  // 벽 윗면(두께)과 끝면
  g.top(u0 - T, v0 - T, u1, v0, H, "#ecc9d2");
  g.top(u0 - T, v0, u0, v1, H, "#ecc9d2");
  g.faceR(u1, v0 - T, v0, -FLOOR_THICK, H, "#d9aeb8");
  g.faceL(v1, u0 - T, u0, -FLOOR_THICK, H, "#e2b8c2");
  // 벽 모서리 선
  g.poly([worldProj(u0, v0, 0), worldProj(u0, v0, H)], "rgba(0,0,0,0)", "rgba(150, 90, 110, 0.5)");

  // 벽걸이: 창문, 화이트보드 (지도에서 y=0 줄에 있는 것들을 뒤 오른편 벽에 걸어요)
  for (const it of FURNITURE) {
    const a0 = it.x;
    const a1 = it.x + it.w;
    if (it.kind === "window") {
      // 벚꽃 창: 하늘 + 먼 언덕 + 벚나무 가지와 꽃구름
      const P = worldProj;
      g.faceL(v0, a0 + 0.05, a1 - 0.05, 30, 96, "#ffffff");
      g.polyGrad([P(a0 + 0.14, v0, 36), P(a1 - 0.14, v0, 36), P(a1 - 0.14, v0, 90), P(a0 + 0.14, v0, 90)], P((a0 + a1) / 2, v0, 36), P((a0 + a1) / 2, v0, 90), [[0, "#fbe9ef"], [0.55, "#d6ecfa"], [1, "#a9d4f5"]], null);
      g.faceL(v0, a0 + 0.14, a1 - 0.14, 36, 46, "#a7d68d", null); // 풀밭
      g.faceL(v0, a0 + 0.14, a0 + 0.9, 46, 52, "#bfe3a4", null);
      ctx.save();
      ctx.beginPath();
      for (const [i, p] of [P(a0 + 0.14, v0, 36), P(a1 - 0.14, v0, 36), P(a1 - 0.14, v0, 90), P(a0 + 0.14, v0, 90)].entries()) i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      ctx.closePath();
      ctx.clip();
      g.faceL(v0, a0 + 0.2, a0 + 0.3, 36, 76, "#8a6247", null); // 줄기
      g.faceL(v0, a0 + 0.3, a0 + 0.8, 62, 66, "#8a6247", null); // 가지
      const cx = (a0 + a1) / 2;
      const pinks = ["#f9c4d4", "#f4a9c0", "#fde0ea", "#f08fae"];
      for (let i = 0; i < 26; i++) {
        const pa = a0 + 0.2 + hash(it.x, i, 7) * (a1 - a0 - 0.4);
        const pz = 56 + hash(it.x, i, 8) * 30;
        planeBlob(ctx, P, "L", pa, v0, pz, 5 + hash(it.x, i, 9) * 5, 4 + hash(it.x, i, 10) * 4, pinks[i % pinks.length]);
      }
      for (let i = 0; i < 6; i++) planeBlob(ctx, P, "L", a0 + 0.2 + hash(it.x, i, 11) * (a1 - a0 - 0.4), v0, 38 + hash(it.x, i, 12) * 12, 2, 1.4, "#fbd6e1"); // 떨어지는 꽃잎
      ctx.restore();
      g.faceL(v0, cx - 0.03, cx + 0.03, 36, 90, "#ffffff", null); // 창틀 가운데 살
      g.faceL(v0, a0 + 0.14, a1 - 0.14, 62, 64, "#ffffff", null);
      g.faceL(v0, a0 - 0.1, a0 + 0.12, 28, 100, "#f0c1d0"); // 커튼
      g.faceL(v0, a1 - 0.12, a1 + 0.1, 28, 100, "#f0c1d0");
      if (level >= 1) {
        g.faceL(v0, a0 - 0.02, a1 + 0.02, 27, 30, "#fff6ea");
        g.faceL(v0, a0 + 0.25, a0 + 0.3, 42, 84, "rgba(255,255,255,0.5)", null);
      }
    }
    if (it.kind === "wallClock") {
      const P = worldProj;
      const ca = it.x + it.w / 2;
      planeBlob(ctx, P, "L", ca, v0, 72, 16, 16, "#e9739f");
      planeBlob(ctx, P, "L", ca, v0, 72, 13, 13, "#ffffff");
      for (let i = 0; i < 12; i++) {
        const t = (i / 12) * Math.PI * 2;
        planeBlob(ctx, P, "L", ca + (Math.sin(t) * 10.5) / TILE, v0, 72 + Math.cos(t) * 10.5, 1, 1, "#7a5a68");
      }
      ctx.save();
      ctx.transform(...planeMatrix(P, "L", ca, v0, 72));
      ctx.strokeStyle = "#2a1f2e";
      ctx.lineCap = "round";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -6.5); // 시침(10시)
      ctx.moveTo(0, 0);
      ctx.lineTo(7, 3);
      ctx.stroke();
      ctx.restore();
    }
    if (it.kind === "neonSign") {
      // 왼쪽 벽 "Moyeo Studio" 분홍 네온(글자는 벽면을 따라 오른쪽 위로 읽혀요)
      const P = worldProj;
      const mid = it.y + it.h / 2;
      const draw = (txt: string, b: number, z: number, size: number) => {
        ctx.save();
        ctx.shadowColor = "rgba(255, 90, 150, 0.9)";
        ctx.shadowBlur = 10;
        planeText(ctx, P, "R", u0, b, z, txt, size, "#ffb3cf", "italic 800", '"Snell Roundhand", "Brush Script MT", "Segoe Script", cursive');
        ctx.shadowBlur = 0;
        planeText(ctx, P, "R", u0, b, z, txt, size, "#fff0f6", "italic 800", '"Snell Roundhand", "Brush Script MT", "Segoe Script", cursive');
        ctx.restore();
      };
      // 두 줄이 겹치지 않게 높이를 24px 띄우고, 진열장 지붕(z 63)보다 위에 둬요
      draw("Moyeo", mid + 0.4, 90, 21);
      draw("Studio", mid - 0.3, 66, 21);
      planeText(ctx, P, "R", u0, mid - 1.5, 88, "\u2661", 15, "#ff9fc0");
    }
    if (it.kind === "whiteboard") {
      g.faceL(v0, a0 + 0.1, a1 - 0.1, 26, 86, "#9aa3b2");
      g.faceL(v0, a0 + 0.2, a1 - 0.2, 30, 82, "#ffffff");
      g.faceL(v0, a0 + 0.45, a0 + 1.4, 70, 72, "#4f86c6", null);
      g.faceL(v0, a0 + 0.45, a0 + 2.0, 60, 62, "#e94f4f", null);
      g.faceL(v0, a0 + 0.45, a0 + 1.1, 50, 52, "#5dbb63", null);
      g.faceL(v0, a1 - 1.5, a1 - 0.6, 46, 74, "#ffd25e");
      g.faceL(v0, a1 - 1.25, a1 - 0.85, 54, 66, "#ff9ec4", null);
      g.faceL(v0, a0 + 0.2, a1 - 0.2, 24, 27, "#9aa3b2");
      g.faceL(v0, a0 + 0.6, a0 + 0.9, 27, 29, "#e94f4f", null);
    }
  }
  // 왼쪽 벽: 카페 카운터 위 선반(화분·컵)과 늘어진 덩굴
  {
    const shelfZ = 54;
    g.box(u0, 3.0, u0 + 0.32, 6.2, shelfZ, shelfZ + 3, "#d8a56e");
    const pots: [number, string][] = [[3.4, "#f4a37a"], [4.5, "#ffffff"], [5.6, "#f4a37a"]];
    for (const [b, col] of pots) {
      g.box(u0 + 0.06, b - 0.1, u0 + 0.26, b + 0.1, shelfZ + 3, shelfZ + 11, col);
      g.blob(u0 + 0.16, b, shelfZ + 17, 7, "#5dbb63");
      g.blob(u0 + 0.16, b + 0.06, shelfZ + 22, 5, "#7fd387");
    }
    for (const b of [3.7, 5.2]) g.faceR(u0 + 0.2, b, b + 0.05, shelfZ - 12, shelfZ + 1, "#5dbb63", null); // 덩굴
  }
  if (level >= 1) sconces(g, level);
  return c;
}

/** 광장(공원) 배경: 잔디 + 낮은 울타리 + 하늘빛 */
function drawPlazaBackground(level: number): HTMLCanvasElement {
  const { c, ctx } = mk(VIEW_W, VIEW_H);
  const g = new Painter(ctx, worldProj);
  const { u0, v0, u1, v1 } = ROOM;
  const H = WALL_H * 0.55;
  const T = 0.25;

  g.faceL(v1, u0, u1, -FLOOR_THICK, 0, "#6a9a4e");
  g.faceR(u1, v0, v1, -FLOOR_THICK, 0, "#5a8a42");

  // 잔디 타일 + 가운데 돌길
  for (let v = v0; v < v1; v++) {
    for (let u = u0; u < u1; u++) {
      const path = (u >= 9 && u <= 12) || (v >= 6 && v <= 9 && u >= 7 && u <= 14);
      const tone = level >= 1 ? (hash(u, v, 3) - 0.5) * 0.08 : 0;
      if (path) {
        const base = (u + v) % 2 ? "#d4c4a8" : "#cbb89a";
        g.top(u, v, u + 1, v + 1, 0, tone ? shade(base, tone) : base, "rgba(120, 100, 70, 0.35)");
      } else {
        const base = (u + v) % 2 ? "#7ec86a" : "#6fba5c";
        g.top(u, v, u + 1, v + 1, 0, tone ? shade(base, tone) : base, "rgba(40, 90, 40, 0.3)");
        if (level >= 1 && hash(u, v, 9) > 0.72) {
          g.top(u + 0.3, v + 0.3, u + 0.55, v + 0.45, 0, "rgba(255, 220, 80, 0.45)", null); // 작은 꽃
        }
      }
    }
  }

  // 분수 주변 원형 광장 느낌
  g.top(9.2, 5.2, 12.8, 8.8, 0, "#c5b79a", "rgba(90, 80, 60, 0.4)");

  if (level >= 1) floorShadows(g, ctx, level, getMap("plaza").furniture);

  // 낮은 생울타리 벽
  g.faceL(v0, u0, u1, 0, H, "#5a9a48");
  for (let u = u0; u < u1; u += 0.6) g.faceL(v0, u, u + 0.3, 0, H, "#6aad55", null);
  g.faceR(u0, v0, v1, 0, H, "#4e8c3f");
  for (let v = v0; v < v1; v += 0.6) g.faceR(u0, v, v + 0.3, 0, H, "#5c9e4a", null);
  g.top(u0 - T, v0 - T, u1, v0, H, "#6fb85a");
  g.top(u0 - T, v0, u0, v1, H, "#6fb85a");
  g.faceR(u1, v0 - T, v0, -FLOOR_THICK, H, "#3f7a32");
  g.faceL(v1, u0 - T, u0, -FLOOR_THICK, H, "#458538");

  // 하늘빛 그라데이션(멀리)
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.35);
  sky.addColorStop(0, "rgba(160, 210, 255, 0.35)");
  sky.addColorStop(1, "rgba(160, 210, 255, 0)");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H * 0.4);

  return c;
}

/** 마루 한 칸의 나뭇결: 판자 이음선, 결 줄무늬(중), 이음선 하이라이트·판자 색 차이(상) - 옹이(노이즈) 제거됨 */
/** 러그 무늬: 테두리 줄무늬 + 마름모 무늬(중), 올·술 장식(상) */
function rugPattern(g: Painter, ctx: CanvasRenderingContext2D, r: Furniture, level: number) {
  const x0 = r.x + 0.15;
  const y0 = r.y + 0.15;
  const x1 = r.x + r.w - 0.15;
  const y1 = r.y + r.h - 0.15;
  // 바깥 테두리 띠
  g.top(x0 + 0.05, y0 + 0.05, x1 - 0.05, y0 + 0.2, 0, "rgba(255, 150, 185, 0.6)", null);
  g.top(x0 + 0.05, y1 - 0.2, x1 - 0.05, y1 - 0.05, 0, "rgba(255, 150, 185, 0.6)", null);
  g.top(x0 + 0.05, y0 + 0.2, x0 + 0.2, y1 - 0.2, 0, "rgba(255, 150, 185, 0.6)", null);
  g.top(x1 - 0.2, y0 + 0.2, x1 - 0.05, y1 - 0.2, 0, "rgba(255, 150, 185, 0.6)", null);
  // 테두리 점선 무늬
  for (let a = x0 + 0.3; a < x1 - 0.3; a += 0.4) {
    g.top(a, y0 + 0.1, a + 0.14, y0 + 0.16, 0, "#ffffff", null);
    g.top(a, y1 - 0.16, a + 0.14, y1 - 0.1, 0, "#ffffff", null);
  }
  // 마름모 무늬(분홍 안쪽 영역 바깥의 하늘색 면)
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  // 러그 크기만큼만(예전엔 5x5 고정이라 러그 밖 바닥에도 무늬 조각이 떨어졌어요)
  for (let i = 0; i < Math.floor(r.w); i++)
    for (let j = 0; j < Math.floor(r.h); j++) {
      const a = r.x + 0.5 + i;
      const b = r.y + 0.5 + j;
      const inner = a > r.x + 1.5 && a < r.x + r.w - 1.5 && b > r.y + 1.5 && b < r.y + r.h - 1.5;
      if (inner) continue;
      const d = 0.2;
      // 바닥 격자에 맞춘 작은 사각 무늬(월드 좌표에서 45도 돌린 마름모는 아이소 투영에서 화면 가로세로 직사각형이 돼서 떠 있는 조각처럼 보였어요)
      g.top(a - d * 0.6, b - d * 0.6, a + d * 0.6, b + d * 0.6, 0, (i + j) % 2 ? "rgba(255, 255, 255, 0.55)" : "rgba(255, 150, 185, 0.45)", null);
    }
  // 가운데 분홍 면 안의 작은 꽃무늬
  g.top(cx - 0.3, cy - 0.3, cx + 0.3, cy + 0.3, 0, "rgba(255, 255, 255, 0.5)", null);
  if (level >= 2) {
    // 올(가는 줄)과 술(양 끝)
    for (let b = y0 + 0.1; b < y1; b += 0.12) g.top(x0, b, x1, b + 0.02, 0, "rgba(255, 255, 255, 0.12)", null);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let b = y0 + 0.1; b < y1 - 0.05; b += 0.14) {
      const p0 = worldProj(x0, b, 0);
      const p1 = worldProj(x0 - 0.16, b - 0.02, 0);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      const q0 = worldProj(x1, b, 0);
      const q1 = worldProj(x1 + 0.16, b - 0.02, 0);
      ctx.moveTo(q0.x, q0.y);
      ctx.lineTo(q1.x, q1.y);
    }
    ctx.stroke();
  }
}

/** 가구 높이(px)에 비례한 그림자 길이(타일) */
const SHADOW_LEN: Partial<Record<Furniture["kind"], number>> = {
  desk: 0.5,
  bookshelf: 1.3,
  counter: 0.7,
  plant: 0.55,
  coffeeTable: 0.3,
  chair: 0.3,
  diningChair: 0.3,
  ottoman: 0.25,
  displayCase: 0.45,
  cafeSign: 0.3,
  sofa: 0,
  sofaSet: 0.45,
  stool: 0.2,
  shop: 0.7,
  fountain: 0.55,
  foodTruck: 0.65,
  tree: 0.5,
  hedge: 0.35,
  bench: 0.25,
};

/** 가구 밑 접지 그림자(중: 부드럽게 한 겹 / 상: 햇빛 방향으로 길게 번지는 투영) */
function floorShadows(g: Painter, ctx: CanvasRenderingContext2D, level: number, furniture: Furniture[] = FURNITURE) {
  const { u0, v0, u1, v1 } = ROOM;
  ctx.save();
  ctx.beginPath();
  for (const [i, p] of [worldProj(u0, v0, 0), worldProj(u1, v0, 0), worldProj(u1, v1, 0), worldProj(u0, v1, 0)].entries()) i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
  ctx.closePath();
  ctx.clip();
  const steps = level >= 2 ? 6 : 3;
  for (const f of furniture) {
    const len = SHADOW_LEN[f.kind] ?? (f.kind === "fountain" || f.kind === "foodTruck" || f.kind === "tree" ? 0.6 : 0);
    if (!len) continue;
    // 빛은 뒤쪽 왼편 창에서 들어와서 그림자는 앞(+b)·오른쪽(+a)으로 길어져요
    const da = level >= 2 ? len * 0.55 : len * 0.2;
    const db = level >= 2 ? len : len * 0.55;
    for (let k = 0; k < steps; k++) {
      const t = k / (steps - 1);
      const grow = 0.16 * (1 - t); // 바깥으로 갈수록 연하게 퍼짐
      const a0 = f.x + 0.06 - grow * 0.5;
      const b0 = f.y + 0.06 - grow * 0.5;
      const a1 = f.x + f.w - 0.06 + grow * 0.5;
      const b1 = f.y + f.h - 0.06 + grow * 0.5;
      const sa = da * (0.4 + 0.6 * t);
      const sb = db * (0.4 + 0.6 * t);
      const alpha = (level >= 2 ? 0.1 : 0.12) * (0.55 + 0.45 * t);
      g.poly(
        [worldProj(a0, b0, 0), worldProj(a1 + sa, b0 + sb * 0.35, 0), worldProj(a1 + sa, b1 + sb, 0), worldProj(a0 + sa * 0.3, b1 + sb, 0), worldProj(a0, b1, 0)],
        `rgba(70, 36, 56, ${alpha})`,
        null,
      );
    }
    // 바닥에 닿는 부분은 더 어둡게(접지 그림자)
    g.top(f.x + 0.04, f.y + 0.04, f.x + f.w - 0.04, f.y + f.h - 0.04, 0, `rgba(60, 28, 48, ${level >= 2 ? 0.22 : 0.18})`, null);
  }
  ctx.restore();
}

/** 벽지 무늬(중) + 아랫벽 판넬·몰딩·그림자(상) */
function wallDetail(g: Painter, level: number) {
  const { u0, v0, u1, v1 } = ROOM;
  const H = WALL_H;
  // 벽지: 작은 마름모/점 무늬를 줄 사이에
  const dia = (wall: "R" | "L", a: number, z: number, col: string) => {
    const w = 0.07;
    const P = (aa: number, zz: number) => (wall === "R" ? worldProj(aa, v0, zz) : worldProj(u0, aa, zz));
    g.poly([P(a - w, z), P(a, z - 3.2), P(a + w, z), P(a, z + 3.2)], col, null);
  };
  for (let a = u0 + 0.5; a < u1; a += 1) for (let z = 31; z < H - 8; z += 26) dia("R", a, z, "rgba(255, 255, 255, 0.55)");
  for (let a = v0 + 0.5; a < v1; a += 1) for (let z = 31; z < H - 8; z += 26) dia("L", a, z, "rgba(255, 244, 248, 0.5)");
  // 두 벽이 만나는 모서리와 바닥 쪽을 살짝 어둡게(공간감)
  const ao = (wall: "R" | "L", a0: number, a1: number, z0: number, z1: number, col0: string, col1: string, horizontal: boolean) => {
    const P = (aa: number, zz: number) => (wall === "R" ? worldProj(aa, v0, zz) : worldProj(u0, aa, zz));
    const from = horizontal ? P(a0, (z0 + z1) / 2) : P((a0 + a1) / 2, z0);
    const to = horizontal ? P(a1, (z0 + z1) / 2) : P((a0 + a1) / 2, z1);
    g.polyGrad([P(a0, z0), P(a1, z0), P(a1, z1), P(a0, z1)], from, to, [[0, col0], [1, col1]], null);
  };
  ao("R", u0, u0 + 1.6, 0, H, "rgba(120, 60, 90, 0.16)", "rgba(120, 60, 90, 0)", true);
  ao("L", v0, v0 + 1.6, 0, H, "rgba(120, 60, 90, 0.16)", "rgba(120, 60, 90, 0)", true);
  ao("R", u0, u1, 0, 30, "rgba(120, 60, 90, 0.14)", "rgba(120, 60, 90, 0)", false);
  ao("L", v0, v1, 0, 30, "rgba(120, 60, 90, 0.14)", "rgba(120, 60, 90, 0)", false);
  if (level >= 2) {
    // 아랫벽 판넬(웨인스코팅): 몰딩 + 칸 나누기
    for (const wall of ["R", "L"] as const) {
      const lo = wall === "R" ? u0 : v0;
      const hi = wall === "R" ? u1 : v1;
      const P = (aa: number, zz: number) => (wall === "R" ? worldProj(aa, v0, zz) : worldProj(u0, aa, zz));
      const fill = wall === "R" ? "rgba(255, 255, 255, 0.28)" : "rgba(255, 255, 255, 0.2)";
      for (let a = lo + 0.1; a < hi - 0.4; a += 0.9) g.poly([P(a, 11), P(a + 0.7, 11), P(a + 0.7, 28), P(a, 28)], fill, "rgba(190, 120, 150, 0.35)");
      g.poly([P(lo, 29), P(hi, 29), P(hi, 32), P(lo, 32)], "#ffeef3", "rgba(190, 120, 150, 0.45)"); // 몰딩(레일)
      g.poly([P(lo, H - 6), P(hi, H - 6), P(hi, H), P(lo, H)], "#fff4f7", "rgba(190, 120, 150, 0.45)"); // 천장 몰딩
    }
  }
}

/** 벽 램프(중·상): 벽에 붙은 작은 등. 빛 번짐은 조명 텍스처에서 그려요. */
function sconces(g: Painter, level: number) {
  const { u0, v0 } = ROOM;
  for (const s of SCONCES) {
    const P = (a: number, z: number) => (s.wall === "R" ? worldProj(a, v0, z) : worldProj(u0, a, z));
    const poly = (pts: [number, number][], fill: string, stroke: string | null = LINE) => g.poly(pts.map(([a, z]) => P(s.at + a / TILE, s.z + z)), fill, stroke);
    poly([[-3, -2], [3, -2], [3, 3], [-3, 3]], "#8a5a33"); // 받침
    poly([[-8, 3], [8, 3], [5, 14], [-5, 14]], level >= 2 ? "#ffe29a" : "#ffd98a"); // 갓
    poly([[-5, 14], [5, 14], [4, 16], [-4, 16]], "#fff3c4", null);
    if (level >= 2) poly([[-3, 5], [-1, 5], [-1, 12], [-3, 12]], "rgba(255,255,255,0.7)", null);
  }
}

export interface FurnitureArt {
  /** 사람보다 뒤에 그려지는 층 */
  canvas: HTMLCanvasElement;
  /** 사람보다 앞에 그려지는 층(의자·소파 등받이처럼 앉은 사람을 가리는 부분) */
  front?: HTMLCanvasElement;
  /** 캔버스 왼쪽 위 → 가구 바닥 꼭짓점(x, y 타일 모서리)까지 거리(화면 px) */
  anchorX: number;
  anchorY: number;
  /** 같은 깊이일 때 순서 보정(바닥·안쪽 벽) */
  depthBias?: number;
  /** 앞 층의 깊이 보정. 없으면 1(등받이처럼 바로 앞). */
  frontBias?: number;
}

const WOOD = "#d29a62";
const WOOD_D = "#ad6f3f";
const WOOD_L = "#efc08a";

/** 가구 한 개의 아이소 그림. 바닥 footprint(w x h 타일)를 마름모로 투영하고 위로 top px 여유를 둬요. */
/** 앞면이 +x(E)를 보게 좌우 반전해서 그릴 때 원래 가구(월드 크기)를 기억해요. */
let reflectOf: Furniture | null = null;
const REFLECTABLE: Furniture["kind"][] = ["counter", "coffeeMachine", "bookshelf", "displayCase", "cafeSign", "desk", "portal", "sofaSet", "foodTruck"];

function isoArt(it: Furniture, top: number, back: (g: Painter) => void, front?: (g: Painter) => void, depthBias = 0): FurnitureArt {
  // 반전 중이면 it 는 가로·세로를 바꾼 "그리는 쪽" 가구예요. 캔버스 크기와 앵커는 실제(월드) 가구 기준이에요.
  const real = reflectOf ?? it;
  const w = (real.w + real.h) * HALF_W;
  const h = (real.w + real.h) * HALF_H + top + 2;
  const P: Proj = (a, b, z) => ({ x: (real.h + a - b) * HALF_W, y: top + (a + b) * HALF_H - z });
  const wrap = (p: Painter): Painter => (reflectOf ? new Refl(p) : p);
  const b = mk(w, h);
  back(wrap(new Painter(b.ctx, P)));
  let f: HTMLCanvasElement | undefined;
  if (front) {
    const m = mk(w, h);
    front(wrap(new Painter(m.ctx, P)));
    f = m.c;
  }
  return { canvas: b.c, front: f, anchorX: real.h * HALF_W, anchorY: top, depthBias };
}

/** 상 품질 실사 스프라이트 키 (하·중은 쓰지 않아요) */
function furnitureToSpriteKey(it: Furniture): FurnitureKey | null {
  switch (it.kind) {
    case "desk":
      return "desk";
    case "chair":
      return "chair";
    case "sofa":
      if (it.id === "sofa1") return "sofaLeft";
      if (it.id === "sofa4" || it.id === "sofa5") return "sofaRight";
      return "sofaMid";
    case "coffeeTable":
      return "coffeeTable";
    case "counter":
      return "counter";
    case "coffeeMachine":
      return "coffeeMachine";
    case "plant":
      return "plant";
    case "bookshelf":
      return "bookshelf";
    default:
      return null;
  }
}

/**
 * 실사 스프라이트: 캔버스·앵커·높이는 절차적(중)과 같은 footprint 비율을 쓰고,
 * 그림만 실사로 채워 퀄리티만 다르게 해요.
 */
function drawFurnitureFromSprite(it: Furniture, img: HTMLImageElement, top: number, depthBias = 0): FurnitureArt {
  const footW = (it.w + it.h) * HALF_W;
  const footH = (it.w + it.h) * HALF_H;
  // 중 절차적 isoArt와 동일 footprint
  const w = footW;
  const h = footH + top + 2;
  const { c, ctx } = mk(w, h);

  const aspect = img.height / Math.max(1, img.width);
  // footprint 안에 맞춤(세로·가로 중 작은 쪽으로) — 중과 같은 점유 비율
  let dw = w * 0.98;
  let dh = dw * aspect;
  if (dh > h - 2) {
    dh = h - 2;
    dw = dh / aspect;
  }
  if (dw > w) {
    dw = w;
    dh = dw * aspect;
  }
  const dx = (w - dw) / 2;
  const dy = h - dh - 1;
  ctx.drawImage(img, dx, dy, dw, dh);

  return { canvas: c, anchorX: it.h * HALF_W, anchorY: top, depthBias };
}

/** 절차적 가구 top과 맞춰 상 스프라이트 높이 비율을 중과 같게 해요 */
function spriteTopFor(it: Furniture): number {
  switch (it.kind) {
    case "desk":
      return 64;
    case "chair":
    case "sofa":
      return 44;
    case "coffeeTable":
      return 34;
    case "counter":
      return 46;
    case "coffeeMachine":
      return 96;
    case "plant":
      return 60;
    case "bookshelf":
      return 92;
    default:
      return 48;
  }
}

/** 상 품질 책상: 모니터를 줄이지 않고 와이드(가로로 긴) 화면으로 그려요. */
function drawWideDesk(it: Furniture): FurnitureArt {
  const W = it.w;
  const D = it.h;
  return isoArt(it, 72, (g) => {
    g.box(0.1, 0.12, W - 0.1, 0.24, 6, 26, WOOD);
    g.box(0.08, 0.12, 0.2, D - 0.1, 0, 26, WOOD_D);
    g.box(W - 0.2, 0.12, W - 0.08, D - 0.1, 0, 26, WOOD_D);
    g.box(0, 0, W, D, 26, 31, WOOD_L);
    // 좌·우 와이드 모니터 (높이 유지, 가로만 넓게)
    const slots = [0.04, W / 2 + 0.02];
    const mw = W / 2 - 0.08;
    for (const m of slots) {
      g.box(m + mw * 0.38, 0.22, m + mw * 0.58, 0.34, 31, 36, "#2c3140");
      g.box(m, 0.08, m + mw, 0.22, 36, 56, "#141820");
      g.faceL(0.22, m + 0.04, m + mw - 0.04, 38, 54, "#5ec4ff", null);
      g.faceL(0.22, m + 0.08, m + mw * 0.72, 50, 52, "#ffffff", null);
      g.faceL(0.22, m + 0.08, m + mw * 0.55, 46.5, 48, "#ffd25e", null);
      g.faceL(0.22, m + 0.08, m + mw * 0.82, 43, 44.5, "#b6f0c0", null);
      g.faceL(0.22, m + mw * 0.15, m + mw * 0.22, 40, 52, "rgba(255,255,255,0.35)", null);
      g.box(m + 0.06, 0.48, m + mw - 0.06, 0.68, 31, 33.2, "#f4f4f4");
    }
    g.box(W / 2 - 0.08, 0.72, W / 2 + 0.08, 0.86, 31, 38, "#ff8fb1");
  });
}

/** 이동 지점: 바닥 두 칸을 한 장으로 채우는 카펫. 기둥·들보·빛은 없어요. */
function drawPortalCarpet(it: Furniture): FurnitureArt {
  const W = it.w;
  const D = it.h;
  const art = isoArt(it, 2, (g) => {
    g.top(0, 0, W, D, 0.5, "#cbb6ea", "rgba(122, 90, 168, 0.7)");
    g.top(0.16, 0.16, W - 0.16, D - 0.16, 0.8, "#f4eefe", null);
  });
  // 발밑 모서리보다 뒤에 그려서, 카펫 위에 선 사람을 가리지 않아요.
  art.depthBias = -((it.w + it.h) / 2) * TILE - 1;
  return art;
}

function truckWheels(g: Painter, W: number, D: number) {
  for (const [a, b] of [
    [0.35, D - 0.18],
    [W - 0.45, D - 0.18],
    [0.4, 0.22],
    [W - 0.5, 0.22],
  ] as const) {
    g.blob(a, b, 6, 5, "#1a1c22");
    g.blob(a, b, 7, 2.2, "#8a909c");
  }
}

/** 안쪽 바닥은 사람보다 뒤, 문틀·지붕·차양은 바로 앞. 안에 선 사람은 그 사이로 정렬해요. */
function truckLayers(art: FurnitureArt): FurnitureArt {
  art.depthBias = -TILE;
  art.frontBias = 1;
  return art;
}

/**
 * 아이스크림 트럭. facing E 라서 이 함수의 a↔b 가 뒤바뀌어요(a=월드 y, b=월드 x).
 * 앞은 동쪽(+b, 분수·판매창·차양): 아래 카운터는 막고 위만 가로로 넓게 열어요.
 * 뒤는 서쪽(낮은 b): 바닥까지 열어서 그 문틀이 사람보다 앞에 와요. 남쪽 전신 문은 닫아요.
 */
function drawIcecreamTruck(it: Furniture): FurnitureArt {
  const W = it.w;
  const D = it.h;
  const body = "#fff6fb";
  const pink = "#f7c6dc";
  const backA0 = 0.22;
  const backA1 = W - 0.22;
  const winA0 = 0.12;
  const winA1 = W - 0.12;
  const counterTop = 22;
  const winTop = 50;
  return truckLayers(isoArt(it, 110, (g) => {
    truckWheels(g, W, D);
    g.box(0.12, 0.5, 0.4, D - 0.5, 8, 18, pink);
    g.box(W - 0.4, 0.5, W - 0.12, D - 0.5, 8, 18, pink);
    g.top(0.4, 0.55, W - 0.4, D - 0.5, 3, "#ffe4f2", null);
    g.top(0.55, 0.75, W - 0.55, D * 0.55, 3.2, "#ffd0e6", null);
    // 북쪽 옆벽. 남쪽·동쪽·서쪽 문틀은 앞 층(사람보다 앞).
    g.box(0.08, 0.42, 0.36, D - 0.5, 8, 58, body);
  }, (g) => {
    // 남쪽은 전신 문 대신 막아요. 동쪽 판매창에 가까운 위쪽만 비워서, 안에 선 사람이 창으로 보이게 해요.
    g.box(W - 0.38, 0.4, W - 0.08, 1.15, 8, 58, body);
    g.box(W - 0.38, 1.15, W - 0.08, D - 0.48, 8, counterTop, body);
    g.box(W - 0.38, 1.15, W - 0.08, D - 0.48, winTop, 58, body);
    g.faceR(W - 0.08, 0.45, 1.15, 8, 18, pink, null);
    g.faceR(W - 0.08, 1.15, D - 0.55, 8, 16, pink, null);
    // 서쪽 뒤 문. 가운데는 바닥부터 비워서 선 사람이 문 안에 보여요.
    g.box(0.08, 0.08, backA0, 0.42, 8, 58, body);
    g.box(backA1, 0.08, W - 0.08, 0.42, 8, 58, body);
    g.box(backA0, 0.08, backA1, 0.42, winTop, 58, body);
    g.box(0.12, 0.12, backA0, 0.42, 8, 18, pink);
    g.box(backA1, 0.12, W - 0.12, 0.42, 8, 18, pink);
    // 동쪽 판매면: 아래 카운터만 막고, 위는 거의 전폭으로 비워요
    g.box(0.08, D - 0.42, W - 0.08, D - 0.08, 8, counterTop, body);
    g.faceL(D - 0.08, 0.12, W - 0.12, 8, 16, pink, null);
    g.faceL(D - 0.08, 0.14, W - 0.14, 16, 22, "#7ee0c8", null);
    g.box(0.08, D - 0.42, winA0, D - 0.08, counterTop, 58, body);
    g.box(winA1, D - 0.42, W - 0.08, D - 0.08, counterTop, 58, body);
    g.box(winA0, D - 0.42, winA1, D - 0.08, winTop, 58, body);
    g.faceL(D - 0.08, winA0, winA1, winTop, winTop + 4, "#ffb7d5", null);
    g.box(0.14, D - 0.5, W - 0.14, D - 0.02, counterTop - 2, counterTop + 3, "#ffd0e4");
    g.box(0.2, D - 0.35, W * 0.75, D + 0.05, 56, 64, "#ff8fb8");
    g.box(0.2, D - 0.35, W * 0.75, D + 0.05, 64, 68, "#fff");
    g.top(0.08, 0.12, W - 0.08, D - 0.08, 58, shade(body, 0.12), null);
    const cx = W * 0.42;
    g.box(cx - 0.12, 0.35, cx + 0.12, 0.7, 58, 78, "#e8c07a");
    g.blob(cx, 0.5, 84, 9, "#ff8fb8");
    g.blob(cx - 0.08, 0.48, 92, 8, "#fff7ea");
    g.blob(cx + 0.06, 0.5, 100, 7, "#7ee0c8");
    g.blob(cx, 0.48, 106, 3.5, "#ffffff");
  }));
}

/** 핫도그 트럭. 앞=남(차양·줄무늬), 뒤=북. 뒤 문틀은 사람보다 앞, 앞은 위쪽 판매창만 열려요. */
function drawHotdogTruck(it: Furniture): FurnitureArt {
  const W = it.w;
  const D = it.h;
  const body = "#ffd25e";
  const red = "#e94f4f";
  const dark = "#c43b3b";
  const backA0 = 0.78;
  const backA1 = W - 0.78;
  const winA0 = 0.16;
  const winA1 = W - 0.16;
  const counterTop = 22;
  const winTop = 50;
  return truckLayers(isoArt(it, 100, (g) => {
    truckWheels(g, W, D);
    g.box(0.1, 0.5, 0.4, D - 0.45, 8, 16, dark);
    g.box(W - 0.4, 0.5, W - 0.1, D - 0.45, 8, 16, dark);
    g.top(0.42, 0.55, W - 0.42, D - 0.5, 3, "#f0c56a", null);
    g.top(0.58, 0.72, W - 0.58, D * 0.55, 3.2, "#e2b24e", null);
    // 옆벽만 뒤에 두고, 뒤 문틀은 앞 층으로 보내 선 사람을 감싸요
    g.box(0.08, 0.48, 0.36, D - 0.5, 8, 56, body);
    g.box(W - 0.36, 0.48, W - 0.08, D - 0.5, 8, 56, body);
  }, (g) => {
    // 북쪽 뒤 문: 가운데(들어가는 칸)는 바닥부터 비워요
    g.box(0.08, 0.08, backA0, 0.44, 8, 56, body);
    g.box(backA1, 0.08, W - 0.08, 0.44, 8, 56, body);
    g.box(backA0, 0.08, backA1, 0.44, winTop, 56, body);
    g.box(0.1, 0.12, backA0, 0.44, 8, 16, dark);
    g.box(backA1, 0.12, W - 0.1, 0.44, 8, 16, dark);
    // 남쪽 앞: 아래 카운터는 막고, 그 위는 거의 전폭으로 비워요
    g.box(0.08, D - 0.44, W - 0.08, D - 0.08, 8, counterTop, body);
    g.faceL(D - 0.08, 0.12, W - 0.12, 8, 15, dark, null);
    g.faceL(D - 0.08, 0.14, W - 0.14, 15, 21, red, null);
    g.box(0.08, D - 0.44, winA0, D - 0.08, counterTop, 56, body);
    g.box(winA1, D - 0.44, W - 0.08, D - 0.08, counterTop, 56, body);
    g.box(winA0, D - 0.44, winA1, D - 0.08, winTop, 56, body);
    g.faceL(D - 0.08, winA0, winA1, winTop, 54, red, null);
    g.box(0.18, D - 0.52, W - 0.18, D - 0.02, counterTop - 2, counterTop + 3, dark);
    g.box(0.15, D - 0.4, W * 0.78, D + 0.02, 54, 62, red);
    g.box(0.15, D - 0.4, W * 0.78, D + 0.02, 62, 66, body);
    g.top(0.08, 0.12, W - 0.08, D - 0.08, 56, shade(body, 0.16), null);
    // 지붕 핫도그. 어두운 받침 상자는 윗면이 지붕을 덮어 검은 판으로 보여서, 빵을 지붕(z 56)에 바로 올려요.
    const cx = W / 2;
    const cb = D / 2;
    g.blob(cx - 0.5, cb, 62, 7, "#f3d7a2");
    g.blob(cx + 0.5, cb, 62, 7, "#f3d7a2");
    g.box(cx - 0.5, cb - 0.15, cx + 0.5, cb + 0.15, 56, 68, "#f3d7a2");
    g.box(cx - 0.62, cb - 0.1, cx + 0.62, cb + 0.1, 62, 69, "#c9622f");
    g.blob(cx - 0.62, cb, 65.5, 3.4, "#c9622f");
    g.blob(cx + 0.62, cb, 65.5, 3.4, "#c9622f");
    for (let i = 0; i < 5; i++) g.blob(cx - 0.4 + i * 0.2, cb + 0.02, 69.5 + (i % 2) * 1.2, 2, "#ffe14a");
    g.blob(cx + 0.3, cb, 71, 2.2, "#6fbf4a");
  }));
}

/** 가구 하나. 상(level>=2)+스프라이트면 실사 이스터에그, 아니면 절차적(하·중과 동일 배치). */

/**
 * 의자 한 개. facing 쪽을 보도록 등받이를 반대편에 그려요(기본 N: 등받이가 +y).
 * - chair: 책상용 초록 사무 의자(바퀴 다리)
 * - diningChair: 회의·카페 테이블용 크림색 의자(네 다리 + 살대 등받이)
 * 등받이가 사람 앞(화면 아래쪽)에 오면(N, W) 앞 층, 사람 뒤에 오면(S, E) 뒤 층에 그려요.
 */
// Smooth hand-painted panels, projected with the existing isometric coordinates.
function roundedPanel(g: Painter, points: Pt[], colors: [string, string], radius = 3, line = "#95664f") {
  const c = g.ctx;
  const mix = (a: Pt, b: Pt, distance: number) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const t = Math.min(.43, distance / Math.max(d, .001));
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };
  c.save();
  c.beginPath();
  for (let i = 0; i < points.length; i++) {
    const p = points[i], a = mix(p, points[(i + points.length - 1) % points.length], radius);
    const b = mix(p, points[(i + 1) % points.length], radius);
    if (i === 0) c.moveTo(a.x, a.y); else c.lineTo(a.x, a.y);
    c.quadraticCurveTo(p.x, p.y, b.x, b.y);
  }
  c.closePath();
  const ys = points.map(p => p.y);
  const grad = c.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys) + .01);
  grad.addColorStop(0, colors[0]); grad.addColorStop(1, colors[1]);
  c.fillStyle = grad; c.fill();
  c.strokeStyle = line; c.lineWidth = .85; c.stroke();
  c.restore();
}

function illustratedLeg(g: Painter, a: number, b: number, height: number, foot = .10) {
  const P = g.P;
  roundedPanel(g, [P(a,b,0),P(a+foot,b,0),P(a+foot*1.12,b,height),P(a-foot*.12,b,height)],
    ["#b7805c","#936040"],1,"#906047");
  roundedPanel(g, [P(a+foot,b,0),P(a+foot,b+foot,0),P(a+foot*1.12,b+foot,height),P(a+foot*1.12,b,height)],
    ["#efbb8c","#b07750"],1,"#906047");
}

function illustratedTable(it: Furniture): FurnitureArt {
  const W = it.w, D = it.h;
  return isoArt(it, 44, g => {
    for (const b of [.22,D-.34]) illustratedLeg(g,.18,b,23,.12);
  }, g => {
    for (const b of [.22,D-.34]) illustratedLeg(g,W-.30,b,23,.12);
    const P = g.P;
    const slab = (z: number) => [P(.08,.08,z),P(W-.08,.08,z),P(W-.08,D-.08,z),P(.08,D-.08,z)];
    // A rounded lower edge and the raised tabletop remain one opaque foreground layer.
    roundedPanel(g,slab(23),["#d99a6b","#bd7952"],7);
    roundedPanel(g,[P(.08,D-.08,23),P(W-.08,D-.08,23),P(W-.08,D-.08,29),P(.08,D-.08,29)],["#eeb58b","#cb8860"],3);
    roundedPanel(g,[P(W-.08,.08,23),P(W-.08,D-.08,23),P(W-.08,D-.08,29),P(W-.08,.08,29)],["#dca174","#c18158"],3);
    roundedPanel(g,slab(29),["#ffe0b9","#efb487"],7);
    const c = g.ctx;
    c.save();
    c.strokeStyle = "rgba(255,247,224,.8)"; c.lineWidth = 1.2;
    const p0=P(.18,D-.22,29), p1=P(W-.21,D-.22,29);
    c.beginPath(); c.moveTo(p0.x,p0.y); c.lineTo(p1.x,p1.y); c.stroke();
    for(let i=0;i<8;i++){
      const a=.35+(W-.7)*i/8;
      const start=P(a,.33,29),end=P(a,D-.33,29);
      c.strokeStyle=i%2 ? "rgba(255,245,222,.24)" : "rgba(155,93,57,.065)";
      c.lineWidth=.5; c.beginPath(); c.moveTo(start.x,start.y);
      c.quadraticCurveTo((start.x+end.x)/2+1.4,(start.y+end.y)/2,end.x,end.y); c.stroke();
    }
    c.restore();
  });
}

function illustratedChair(it: Furniture): FurnitureArt {
  // Prototype chair faces E. Legs + upholstered back remain behind the seated sprite.
  return isoArt(it,52,g=>{
    const P=g.P;
    for(const a of [.17,.74]) for(const b of [.20,.72]) illustratedLeg(g,a,b,17,.09);
    const back=(a:number)=>[P(a,.15,20),P(a,.85,20),P(a,.85,43),P(a,.15,43)];
    roundedPanel(g,back(.12),["#83946c","#697c56"],4,"#66754f");
    roundedPanel(g,back(.22),["#c6d2a8","#94a578"],4,"#75845b");
    roundedPanel(g,[P(.28,.18,16),P(.86,.18,16),P(.86,.84,16),P(.28,.84,16)],["#a6b88b","#7d9066"],3,"#75845b");
    roundedPanel(g,[P(.25,.15,20),P(.86,.15,20),P(.86,.85,20),P(.25,.85,20)],["#d4dfb9","#a7b98c"],4,"#87976f");
  });
}

function chairArt(it: Furniture, level: number): FurnitureArt {
  if (it.id === "prototype-chair") return illustratedChair(it);
  const fc = it.facing ?? "N";
  const dining = it.kind === "diningChair";
  const T = (a: number, b: number): [number, number] => (fc === "N" ? [a, b] : fc === "S" ? [1 - a, 1 - b] : fc === "W" ? [b, a] : [1 - b, 1 - a]);
  const bx = (g: Painter, a0: number, b0: number, a1: number, b1: number, z0: number, z1: number, col: string) => {
    const p = T(a0, b0);
    const q = T(a1, b1);
    g.box(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), z0, z1, col);
  };
  const seat = dining ? "#a5bf90" : "#8fc99a";
  const backCol = dining ? "#8da476" : "#6fb27f";
  const wood = dining ? "#c9a27c" : "#9a7456";
  const backInFront = fc === "N" || fc === "W";
  // 의자 다리 네 개(앞 둘 + 뒤 둘). 뒷다리는 등받이 기둥으로 이어져서, 어느 방향이든 바닥(z=0)까지 닿아요.
  const LA = [0.2, 0.71]; // 다리 a 위치(폭 .09)
  const drawBack = (g: Painter) => {
    if (dining) {
      for (const a of LA) bx(g, a, 0.78, a + 0.09, 0.88, 15, 44, wood); // 뒷다리가 이어진 기둥
      bx(g, 0.2, 0.78, 0.8, 0.88, 36, 44, backCol); // 윗살
      bx(g, 0.32, 0.8, 0.68, 0.86, 23, 31, backCol); // 가운데 살
      if (level >= 1) bx(g, 0.3, 0.88, 0.7, 0.9, 38, 40, "#fffaf0");
    } else {
      bx(g, 0.44, 0.78, 0.56, 0.9, 12, 22, wood); // 등받이 지지대
      bx(g, 0.14, 0.76, 0.86, 0.96, 20, 46, backCol); // 두툼한 등받이
      bx(g, 0.18, 0.74, 0.82, 0.78, 22, 40, seat); // 등받이 안쪽 쿠션(앉는 쪽)
      if (level >= 1) bx(g, 0.24, 0.96, 0.76, 0.985, 36, 41, "#a5d8ae");
    }
  };
  return isoArt(
    it,
    52,
    (g) => {
      if (dining) {
        for (const a of LA) {
          bx(g, a, 0.16, a + 0.09, 0.25, 0, 15, wood); // 앞다리
          bx(g, a, 0.78, a + 0.09, 0.87, 0, 15, wood); // 뒷다리(아래쪽)
        }
        bx(g, 0.16, 0.14, 0.84, 0.88, 15, 20, seat);
        bx(g, 0.22, 0.2, 0.78, 0.8, 20, 22, seat); // 연녹색 방석
        const [ca, cb] = T(0.5, 0.5);
        g.blob(ca, cb, 22.4, 7, seat);
      } else {
        bx(g, 0.25, 0.46, 0.75, 0.54, 0, 3, wood);
        bx(g, 0.46, 0.25, 0.54, 0.75, 0, 3, wood);
        bx(g, 0.45, 0.45, 0.55, 0.55, 3, 12, wood);
        bx(g, 0.15, 0.15, 0.85, 0.85, 12, 18, seat);
        const [ca, cb] = T(0.5, 0.5);
        g.blob(ca, cb, 18.4, 8, seat);
        if (level >= 1) {
          bx(g, 0.2, 0.45, 0.3, 0.55, 0, 2, "#6e5240");
          bx(g, 0.7, 0.45, 0.8, 0.55, 0, 2, "#6e5240");
          bx(g, 0.45, 0.2, 0.55, 0.3, 0, 2, "#6e5240");
          bx(g, 0.45, 0.7, 0.55, 0.8, 0, 2, "#6e5240");
        }
      }
      if (!backInFront) drawBack(g);
    },
    backInFront ? drawBack : undefined,
  );
}

/** 안락의자: facing 쪽을 보고 앉아요. 팔걸이·등받이가 하나로 이어진 푹신한 의자. */
function armchairArt(it: Furniture, level: number): FurnitureArt {
  const fc = it.facing ?? "N";
  const T = (a: number, b: number): [number, number] => (fc === "N" ? [a, b] : fc === "S" ? [1 - a, 1 - b] : fc === "W" ? [b, a] : [1 - b, 1 - a]);
  const bx = (g: Painter, a0: number, b0: number, a1: number, b1: number, z0: number, z1: number, col: string) => {
    const p = T(a0, b0);
    const q = T(a1, b1);
    g.box(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), z0, z1, col);
  };
  const backInFront = fc === "N" || fc === "W";
  const drawBack = (g: Painter) => {
    bx(g, 0.08, 0.7, 0.92, 0.94, 12, 46, "#d9798d"); // 등받이(팔걸이와 같은 폭으로 이어져요)
    if (level >= 1) bx(g, 0.2, 0.94, 0.8, 0.96, 38, 42, "#e8a0b1"); // 등받이 윗줄
  };
  return isoArt(
    it,
    54,
    (g) => {
      bx(g, 0.1, 0.12, 0.9, 0.94, 0, 14, "#e88fa1"); // 몸통
      bx(g, 0.1, 0.12, 0.28, 0.72, 14, 30, "#d9798d"); // 팔걸이(몸통과 이어짐)
      bx(g, 0.72, 0.12, 0.9, 0.72, 14, 30, "#d9798d");
      bx(g, 0.28, 0.14, 0.72, 0.7, 14, 20, "#f3b7c4"); // 방석
      if (!backInFront) drawBack(g);
    },
    backInFront ? drawBack : undefined,
  );
}

function plantVariant(it: Furniture): number {
  return Math.floor(hash(it.x * 7, it.y * 13, 5) * 3);
}

function drawFurniture(it: Furniture, level = 0): FurnitureArt | null {
  curLevel = level;
  if (it.facing === "E" && !reflectOf && REFLECTABLE.includes(it.kind)) {
    // 앞면이 +x(E)를 보는 가구는 S용 그림을 좌우 반전해서 그려요
    reflectOf = it;
    try {
      return drawFurniture({ ...it, w: it.h, h: it.w, facing: "S" }, level);
    } finally {
      reflectOf = null;
    }
  }

  // 상 책상은 스프라이트로 줄이지 않고, 와이드 모니터를 직접 그려요
  if (level >= 2 && it.kind === "desk" && !reflectOf) return drawWideDesk(it);

  if (level >= 2 && !reflectOf && it.kind !== "chair" && it.kind !== "sofa" && areFurnitureLoaded()) {
    const key = furnitureToSpriteKey(it);
    if (key && it.kind !== "desk") {
      const img = getFurnitureImage(key);
      if (img) {
        const bias = it.kind === "coffeeMachine" ? 2 : 0;
        return drawFurnitureFromSprite(it, img, spriteTopFor(it), bias);
      }
    }
  }

  const W = it.w;
  const D = it.h;
  switch (it.kind) {
    case "desk":
      return isoArt(it, 64, (g) => {
        g.box(0.1, 0.12, W - 0.1, 0.24, 6, 26, WOOD); // 뒤판
        g.box(0.08, 0.12, 0.2, D - 0.1, 0, 26, WOOD_D);
        g.box(W - 0.2, 0.12, W - 0.08, D - 0.1, 0, 26, WOOD_D);
        g.box(0, 0, W, D, 26, 31, WOOD_L); // 상판
        {
          const m = 0.28; // 1인용: 왼쪽 자리 앞에 모니터 하나
          g.box(m + 0.24, 0.2, m + 0.36, 0.3, 31, 37, "#e8e2ea");
          g.box(m, 0.14, m + 0.6, 0.24, 37, 58, "#e8e2ea");
          g.faceL(0.24, m + 0.05, m + 0.55, 40, 55, "#7ec8ff", null);
          g.faceL(0.24, m + 0.08, m + 0.25, 50, 54, "#c9ecff", null);
          g.box(m + 0.05, 0.5, m + 0.55, 0.68, 31, 33, "#f4f4f4"); // 키보드
        }
        g.box(W / 2 - 0.06, 0.62, W / 2 + 0.06, 0.74, 31, 38, "#ff8fb1"); // 머그
        g.box(W - 0.22, 0.34, W - 0.12, 0.44, 31, 33, "#c9a27c"); // 책상 스탠드
        g.box(W - 0.19, 0.37, W - 0.15, 0.41, 33, 46, "#c9a27c");
        g.box(W - 0.27, 0.3, W - 0.07, 0.5, 46, 54, "#ffd98a");
        if (level >= 1) g.glow(W - 0.17, 0.4, 50, 9, 6, "rgba(255, 220, 150, 0.35)");
        if (level >= 1) {
          // 상판 나뭇결 + 모니터 화면 속 내용
          for (const bb of [0.35, 0.55, 0.78]) g.top(0.1, bb, W - 0.1, bb + 0.012, 31, "rgba(120, 80, 40, 0.28)", null);
          g.top(0, D - 0.04, W, D, 31, "rgba(255, 240, 210, 0.5)", null); // 앞모서리 하이라이트
          {
            const m = 0.28;
            g.faceL(0.24, m + 0.09, m + 0.4, 51.5, 52.5, "#ffffff", null);
            g.faceL(0.24, m + 0.09, m + 0.33, 48, 49, "#ffd25e", null);
            g.faceL(0.24, m + 0.09, m + 0.47, 44.5, 45.5, "#b6f0c0", null);
            g.faceL(0.24, m + 0.09, m + 0.28, 41.5, 42.5, "#ff9ec4", null);
          }
        }
        if (level >= 2) {
          {
            const m = 0.28;
            g.faceL(0.24, m + 0.38, m + 0.42, 42, 54, "rgba(255, 255, 255, 0.35)", null); // 화면 반사
            g.box(m + 0.58, 0.55, m + 0.64, 0.6, 31, 36, "#c9a07a"); // 작은 소품(펜꽂이)
          }
          g.box(0.1, 0.85, 0.5, 0.95, 31, 32, "#fff5c4"); // 포스트잇
          for (const bb of [0.3, 0.6]) g.faceL(D, 0.15, W - 0.15, 27 + bb * 3, 27.8 + bb * 3, "rgba(80, 40, 20, 0.2)", null); // 앞판 결
        }
      });
    case "chair":
    case "diningChair":
      return chairArt(it, level);
    case "sofa":
      return null; // 소파 그림은 sofaSet 한 장으로 그려요(자리 칸만 sofa 가 맡아요)
    case "sofaSet": {
      // 카메라를 향한(S) 분홍 소파 한 덩어리: 등받이 + 칸마다 방석 + 양쪽 팔걸이 + 쿠션
      return isoArt(
        it,
        58,
        (g) => {
          g.box(0, 0.06, W, 0.4, 0, 42, "#e9739f"); // 등받이
          g.box(0, 0.06, W, 0.98, 0, 14, "#ff9ec4"); // 몸통
          for (let i = 0; i < W; i++) {
            g.box(i + 0.05, 0.36, i + 0.95, 0.96, 14, 19, "#ffb3d0"); // 칸마다 방석
            g.blob(i + 0.5, 0.66, 19.6, 8, "#ffc4dc");
          }
          g.box(0, 0.06, 0.22, 0.98, 14, 28, "#d9608c"); // 팔걸이
          g.box(W - 0.22, 0.06, W, 0.98, 14, 28, "#d9608c");
          for (const a of [0.6, W - 0.6]) {
            g.box(a - 0.15, 0.4, a + 0.15, 0.56, 19, 34, "#fff4f8"); // 쿠션
            g.faceL(0.56, a - 0.15, a + 0.15, 24, 28, "#ffc1da", null);
            g.faceL(0.56, a - 0.04, a + 0.04, 20, 33, "#ffc1da", null);
          }
          if (level >= 1) g.faceL(0.4, 0.3, W - 0.3, 36, 38, "rgba(255, 255, 255, 0.28)", null); // 등받이 윗광택
        },
        undefined,
        // 깊이는 px 단위(타일 32px)예요. 소파는 가로로 길어서 가운데 깊이 그대로면 왼쪽 칸에 앉은 사람이 소파 뒤로 가려져요.
        -(W * 16 + 4),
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
        if (level >= 1) {
          for (const bb of [0.3, 0.5, 0.7]) g.top(0.12, bb, W - 0.12, bb + 0.012, 19, "rgba(120, 80, 40, 0.28)", null);
          g.top(0.05, D - 0.1, W - 0.05, D - 0.05, 19, "rgba(255, 240, 210, 0.5)", null);
        }
        if (level >= 2) g.blob(0.9, 0.55, 22, 3.2, "#ff7f50"); // 귤
      });
    case "counter": {
      // 카페 세로 카운터의 둘째 칸은 직원 통로. 그림을 비워서 바닥이 보이게 해요.
      const gap = it.id === "cafe-counter" && W >= D && W >= 4;
      const spans: [number, number][] = gap ? [[0, 1], [2, W]] : [[0, W]];
      return isoArt(it, 54, (g) => {
        for (const [a0, a1] of spans) {
          g.box(a0, 0, a1, D, 0, 38, "#f1d9c0");
          for (let i = Math.ceil(a0); i < a1; i++) {
            g.faceL(D, i + 0.08, i + 0.92, 4, 34, "#f9e9d6");
            g.faceL(D, i + 0.78, i + 0.84, 18, 26, "#c9a07a", null);
          }
          const left = a0 === 0 ? -0.02 : a0;
          const right = a1 === W ? W + 0.02 : a1;
          g.box(left, -0.02, right, D + 0.02, 38, 42, "#fff3e6"); // 상판
          if (level >= 1) g.top(left, D - 0.05, right, D + 0.02, 42, "rgba(255, 255, 255, 0.7)", null);
          if (level >= 2) for (let i = Math.ceil(a0); i < a1; i++) g.faceL(D, i + 0.1, i + 0.9, 30, 33, "rgba(255, 255, 255, 0.4)", null);
        }
        if (gap) g.top(1.08, 0.16, 1.92, Math.max(0.22, D - 0.12), 2, "#f7c2d4", null); // 통로 매트
        // 상판 소품(커피머신은 따로): 계산대, 케이크 돔, 컵 쟁반
        if (W < 4) return; // 짧은 가로 카운터(ㄴ자의 뒤쪽 벽 쪽)는 에스프레소 머신만 올라가요
        g.box(0.3, 0.4, 0.7, 0.66, 42, 45, "#3a3a46");
        g.box(0.4, 0.42, 0.6, 0.5, 45, 56, "#2c3140");
        g.faceL(0.5, 0.43, 0.57, 47, 54, "#9be0ff", null);
        g.box(2.2, 0.32, 2.8, 0.7, 42, 44, "#ffffff"); // 케이크 접시
        g.box(2.3, 0.4, 2.7, 0.62, 44, 52, "#f7b8c8");
        g.blob(2.5, 0.5, 54, 3.4, "#ff7f93");
        g.blob(2.5, 0.51, 50, 12, "rgba(214, 238, 250, 0.4)"); // 유리 돔
        g.box(3.1, 0.3, 3.9, 0.7, 42, 43.5, "#c9a27c"); // 컵 쟁반
        g.box(3.2, 0.4, 3.35, 0.55, 43.5, 50, "#ffffff");
        g.box(3.5, 0.4, 3.65, 0.55, 43.5, 50, "#ffb3cb");
        g.box(3.75, 0.4, 3.9, 0.55, 43.5, 50, "#ffffff");
      });
    }
    case "coffeeMachine":
      // 작은 에스프레소 머신: 드립 트레이 · 몸통(연분홍) · 크림 윗덮개 · 그룹헤드 + 포터필터 · 스팀 완드 · 압력계
      return isoArt(
        it,
        80,
        (g) => {
          const BODY = "#f7cfdc";
          const STEEL = "#b9bdc9";
          g.box(0.2, 0.22, 0.78, 0.84, 42, 44, "#e6d3bd"); // 드립 트레이
          g.top(0.24, 0.62, 0.74, 0.82, 44, "#8d93a1", null); // 트레이 격자
          for (let a = 0.3; a < 0.72; a += 0.1) g.top(a, 0.62, a + 0.03, 0.82, 44.2, "#6d7381", null);
          g.box(0.24, 0.2, 0.74, 0.58, 44, 66, BODY); // 몸통
          g.box(0.2, 0.17, 0.78, 0.62, 66, 71, "#fff3e6"); // 크림 윗덮개
          g.box(0.3, 0.3, 0.68, 0.5, 71, 73, "#fde4ec"); // 컵 워머 레일
          g.faceL(0.58, 0.3, 0.68, 52, 62, "#2b2b33"); // 앞 패널
          g.blob(0.4, 0.58, 58, 3.4, "#ffffff"); // 압력계
          g.blob(0.4, 0.58, 58, 1.8, "#ff8fb1");
          g.faceL(0.58, 0.54, 0.64, 56, 60, "#ffd25e", null); // 버튼
          g.box(0.38, 0.52, 0.58, 0.68, 50, 56, STEEL); // 그룹헤드
          g.box(0.4, 0.6, 0.56, 0.74, 47, 50, "#8f95a3"); // 포터필터 바스켓
          g.box(0.46, 0.7, 0.5, 0.9, 48, 50.5, "#3a2f2a"); // 포터필터 손잡이
          g.box(0.43, 0.62, 0.55, 0.74, 44, 48, "#ffffff"); // 잔
          g.top(0.45, 0.64, 0.53, 0.72, 48, "#7a4a2a", null);
          g.box(0.74, 0.34, 0.78, 0.38, 50, 64, STEEL); // 스팀 완드
          g.box(0.74, 0.34, 0.78, 0.5, 48, 51, STEEL);
          if (level >= 1) g.faceL(0.58, 0.26, 0.29, 50, 64, "rgba(255, 255, 255, 0.35)", null);
          if (level >= 2) g.blob(0.62, 0.58, 60, 1.2, "#ff6b5e"); // 표시등
        },
        undefined,
        24, // 카운터 위에 올라가 있어서 카운터보다 앞에(깊이는 px 단위라 카운터 가운데와의 차이보다 커야 해요)
      );
    case "plant": {
      const pv = plantVariant(it);
      if (pv === 1) {
        // 큰 몬스테라 화분
        return isoArt(it, 84, (g) => {
          g.box(0.28, 0.28, 0.72, 0.72, 0, 20, "#d9835a");
          g.box(0.24, 0.24, 0.76, 0.76, 20, 24, "#f2a37c");
          g.box(0.47, 0.47, 0.53, 0.53, 24, 44, "#4c7d3f");
          g.blob(0.5, 0.5, 40, 13, "#43a24f");
          g.blob(0.28, 0.6, 50, 11, "#5dbb63");
          g.blob(0.68, 0.34, 56, 11, "#4fae5a");
          g.blob(0.45, 0.4, 66, 10, "#6fcb78");
          g.blob(0.58, 0.55, 72, 7, "#8fe0a0");
          if (level >= 1) {
            g.blob(0.42, 0.37, 69, 4, "#b6efba");
            g.faceL(0.74, 0.28, 0.72, 21, 23, "rgba(255, 255, 255, 0.3)", null);
          }
        });
      }
      if (pv === 2) {
        // 튤립 화분
        return isoArt(it, 66, (g) => {
          g.box(0.3, 0.3, 0.7, 0.7, 0, 15, "#ffffff");
          g.box(0.27, 0.27, 0.73, 0.73, 15, 18, "#fde9ec");
          g.blob(0.45, 0.55, 28, 8, "#5dbb63");
          g.blob(0.58, 0.42, 30, 8, "#4fae5a");
          for (const [a, b, z] of [[0.4, 0.5, 44], [0.55, 0.42, 50], [0.5, 0.6, 40], [0.62, 0.55, 47]] as const) {
            g.box(a - 0.015, b - 0.015, a + 0.015, b + 0.015, 18, z - 4, "#4fae5a");
            g.blob(a, b, z, 5.5, "#ff9fbf");
            g.blob(a, b, z + 2, 3, "#ffc4d8");
          }
        });
      }
      return isoArt(it, 60, (g) => {
        g.box(0.3, 0.3, 0.7, 0.7, 0, 16, "#e98a5b");
        g.box(0.26, 0.26, 0.74, 0.74, 16, 19, "#f4a37a");
        g.blob(0.5, 0.5, 28, 11, "#5dbb63");
        g.blob(0.3, 0.6, 36, 9, "#43a24f");
        g.blob(0.65, 0.35, 40, 9, "#4fae5a");
        g.blob(0.45, 0.45, 48, 8, "#7fd387");
        if (level >= 1) {
          g.blob(0.42, 0.42, 51, 4, "#a5eaa9"); // 잎 하이라이트
          g.faceL(0.74, 0.3, 0.7, 17, 19, "rgba(255, 255, 255, 0.35)", null); // 화분 테 하이라이트
        }
        if (level >= 2) {
          g.blob(0.62, 0.62, 33, 6, "#4fae5a");
          g.blob(0.36, 0.38, 44, 5, "#69c973");
          g.blob(0.55, 0.52, 54, 4.5, "#8fe0a0");
          g.blob(0.58, 0.58, 36, 2.4, "#2f8a3d");
        }
      });
    }
    case "bookshelf":
      return isoArt(it, 92, (g) => {
        g.box(0, 0.1, W, D - 0.05, 0, 84, WOOD);
        const colors = ["#f08a94", "#8fb8e0", "#ffd98a", "#a6d9a4", "#c4a6e6", "#ffb6cc", "#fff8f0"];
        const fb = D - 0.05;
        for (const [k, z] of [6, 32, 58].entries()) {
          g.faceL(fb, 0.08, W - 0.08, z, z + 22, WOOD_D, null);
          for (let a = 0.14, i = k * 5; a < W - 0.2; a += 0.15, i++) {
            const hgt = i % 3 === 0 ? 14 : 18;
            g.faceL(fb, a, a + 0.11, z + 1, z + hgt, colors[i % colors.length]);
            if (level >= 1) g.faceL(fb, a + 0.01, a + 0.03, z + 3, z + hgt - 2, "rgba(255, 255, 255, 0.4)", null); // 책등 하이라이트
          }
          if (level >= 1) g.top(0.08, fb - 0.02, W - 0.08, fb, z + 0, "rgba(255, 220, 170, 0.5)", null); // 선반 앞모서리
        }
        if (level >= 2) {
          g.box(W - 0.5, fb - 0.3, W - 0.3, fb - 0.1, 28, 36, "#e98a5b"); // 선반 위 작은 화분
          g.blob(W - 0.4, fb - 0.2, 40, 4, "#5dbb63");
          g.faceL(fb, 0.08, W - 0.08, 83, 85, "rgba(255, 235, 200, 0.5)", null);
        }
      });
    case "portal":
      return drawPortalCarpet(it);
    case "fountain":
      return isoArt(it, 72, (g) => {
        g.box(0.05, 0.05, W - 0.05, D - 0.05, 0, 10, "#9aa3b2");
        g.box(0.2, 0.2, W - 0.2, D - 0.2, 10, 14, "#c5d0dc");
        g.top(0.28, 0.28, W - 0.28, D - 0.28, 14, "#6ec8ff", null);
        g.box(W / 2 - 0.18, D / 2 - 0.18, W / 2 + 0.18, D / 2 + 0.18, 14, 42, "#b0bac6");
        g.box(W / 2 - 0.35, D / 2 - 0.35, W / 2 + 0.35, D / 2 + 0.35, 42, 48, "#d5dde6");
        g.blob(W / 2, D / 2, 52, 6, "#9adfff");
        if (level >= 1) {
          g.blob(W / 2 - 0.15, D / 2, 58, 4, "rgba(255,255,255,0.55)");
          g.blob(W / 2 + 0.12, D / 2 + 0.1, 56, 3.5, "rgba(180,230,255,0.7)");
        }
      });
    case "bench": {
      // 기본(방향 없음·N): 등받이가 +y(S) 쪽 → 앉으면 N을 봐요. S: 등받이가 -y 쪽. W/E: 긴 변이 y 방향이고 등받이가 보는 쪽 반대편.
      const fc = it.facing ?? "N";
      const seat = (g: Painter) => {
        g.box(0.1, 0.15, W - 0.1, D - 0.1, 0, 6, WOOD_D);
        g.box(0.08, 0.12, W - 0.08, D - 0.08, 10, 16, WOOD_L);
      };
      if (fc === "W" || fc === "E") {
        const backWest = fc === "E"; // E를 보면 등받이는 서쪽(-x)
        return isoArt(
          it,
          36,
          (g) => {
            seat(g);
            if (backWest) g.box(0.08, 0.12, 0.24, D - 0.12, 16, 32, WOOD);
          },
          (g) => {
            if (!backWest) g.box(W - 0.24, 0.12, W - 0.08, D - 0.12, 16, 32, WOOD);
          },
        );
      }
      return isoArt(
        it,
        36,
        (g) => {
          seat(g);
          if (level >= 1 && fc !== "S") g.top(0.12, 0.2, W - 0.12, 0.28, 16, "rgba(255,230,180,0.4)", null);
          if (fc === "S") g.box(0.08, 0.08, W - 0.08, 0.22, 16, 32, WOOD);
        },
        (g) => {
          if (fc === "S") return;
          g.box(0.08, D - 0.22, W - 0.08, D - 0.08, 16, 32, WOOD);
          if (level >= 1) g.faceL(D - 0.08, 0.2, W - 0.2, 22, 24, "rgba(255,255,255,0.2)", null);
        },
      );
    }
    case "foodTruck":
      return it.food === "hotdog" ? drawHotdogTruck(it) : drawIcecreamTruck(it);
    case "tree":
      return isoArt(it, 96, (g) => {
        g.box(0.38, 0.38, 0.62, 0.62, 0, 28, WOOD_D);
        g.blob(0.5, 0.5, 40, 16, "#3f9a45");
        g.blob(0.35, 0.55, 52, 12, "#4fad58");
        g.blob(0.62, 0.4, 58, 11, "#5dbb63");
        if (level >= 1) g.blob(0.48, 0.42, 70, 7, "#8fe0a0");
      });
    case "hedge":
      return isoArt(it, 40, (g) => {
        g.box(0.05, 0.15, W - 0.05, D - 0.1, 0, 28, "#3f8a3a");
        g.blob(0.35, 0.45, 30, 8, "#5dbb63");
        g.blob(0.7, 0.5, 32, 7, "#4fae5a");
        if (level >= 1) g.top(0.1, 0.2, W - 0.1, D - 0.15, 28, "#6fce68", null);
      });
    case "shop":
      return isoArt(it, 90, (g) => {
        g.box(0.05, 0.1, W - 0.05, D - 0.05, 0, 10, WOOD_D);
        g.box(0.05, 0.1, W - 0.05, D - 0.05, 10, 58, "#fff5e8");
        g.box(0.05, 0.1, W - 0.05, D - 0.05, 58, 72, "#e94f4f");
        g.top(0.1, 0.15, W - 0.1, D - 0.1, 72, "#ff8a3d", null);
        g.box(0.35, 0.25, W - 0.9, D - 0.2, 22, 48, "#1a1f2a");
        g.faceL(D - 0.05, 0.4, W - 1.0, 26, 46, "#8fd6ff", null);
        g.box(W - 0.85, 0.2, W - 0.15, D - 0.15, 18, 40, WOOD);
        g.box(W - 0.75, 0.3, W - 0.25, D - 0.25, 40, 46, "#ffd25e"); // 진열
        if (level >= 1) {
          g.faceL(D - 0.05, 0.2, W - 0.2, 70, 72, "rgba(255,255,255,0.4)", null);
          g.box(0.4, 0.2, 1.1, 0.35, 72, 86, "#ffffff"); // 간판
        }
      });
    case "lamp":
      return isoArt(it, 52, (g) => {
        g.box(0.42, 0.42, 0.58, 0.58, 0, 4, "#d9b48c");
        g.box(0.46, 0.46, 0.54, 0.54, 4, 28, "#c9a27c");
        g.box(0.28, 0.28, 0.72, 0.72, 28, 36, "#f6e2b8");
        g.top(0.3, 0.3, 0.7, 0.7, 36, "#fff4d6", null);
        if (level >= 1) g.glow(0.5, 0.5, 32, 14, 10, "rgba(255, 220, 150, 0.35)");
      });
    case "floorLamp":
      return isoArt(it, 88, (g) => {
        g.box(0.35, 0.35, 0.65, 0.65, 0, 6, "#b08a6a");
        g.box(0.46, 0.46, 0.54, 0.54, 6, 54, "#c9a27c");
        g.box(0.22, 0.22, 0.78, 0.78, 54, 72, "#f0d9a8");
        g.top(0.28, 0.28, 0.72, 0.72, 72, "#fff1cc", null);
        if (level >= 1) g.glow(0.5, 0.5, 60, 18, 14, "rgba(255, 210, 140, 0.4)");
      });
    case "roundTable":
      return isoArt(it, 34, (g) => {
        const cx = W / 2;
        const cy = D / 2;
        g.box(cx - 0.08, cy - 0.08, cx + 0.08, cy + 0.08, 0, 16, WOOD_D);
        g.blob(cx, cy, 18, Math.max(12, W * 14), WOOD_L); // 상판이 2x2 발자국을 거의 채워요(의자 칸 바로 앞까지)
        g.blob(cx, cy, 20, Math.max(9, W * 11.5), WOOD);
        if (level >= 1) g.blob(cx - 0.1, cy - 0.1, 22, Math.max(4, W * 4), "rgba(255,240,210,0.45)");
        if (W >= 2) {
          g.box(cx - 0.06, cy - 0.06, cx + 0.06, cy + 0.06, 20, 25, "#ff8fb1"); // 작은 꽃병
          g.blob(cx, cy, 28, 3.6, "#ef9bb5");
        }
      });
    case "meetingTable":
      return illustratedTable(it);
    case "armchair":
      return armchairArt(it, level);
    case "displayCase": {
      // 카페 진열장: 카운터와 같은 높이 몸통 + 모서리 기둥이 있는 유리 쇼케이스(W = 긴 쪽)
      return isoArt(it, 72, (g) => {
        g.box(0, 0, W, D, 0, 38, "#f1d9c0");
        for (let i = 0; i < W; i++) g.faceL(D, i + 0.1, i + 0.9, 4, 34, "#f9e9d6");
        g.box(-0.02, -0.02, W + 0.02, D + 0.02, 38, 42, "#fff3e6"); // 카운터와 같은 상판 높이
        const cakes = ["#f7b8c8", "#fff0c9", "#e9a07f", "#f7b8c8", "#c8e6b6", "#fff0c9"];
        g.faceL(0.14, 0.04, W - 0.04, 42, 60, "rgba(206, 232, 246, 0.3)", null); // 뒷유리
        g.box(0.06, 0.16, W - 0.06, D - 0.16, 50, 51.5, "#fbf1e4"); // 가운데 선반
        for (let i = 0; i < W * 2; i++) {
          g.blob(0.25 + i * 0.5, D / 2, 46, 5, cakes[i % cakes.length]);
          g.blob(0.25 + i * 0.5, D / 2, 49, 2.4, "#ff7f93");
          g.blob(0.25 + i * 0.5, D / 2, 55, 4.6, cakes[(i + 2) % cakes.length]);
        }
        g.faceL(D - 0.04, 0.04, W - 0.04, 42, 60, "rgba(214, 238, 250, 0.3)"); // 앞유리
        for (const a of [0.04, W - 0.08]) for (const b of [0.1, D - 0.1]) g.box(a, b - 0.03, a + 0.04, b + 0.03, 42, 60, "#e9d3b8"); // 모서리 기둥
        g.box(0, 0.02, W, D, 60, 63, "#f1d9c0"); // 지붕(몸통과 같은 폭)
        if (level >= 1) g.faceL(D - 0.04, 0.16, 0.22, 44, 58, "rgba(255, 255, 255, 0.5)", null);
      });
    }
    case "cafeSign": {
      // "Cafe" 칠판 입간판(A자 모양). 앞면은 facing(S 또는 E) 쪽을 봐요.
      return isoArt(it, 52, (g) => {
        g.box(0.14, 0.5, 0.22, 0.58, 0, 30, "#b98a5a"); // 뒷다리
        g.box(0.78, 0.5, 0.86, 0.58, 0, 30, "#b98a5a");
        g.box(0.1, 0.34, 0.9, 0.46, 2, 44, "#c99a68"); // 나무 틀
        g.faceL(0.46, 0.16, 0.84, 8, 40, "#2b2b32", null); // 칠판(글씨보다 넉넉히)
        g.faceL(0.46, 0.16, 0.84, 38, 40, "#e8c9a0", null);
        g.text(0.5, 0.46, 30, "Cafe", 9, "#ffffff");
        g.faceL(0.46, 0.3, 0.7, 20, 21.2, "#ffd0dd", null);
        g.blob(0.5, 0.47, 14, 2.2, "#ffd0dd");
      });
    }
    case "stool":
      // 카페 바 스툴: 분홍 둥근 방석 + 가는 다리 + 발받침
      return isoArt(it, 44, (g) => {
        g.blob(0.5, 0.5, 2, 9, "#c9a27c");
        g.box(0.46, 0.46, 0.54, 0.54, 2, 22, "#c9a27c");
        g.box(0.22, 0.22, 0.78, 0.78, 22, 27, "#f3a9bd");
        g.blob(0.5, 0.5, 28, 11, "#f8b9cb");
        g.blob(0.46, 0.46, 29, 5, "rgba(255, 255, 255, 0.4)");
      });
    case "ottoman":
      return isoArt(it, 30, (g) => {
        g.blob(0.5, 0.5, 4, 11, "#f3a9bd");
        g.box(0.22, 0.22, 0.78, 0.78, 4, 16, "#f8b9cb");
        g.blob(0.5, 0.5, 17, 11.5, "#fbc9d8");
        g.blob(0.46, 0.46, 19, 5, "rgba(255, 255, 255, 0.45)");
      });
    case "window":
    case "wallClock":
    case "whiteboard":
    case "neonSign":
    case "rug":
      return null; // 배경에 같이 그려요
  }
}

const furnitureCache = new Map<string, FurnitureArt | null>();
/** 디테일 단계별 가구 그림 캐시를 비워요(품질을 낮췄을 때 메모리를 돌려줘요). 현재 단계는 남겨요. */
export function trimFurnitureCache(keepLevel: number) {
  for (const k of [...furnitureCache.keys()]) if (!k.startsWith(`${keepLevel}|`)) furnitureCache.delete(k);
}
/** 스프라이트 로드 완료 후처럼 가구 그림을 처음부터 다시 그려야 할 때 전부 비워요. */
export function invalidateFurnitureCache() {
  furnitureCache.clear();
}
/** 같은 종류·크기(소파는 양 끝 모양까지)면 그림이 같아서 한 번만 그려요. */
function furnitureKey(it: Furniture): string {
  const variant =
    it.kind === "sofa"
      ? it.id === "sofa1"
        ? "L"
        : it.id === "sofa4" || it.id === "sofa5"
          ? "R"
          : "M"
      : it.kind === "foodTruck"
        ? `:${it.food ?? "x"}`
        : "";
  const extra = (it.facing ? ":" + it.facing : "") + (it.kind === "plant" ? ":p" + plantVariant(it) : "") + (it.kind === "portal" ? ":" + it.portalTo : "");
  return `${it.kind}:${it.w}x${it.h}${variant}${extra}`;
}
export function cachedFurnitureArt(it: Furniture, level = 0): { key: string; art: FurnitureArt } | null {
  const key = `${level}|${furnitureKey(it)}`;
  if (!furnitureCache.has(key)) furnitureCache.set(key, drawFurniture(it, level));
  const art = furnitureCache.get(key);
  return art ? { key, art } : null;
}
