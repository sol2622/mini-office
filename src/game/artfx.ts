// 중·상 품질에서만 쓰는 효과 그림: 조명(창가 빛줄기, 벽 램프 글로우, 비네팅·색감), 그림자·먼지 같은 작은 텍스처.
// 전부 Canvas 2D로 코드에서 그려요(외부 이미지 없음).
import { FURNITURE, TILE, WALL_LIGHTS } from "../shared/map";
import { ROOM, VIEW_H, VIEW_W, toScreen } from "./iso";

/** 벽 램프 위치: wall "R"=뒤쪽 오른편 벽(a=타일 x), "L"=뒤쪽 왼편 벽(a=타일 y). 배치는 src/shared/map.ts 의 WALL_LIGHTS. */
export const SCONCES: { wall: "R" | "L"; at: number; z: number }[] = WALL_LIGHTS;

/** 램프의 화면 좌표와 램프 바로 아래 바닥 좌표 */
export function sconceScreen(s: (typeof SCONCES)[number]) {
  const { u0, v0 } = ROOM;
  const lamp = s.wall === "R" ? toScreen(s.at * TILE, v0 * TILE, s.z) : toScreen(u0 * TILE, s.at * TILE, s.z);
  const floor = s.wall === "R" ? toScreen(s.at * TILE, (v0 + 1.3) * TILE, 0) : toScreen((u0 + 1.3) * TILE, s.at * TILE, 0);
  return { lamp, floor };
}

/** 책상 위 모니터 화면 중심의 화면 좌표(글로우 위치) */
export function monitorSpots(): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const f of FURNITURE) {
    if (f.kind !== "desk") continue;
    for (const m of [0.22, f.w / 2 + 0.18]) {
      const p = toScreen((f.x + m + 0.3) * TILE, (f.y + 0.2) * TILE, 47);
      out.push({ x: p.x, y: p.y });
    }
  }
  return out;
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return { c, ctx: c.getContext("2d")! };
}

function floorClip(ctx: CanvasRenderingContext2D) {
  const { u0, v0, u1, v1 } = ROOM;
  const pts = [toScreen(u0 * TILE, v0 * TILE), toScreen(u1 * TILE, v0 * TILE), toScreen(u1 * TILE, v1 * TILE), toScreen(u0 * TILE, v1 * TILE)];
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();
}

