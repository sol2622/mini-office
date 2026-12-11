// 아이소메트릭(2:1) 좌표 변환.
// 서버·충돌·길찾기는 그대로 "바닥 좌표"(타일 x 32px, 위에서 내려다본 평면)를 써요.
// 화면에 그릴 때만 바닥 좌표(fx, fy)를 마름모 타일(가로 64 x 세로 32)로 투영해요.
//   화면 x = OX + (fx - fy)
//   화면 y = OY + (fx + fy) / 2 - z
// 바닥 x축(+u)은 화면 오른쪽 아래(SE), 바닥 y축(+v)은 화면 왼쪽 아래(SW)로 가요.
import { COLS, ROWS, TILE, WALL_ROWS } from "../shared/map";

/** 뒤쪽 벽 높이(화면 px) */
export const WALL_H = 104;
/** 앞쪽 바닥 두께(화면 px) */
export const FLOOR_THICK = 12;
const MARGIN = 24;

/** 걸을 수 있는 방 안쪽 범위(타일). 바깥 한 줄은 벽이에요. */
export const ROOM = { u0: 1, v0: WALL_ROWS, u1: COLS - 1, v1: ROWS - 1 };

// 방 네 꼭짓점이 화면 안에 들어오도록 원점을 잡아요.
const leftMost = (ROOM.u0 - ROOM.v1) * TILE; // 왼쪽 꼭짓점의 (fx - fy)
const rightMost = (ROOM.u1 - ROOM.v0) * TILE;
const topSum = ((ROOM.u0 + ROOM.v0) * TILE) / 2;
const bottomSum = ((ROOM.u1 + ROOM.v1) * TILE) / 2;

export const OX = MARGIN - leftMost;
export const OY = MARGIN + 16 + WALL_H - topSum;
export const VIEW_W = rightMost - leftMost + MARGIN * 2;
export const VIEW_H = Math.ceil(OY + bottomSum + FLOOR_THICK + MARGIN);

/** 바닥 좌표(px) → 화면 좌표 */
export function toScreen(fx: number, fy: number, z = 0): { x: number; y: number } {
  return { x: OX + fx - fy, y: OY + (fx + fy) / 2 - z };
}

/** 화면 좌표 → 바닥 좌표(px, z=0 평면) */
export function toFloor(sx: number, sy: number): { x: number; y: number } {
  const a = sx - OX; // fx - fy
  const b = 2 * (sy - OY); // fx + fy
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** 깊이 정렬 값: 바닥에서 앞쪽(화면 아래)일수록 커요. */
export function depthOf(fx: number, fy: number): number {
  return fx + fy;
}
