// 탈것 그림. 캐릭터 시트는 건드리지 않고, 발 옆에 겹쳐 그려요.
// 칸: 가로 2장(모션), 세로 4줄(앞-몸, 앞-위에 겹치는 부분, 뒤-몸, 뒤-위에 겹치는 부분).
import type { RideId } from "../shared/protocol";

export const RIDE_W = 64;
export const RIDE_H = 44;
/** 발이 닿는 줄. 스프라이트 앵커의 y. */
export const RIDE_GROUND = 34;
export const RIDE_COLS = 2;
export const RIDE_ROWS = 4;

const INK = "#2a1f2e";

type Px = (x: number, y: number, w: number, h: number, c: string) => void;

function wheel(p: Px, cx: number, cy: number, rx: number, ry: number, frame: number) {
  for (let y = -ry; y <= ry; y++) {
    const t = 1 - (y * y) / (ry * ry);
    if (t <= 0) continue;
    const half = Math.max(1, Math.round(rx * Math.sqrt(t)));
    p(cx - half, cy + y, half * 2 + 1, 1, "#1a1a22");
    if (half > 2) p(cx - half + 1, cy + y, half * 2 - 1, 1, y === 0 ? "#3a3a44" : "#1a1a22");
  }
  p(cx - 1, cy - 1, 3, 3, "#ececf4");
  const o = frame ? 1 : 0;
  p(cx - rx + 2, cy + o, rx * 2 - 3, 1, "#f7f7fb");
  p(cx, cy - ry + 2 + o, 1, Math.max(2, ry * 2 - 4), "#f7f7fb");
}

function drawBoard(p: Px, _layer: "body" | "over", frame: number) {
  if (_layer === "over") return;
  const y = 30 - (frame ? 1 : 0);
  const slide = frame ? 2 : 0;
  p(16, y, 32, 3, "#e0a15a");
  p(18, y, 28, 1, "#f2c48a");
  p(14, y + 1, 4, 2, "#c9843a");
  p(46, y + 1, 4, 2, "#c9843a");
  p(22, y + 3, 6, 2, "#8d9199");
  p(36, y + 3, 6, 2, "#8d9199");
  wheel(p, 24 + slide, 36, 3, 2, frame);
  wheel(p, 42 + slide, 36, 3, 2, frame);
}

function skate(p: Px, x: number, y: number) {
  p(x, y, 9, 5, "#f4f6fb");
  p(x + 1, y + 1, 3, 2, "#d5dbe8");
  p(x, y + 4, 10, 2, INK);
  p(x + 1, y + 6, 2, 2, "#22242c");
  p(x + 6, y + 6, 2, 2, "#22242c");
}

function drawInline(p: Px, layer: "body" | "over", frame: number) {
  if (layer === "body") return;
  // 걷기 칸과 맞춰, 한쪽 발이 들릴 때 그 스케이트도 올라가요.
  if (frame === 0) {
    skate(p, 20, 24);
    skate(p, 34, 27);
  } else {
    skate(p, 18, 27);
    skate(p, 36, 24);
  }
}

function bikeFrame(p: Px, color: string, frame: number, glow: string | null) {
  wheel(p, 14, 32, 7, 5, frame);
  wheel(p, 50, 32, 7, 5, frame);
  p(18, 30, 28, 2, color);
  p(30, 20, 2, 12, color);
  p(20, 24, 14, 2, color);
  p(32, 22, 14, 2, color);
  p(28, 18, 8, 2, INK);
  p(30, 16, 4, 2, "#f2d2c4");
  const pedalY = frame ? 28 : 33;
  const pedalX = frame ? 34 : 26;
  p(pedalX, pedalY, 5, 2, "#f4f4f8");
  p(30, 30, pedalX - 28, 1, "#9aa0aa");
  if (glow) p(24, 26, 8, 5, glow);
}

function drawBicycle(p: Px, layer: "body" | "over", frame: number) {
  if (layer === "over") {
    p(44, 14, 2, 10, "#3d7ea6");
    p(40, 14, 12, 2, INK);
    p(50, 12, 2, 4, "#f4f4f8");
    return;
  }
  bikeFrame(p, "#3d7ea6", frame, null);
}

function drawEbike(p: Px, layer: "body" | "over", frame: number) {
  if (layer === "over") {
    p(44, 14, 2, 10, "#2f6b4f");
    p(40, 14, 12, 2, INK);
    p(46, 10, 2, 4, "#b8ffd4");
    return;
  }
  bikeFrame(p, "#2f6b4f", frame, frame ? "#d8ffe8" : "#7dffb2");
  p(36, 24, 2, 3, frame ? "#fff6a8" : "#ffe14a");
}

