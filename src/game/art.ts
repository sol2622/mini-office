// 오피스 배경(벽/바닥/러그)과 가구를 코드로 그리는 픽셀아트예요.
import { COLS, ROWS, TILE, WALL_ROWS, FURNITURE, type Furniture } from "../shared/map";

const U = 2; // 픽셀아트 한 칸 = 2px

function mk(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const p = (x: number, y: number, ww: number, hh: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x * U, y * U, ww * U, hh * U);
  };
  return { c, ctx, p };
}

/** 벽, 바닥, 러그까지 한 장에 그린 배경 */
export function drawBackground(): HTMLCanvasElement {
  const { c, ctx, p } = mk(COLS * TILE, ROWS * TILE);
  const T = TILE / U; // 16
  // 바닥: 따뜻한 나무 마루
  for (let y = WALL_ROWS; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const base = (x + y) % 2 ? "#e9c48f" : "#e4bd86";
      p(x * T, y * T, T, T, base);
      p(x * T, y * T + 7, T, 1, "#d6aa72");
      p(x * T, y * T + 15, T, 1, "#d6aa72");
      p(x * T + ((y * 5) % 12), y * T, 1, 7, "#d9b07a");
      p(x * T + ((y * 7 + 6) % 14), y * T + 8, 1, 7, "#d9b07a");
    }
  // 위쪽 벽: 파스텔 줄무늬 벽지 + 걸레받이
  for (let x = 0; x < COLS * T; x++) p(x, 0, 1, WALL_ROWS * T, Math.floor(x / 4) % 2 ? "#fde3ea" : "#fbd5df");
  for (let x = 0; x < COLS * T; x += 8) p(x + 2, 6, 2, 2, "#ffffff");
  p(0, WALL_ROWS * T - 3, COLS * T, 3, "#b98a5b");
  p(0, WALL_ROWS * T - 3, COLS * T, 1, "#d4a574");
  // 옆/아래 벽 테두리
  p(0, WALL_ROWS * T, 4, (ROWS - WALL_ROWS) * T, "#f2c4d0");
  p(COLS * T - 4, WALL_ROWS * T, 4, (ROWS - WALL_ROWS) * T, "#f2c4d0");
  p(0, ROWS * T - 6, COLS * T, 6, "#f2c4d0");
  p(0, ROWS * T - 6, COLS * T, 1, "#d79fb0");
  // 러그
  for (const r of FURNITURE.filter((f) => f.kind === "rug")) {
    const x0 = r.x * T;
    const y0 = r.y * T;
    const w = r.w * T;
    const h = r.h * T;
    ctx.fillStyle = "#b7e3e4";
    ctx.beginPath();
    ctx.roundRect(x0 * U + 4, y0 * U + 4, w * U - 8, h * U - 8, 24);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.roundRect(x0 * U + 14, y0 * U + 14, w * U - 28, h * U - 28, 16);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  return c;
}

export interface FurnitureArt {
  canvas: HTMLCanvasElement;
  /** 타일 영역 위로 튀어나온 높이(px) */
  offsetY: number;
}

const WOOD = "#b07a4a";
const WOOD_D = "#8a5a33";
const WOOD_L = "#cf9a63";

/** 가구 하나를 그려요. 같은 종류는 크기만 다르고 그림 규칙이 같아요. */
export function drawFurniture(it: Furniture): FurnitureArt | null {
  const T = TILE / U;
  const W = it.w * T;
  const H = it.h * T;
  switch (it.kind) {
    case "desk": {
      const top = 10;
      const { c, p } = mk(it.w * TILE, it.h * TILE + top * U);
      p(0, 4 + top - 4, W, 10, WOOD_L); // 상판
      p(0, top + 6, W, 1, WOOD);
      p(0, top + 7, W, H - 9, WOOD); // 앞판
      p(1, top + 8, W - 2, 1, WOOD_D);
      p(1, H + top - 3, 2, 3, WOOD_D);
      p(W - 3, H + top - 3, 2, 3, WOOD_D);
      for (const mx of [3, W / 2 + 3]) {
        p(mx, 0, 10, 8, "#3b3f4e"); // 모니터
        p(mx + 1, 1, 8, 6, "#7ec8ff");
        p(mx + 2, 2, 3, 1, "#c9ecff");
        p(mx + 4, 8, 2, 2, "#3b3f4e");
        p(mx + 1, 11, 8, 2, "#f4f4f4"); // 키보드
      }
      p(W / 2 - 2, 9, 3, 3, "#ff8fb1"); // 머그
      return { canvas: c, offsetY: top * U };
    }
    case "chair": {
      const { c, p } = mk(TILE, TILE);
      p(4, 2, 8, 7, "#6c7ae0");
      p(5, 3, 6, 5, "#8792f0");
      p(3, 9, 10, 4, "#4a55b8"); // 등받이(아래쪽)
      p(7, 13, 2, 2, "#3b3f4e");
      p(4, 15, 8, 1, "#3b3f4e");
      return { canvas: c, offsetY: 0 };
    }
    case "sofa": {
      const left = it.id === "sofa1";
      const right = it.id === "sofa5";
      const { c, p } = mk(TILE, TILE);
      p(0, 3, T, 7, "#ff9ec4"); // 방석
      p(0, 3, T, 1, "#ffc1da");
      p(0, 9, T, 6, "#e9739f"); // 등받이
      p(0, 9, T, 1, "#ff8fb6");
      if (left) p(0, 2, 3, 13, "#d9608c");
      if (right) p(T - 3, 2, 3, 13, "#d9608c");
      p(7, 4, 2, 5, "#f58ab3");
      return { canvas: c, offsetY: 0 };
    }
    case "coffeeTable": {
      const top = 4;
      const { c, p } = mk(it.w * TILE, it.h * TILE + top * U);
      p(1, top + 2, W - 2, 8, WOOD_L);
      p(1, top + 10, W - 2, 3, WOOD);
      p(2, top + 13, 2, 3, WOOD_D);
      p(W - 4, top + 13, 2, 3, WOOD_D);
      p(8, top - 1, 4, 4, "#ffffff");
      p(9, top, 2, 2, "#7a4a2a");
      p(W - 14, top + 1, 8, 3, "#ffd25e"); // 과자 접시
      p(W / 2 - 1, top - 2, 3, 3, "#5dbb63");
      return { canvas: c, offsetY: top * U };
    }
    case "counter": {
      const top = 6;
      const { c, p } = mk(it.w * TILE, it.h * TILE + top * U);
      p(0, 0, W, 6, "#f3efe6");
      p(0, 5, W, 1, "#d8d0c0");
      p(0, 6, W, H + top - 6, "#cfd8e3");
      for (let x = 1; x < W - 1; x += 8) {
        p(x, 8, 7, H + top - 10, "#e2e9f1");
        p(x + 5, 12, 1, 3, "#8a97a8");
      }
      return { canvas: c, offsetY: top * U };
    }
    case "coffeeMachine": {
      const top = 16;
      const { c, p } = mk(TILE, TILE + top * U);
      p(2, 0, 12, 16, "#3b3f4e");
      p(3, 1, 10, 4, "#e94f4f");
      p(4, 2, 2, 2, "#ffd25e");
      p(4, 7, 8, 6, "#22252e");
      p(6, 11, 4, 3, "#ffffff");
      p(7, 12, 2, 1, "#7a4a2a");
      p(2, 16, 12, 2, "#22252e");
      return { canvas: c, offsetY: top * U };
    }
    case "plant": {
      const top = 14;
      const { c, p } = mk(TILE, TILE + top * U);
      for (const [x, y, w, h, col] of [
        [5, 0, 6, 6, "#4fae5a"],
        [1, 4, 7, 6, "#5dbb63"],
        [8, 3, 7, 7, "#43a24f"],
        [3, 9, 10, 7, "#5dbb63"],
        [6, 5, 4, 4, "#7fd387"],
      ] as const)
        p(x, y, w, h, col);
      p(4, top + 4, 8, 10, "#e98a5b");
      p(3, top + 3, 10, 2, "#f4a37a");
      return { canvas: c, offsetY: top * U };
    }
    case "whiteboard": {
      const { c, p } = mk(it.w * TILE, it.h * TILE);
      p(2, 3, W - 4, H - 9, "#9aa3b2");
      p(3, 4, W - 6, H - 11, "#ffffff");
      p(6, 7, 14, 1, "#4f86c6");
      p(6, 10, 22, 1, "#e94f4f");
      p(6, 13, 10, 1, "#5dbb63");
      p(36, 7, 12, 8, "#ffd25e");
      p(40, 9, 4, 4, "#ff9ec4");
      p(4, H - 5, W - 8, 1, "#9aa3b2");
      p(10, H - 6, 4, 1, "#e94f4f");
      return { canvas: c, offsetY: 0 };
    }
    case "window": {
      const { c, p } = mk(it.w * TILE, it.h * TILE);
      p(2, 3, W - 4, H - 8, "#ffffff");
      p(3, 4, W - 6, H - 10, "#a8dcff");
      p(4, 5, 6, 3, "#ffffff");
      p(W - 12, 9, 7, 2, "#ffffff");
      p(W / 2 - 1, 4, 1, H - 10, "#ffffff");
      p(0, 2, 4, H - 6, "#ffc1da");
      p(W - 4, 2, 4, H - 6, "#ffc1da");
      return { canvas: c, offsetY: 0 };
    }
    case "bookshelf": {
      const top = 16;
      const { c, p } = mk(it.w * TILE, it.h * TILE + top * U);
      p(0, 0, W, H + top, WOOD_D);
      p(1, 1, W - 2, H + top - 2, WOOD);
      const colors = ["#e94f4f", "#4f86c6", "#ffd25e", "#5dbb63", "#8e5cc8", "#ff9ec4", "#ffffff"];
      for (const sy of [2, 12, 22]) {
        p(1, sy + 8, W - 2, 1, WOOD_D);
        for (let x = 2, i = sy; x < W - 3; x += 3, i++) p(x, sy + 1 + (i % 3 === 0 ? 1 : 0), 2, 7 - (i % 3 === 0 ? 1 : 0), colors[i % colors.length]);
      }
      return { canvas: c, offsetY: top * U };
    }
    case "rug":
      return null; // 배경에 같이 그려요
  }
}