function radial(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number, squashY = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, squashY);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.45, `rgba(${rgb},${a * 0.42})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

/** 창가 빛줄기가 바닥에 닿는 모양(창마다). 먼지 입자도 이 안에서 떠다녀요. */
export function shaftGeometry() {
  const { v0 } = ROOM;
  const L = 6.5; // 바닥에서 빛이 뻗는 길이(타일)
  const D = 2.4; // 옆으로 밀리는 정도(타일): 해가 왼쪽 위에서 비스듬히 들어와요
  return FURNITURE.filter((f) => f.kind === "window").map((f) => {
    const a0 = f.x + 0.2;
    const a1 = f.x + f.w - 0.2;
    // t: 벽에서 얼마나 떨어졌나(0~1), s: 창 폭의 어디(0~1) → 바닥 좌표(타일)
    const at = (t: number, s: number) => ({ a: a0 + (a1 - a0) * s + D * t, b: v0 + L * t });
    return { at, a0, a1 };
  });
}

export interface LightingCanvases {
  /** 창가 빛줄기(add) */
  shafts: HTMLCanvasElement;
  /** 벽 램프·창 글로우, 바닥에 떨어지는 빛(add) */
  glow: HTMLCanvasElement;
  /** 비네팅·색감(일반 알파) */
  grade: HTMLCanvasElement;
}

/** 조명 텍스처 3장. detail 1=중, 2=상. */
export function drawLighting(detail: 1 | 2): LightingCanvases {
  const high = detail >= 2;
  // --- 빛줄기
  const sh = canvas(VIEW_W, VIEW_H);
  {
    const ctx = sh.ctx;
    ctx.save();
    floorClip(ctx);
    for (const g of shaftGeometry()) {
      // 세로 창살만 나눠요. 가로는 끊지 않아서 빛줄기가 중간에 잘려 보이지 않아요.
      const cols = [
        [0.02, 0.48],
        [0.52, 0.98],
      ];
      for (const [s0, s1] of cols) {
        const p = [g.at(0, s0), g.at(0, s1), g.at(1, s1), g.at(1, s0)].map((q) => toScreen(q.a * TILE, q.b * TILE));
        const g0 = toScreen(g.at(0, 0.5).a * TILE, g.at(0, 0.5).b * TILE);
        const g1 = toScreen(g.at(1, 0.5).a * TILE, g.at(1, 0.5).b * TILE);
        const grad = ctx.createLinearGradient(g0.x, g0.y, g1.x, g1.y);
        grad.addColorStop(0, `rgba(255, 244, 206, ${high ? 0.42 : 0.4})`);
        grad.addColorStop(0.55, `rgba(255, 244, 206, ${high ? 0.16 : 0.12})`);
        grad.addColorStop(1, "rgba(255, 244, 206, 0)");
        // 가장자리를 부드럽게: 안쪽으로 조금씩 좁힌 겹을 포개요(경계선이 칼같이 보이지 않게)
        const mid = { x: p.reduce((a, q) => a + q.x, 0) / 4, y: p.reduce((a, q) => a + q.y, 0) / 4 };
        ctx.fillStyle = grad;
        for (const k of [1, 0.9, 0.8, 0.7]) {
          ctx.globalAlpha = 0.34;
          ctx.beginPath();
          p.forEach((q, i) => {
            const x = mid.x + (q.x - mid.x) * k;
            const y = mid.y + (q.y - mid.y) * k;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          });
          ctx.closePath();
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }
  // --- 글로우
  const gl = canvas(VIEW_W, VIEW_H);
  {
    const ctx = gl.ctx;
    // 창 둘레의 은은한 하늘빛
    for (const f of FURNITURE.filter((x) => x.kind === "window")) {
      const p = toScreen((f.x + f.w / 2) * TILE, ROOM.v0 * TILE, 62);
      radial(ctx, p.x, p.y, high ? 90 : 70, "190, 225, 255", high ? 0.17 : 0.14, 0.9);
    }
    // 벽 램프: 벽에 번지는 빛 + 바닥에 떨어지는 빛 웅덩이
    for (const s of SCONCES) {
      const { lamp, floor } = sconceScreen(s);
      radial(ctx, lamp.x, lamp.y, high ? 92 : 72, "255, 214, 140", high ? 0.62 : 0.5);
      ctx.save();
      floorClip(ctx);
      radial(ctx, floor.x, floor.y, high ? 118 : 90, "255, 205, 130", high ? 0.3 : 0.22, 0.5);
      ctx.restore();
    }
    if (high) {
      // 소파 쪽 러그에 번지는 따뜻한 빛, 커피머신 표시등
      const rug = FURNITURE.find((f) => f.kind === "rug");
      if (rug) {
        const p = toScreen((rug.x + rug.w / 2) * TILE, (rug.y + rug.h / 2) * TILE);
        ctx.save();
        floorClip(ctx);
        radial(ctx, p.x, p.y, 150, "255, 196, 150", 0.2, 0.5);
        ctx.restore();
      }
      const cm = FURNITURE.find((f) => f.kind === "coffeeMachine");
      if (cm) {
        const p = toScreen((cm.x + 0.5) * TILE, (cm.y + 0.3) * TILE, 78);
        radial(ctx, p.x, p.y, 26, "255, 120, 100", 0.5);
      }
    }
  }
  // --- 비네팅 + 색감
  const gr = canvas(VIEW_W, VIEW_H);
  {
    const ctx = gr.ctx;
    ctx.save();
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(VIEW_W / VIEW_H, 1);
    const R = VIEW_H * 0.78;
    const g = ctx.createRadialGradient(0, 0, R * 0.42, 0, 0, R);
    g.addColorStop(0, "rgba(70, 30, 80, 0)");
    g.addColorStop(1, `rgba(70, 30, 80, ${high ? 0.22 : 0.15})`);
    ctx.fillStyle = g;
    ctx.fillRect(-R * 1.6, -R * 1.2, R * 3.2, R * 2.4);
    ctx.restore();
    // 위쪽은 따뜻하게(창가 햇빛), 아래쪽은 살짝 차갑게
    const warm = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    warm.addColorStop(0, `rgba(255, 190, 120, ${high ? 0.1 : 0.07})`);
    warm.addColorStop(0.55, "rgba(255, 190, 120, 0)");
    warm.addColorStop(1, `rgba(90, 110, 190, ${high ? 0.1 : 0.06})`);
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  return { shafts: sh.c, glow: gl.c, grade: gr.c };
}

/** 캐릭터 그림자: 가운데가 진하고 가장자리로 부드럽게 사라지는 타원(투명 배경, 흰색 아님 어두운 보라) */
export function shadowCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(64, 32);
  ctx.translate(32, 16);
  ctx.scale(1, 0.5);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
  g.addColorStop(0, "rgba(58, 28, 60, 0.55)");
  g.addColorStop(0.55, "rgba(58, 28, 60, 0.3)");
  g.addColorStop(1, "rgba(58, 28, 60, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(-32, -32, 64, 64);
  return c;
}

/** 작은 부드러운 점(먼지 입자) */
export function dotCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(16, 16);
  const g = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
  g.addColorStop(0, "rgba(255, 252, 236, 1)");
  g.addColorStop(0.4, "rgba(255, 248, 220, 0.5)");
  g.addColorStop(1, "rgba(255, 248, 220, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 16);
  return c;
}

/** 모니터 빛(하늘색 글로우) */
export function monitorGlowCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(64, 64);
  radial(ctx, 32, 32, 32, "140, 210, 255", 0.9);
  return c;
}