function drawMotorcycle(p: Px, layer: "body" | "over", frame: number) {
  if (layer === "over") {
    p(46, 16, 3, 8, "#c23b4a");
    p(44, 14, 10, 3, INK);
    p(52, 15, 3, 2, "#ffe56a");
    return;
  }
  wheel(p, 16, 33, 8, 5, frame);
  wheel(p, 48, 33, 8, 5, frame);
  p(18, 24, 26, 8, "#c23b4a");
  p(20, 22, 16, 4, "#e15a66");
  p(16, 28, 8, 4, "#8e2430");
  p(40, 26, 10, 4, "#8e2430");
  p(28, 20, 8, 3, INK);
  const puff = frame ? 8 : 12;
  p(puff, 26, 4, 3, "#d7d7e0");
  p(puff - 3, 24, 3, 2, "#ececf2");
}

function drawTruck(p: Px, layer: "body" | "over", frame: number, back: boolean) {
  const steel = "#d5d8df";
  const shade = "#aeb4be";
  const glass = "#1b2430";
  if (!back && layer === "body") {
    p(18, 12, 28, 4, steel);
    p(16, 16, 34, 16, shade);
    p(22, 16, 16, 8, glass);
    p(44, 18, 12, 12, steel);
    return;
  }
  if (!back && layer === "over") {
    p(6, 24, 14, 8, steel);
    p(4, 28, 8, 4, shade);
    p(8, 30, 48, 4, steel);
    p(20, 14, 20, 1, steel);
    p(20, 14, 1, 10, steel);
    p(39, 14, 1, 10, steel);
    p(20, 23, 20, 1, shade);
    p(8, 22, 4, 2, frame ? "#ffb4b4" : "#ff4d4d");
    wheel(p, 16, 34, 6, 4, frame);
    wheel(p, 48, 34, 6, 4, frame);
    return;
  }
  if (back && layer === "body") {
    p(14, 14, 36, 16, steel);
    p(18, 16, 28, 8, glass);
    p(20, 28, 24, 4, shade);
    return;
  }
  p(12, 30, 40, 4, steel);
  p(16, 18, 32, 2, shade);
  wheel(p, 16, 34, 6, 4, frame);
  wheel(p, 48, 34, 6, 4, frame);
  p(46, 26, 4, 2, frame ? "#ffb4b4" : "#ff4d4d");
}

function draw(p: Px, ride: RideId, back: boolean, layer: "body" | "over", frame: number) {
  if (ride === "board") return drawBoard(p, layer, frame);
  if (ride === "inline") return drawInline(p, layer, frame);
  if (ride === "bicycle") return drawBicycle(p, layer, frame);
  if (ride === "ebike") return drawEbike(p, layer, frame);
  if (ride === "motorcycle") return drawMotorcycle(p, layer, frame);
  drawTruck(p, layer, frame, back);
}

function outline(ctx: CanvasRenderingContext2D) {
  const img = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  const d = img.data;
  const out = new Uint8ClampedArray(d);
  const alpha = (x: number, y: number) => (x < 0 || y < 0 || x >= ctx.canvas.width || y >= ctx.canvas.height ? 0 : d[(y * ctx.canvas.width + x) * 4 + 3]);
  for (let y = 0; y < ctx.canvas.height; y++) {
    for (let x = 0; x < ctx.canvas.width; x++) {
      if (alpha(x, y) > 0) continue;
      const fx = x % RIDE_W;
      const fy = y % RIDE_H;
      const n =
        (fx > 0 && alpha(x - 1, y)) || (fx < RIDE_W - 1 && alpha(x + 1, y)) || (fy > 0 && alpha(x, y - 1)) || (fy < RIDE_H - 1 && alpha(x, y + 1));
      if (!n) continue;
      const i = (y * ctx.canvas.width + x) * 4;
      out[i] = 42;
      out[i + 1] = 31;
      out[i + 2] = 46;
      out[i + 3] = 255;
    }
  }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);
}

const cache = new Map<RideId, HTMLCanvasElement>();

/** 탈것 시트. 같은 종류는 한 장만 만들어요. */
export function buildRideSheet(ride: RideId): HTMLCanvasElement {
  const hit = cache.get(ride);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = RIDE_W * RIDE_COLS;
  c.height = RIDE_H * RIDE_ROWS;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const views: { back: boolean; layer: "body" | "over" }[] = [
    { back: false, layer: "body" },
    { back: false, layer: "over" },
    { back: true, layer: "body" },
    { back: true, layer: "over" },
  ];
  views.forEach((view, row) => {
    for (let frame = 0; frame < RIDE_COLS; frame++) {
      const ox = frame * RIDE_W;
      const oy = row * RIDE_H;
      const p: Px = (x, y, w, h, col) => {
        const x0 = Math.max(0, x);
        const y0 = Math.max(0, y);
        const x1 = Math.min(RIDE_W, x + w);
        const y1 = Math.min(RIDE_H, y + h);
        if (x1 <= x0 || y1 <= y0) return;
        ctx.fillStyle = col;
        ctx.fillRect(ox + x0, oy + y0, x1 - x0, y1 - y0);
      };
      draw(p, ride, view.back, view.layer, frame);
    }
  });
  outline(ctx);
  cache.set(ride, c);
  return c;
}
