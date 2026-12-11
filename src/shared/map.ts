// 오피스 맵 정의. 클라이언트(그리기, 충돌, 길찾기)와 서버(위치 검증)가 같이 써요.
// 가구 그림은 src/assets/manifest.ts 에서 kind 별로 바꿔 끼울 수 있어요.

export const TILE = 32;
export const COLS = 22;
export const ROWS = 15;
export const WORLD_W = COLS * TILE;
export const WORLD_H = ROWS * TILE;
export const WALL_ROWS = 2; // 위쪽 벽 높이(타일)

export type FurnitureKind =
  | "desk"
  | "chair"
  | "sofa"
  | "coffeeTable"
  | "coffeeMachine"
  | "counter"
  | "plant"
  | "whiteboard"
  | "window"
  | "bookshelf"
  | "rug";

export interface Furniture {
  id: string;
  kind: FurnitureKind;
  x: number; // 타일 좌표
  y: number;
  w: number;
  h: number;
  /** 지나갈 수 없는 가구 */
  solid: boolean;
  /** 앉으면 상태가 자동으로 바뀌는 자리 */
  seat?: "focus" | "chat";
  /** 클릭하면 반응하는 물건 */
  interactive?: "coffee";
}

const f = (id: string, kind: FurnitureKind, x: number, y: number, w = 1, h = 1, extra: Partial<Furniture> = {}): Furniture => ({
  id,
  kind,
  x,
  y,
  w,
  h,
  solid: !["chair", "sofa", "rug", "window", "whiteboard"].includes(kind),
  ...extra,
});

const desks: Furniture[] = [];
const chairs: Furniture[] = [];
// 책상 6개(2줄 x 3개), 책상마다 의자 2개
[
  [2, 4],
  [6, 4],
  [10, 4],
  [2, 9],
  [6, 9],
  [10, 9],
].forEach(([x, y], i) => {
  desks.push(f(`desk${i}`, "desk", x, y, 2, 1));
  chairs.push(f(`chair${i}a`, "chair", x, y + 1, 1, 1, { seat: "focus" }));
  chairs.push(f(`chair${i}b`, "chair", x + 1, y + 1, 1, 1, { seat: "focus" }));
});

export const FURNITURE: Furniture[] = [
  f("window1", "window", 8, 0, 2, 2),
  f("window2", "window", 12, 0, 2, 2),
  f("whiteboard", "whiteboard", 2, 0, 4, 2),
  f("rug", "rug", 15, 8, 5, 5),
  ...desks,
  ...chairs,
  f("bookshelf", "bookshelf", 15, 2, 2, 1),
  f("counter", "counter", 18, 2, 3, 1),
  f("coffee", "coffeeMachine", 19, 2, 1, 1, { interactive: "coffee" }),
  f("coffeeTable", "coffeeTable", 16, 9, 3, 1),
  f("sofa1", "sofa", 15, 11, 1, 1, { seat: "chat" }),
  f("sofa2", "sofa", 16, 11, 1, 1, { seat: "chat" }),
  f("sofa3", "sofa", 17, 11, 1, 1, { seat: "chat" }),
  f("sofa4", "sofa", 18, 11, 1, 1, { seat: "chat" }),
  f("sofa5", "sofa", 19, 11, 1, 1, { seat: "chat" }),
  f("plant1", "plant", 1, 2),
  f("plant2", "plant", 14, 2),
  f("plant3", "plant", 1, 13),
  f("plant4", "plant", 20, 13),
  f("plant5", "plant", 20, 7),
];

/** 지나갈 수 없는 타일 격자 (true = 막힘) */
export const BLOCKED: boolean[][] = (() => {
  const g: boolean[][] = [];
  for (let y = 0; y < ROWS; y++) {
    g.push([]);
    for (let x = 0; x < COLS; x++) g[y].push(y < WALL_ROWS || x === 0 || x === COLS - 1 || y === ROWS - 1);
  }
  for (const it of FURNITURE) {
    if (!it.solid) continue;
    for (let y = it.y; y < it.y + it.h; y++) for (let x = it.x; x < it.x + it.w; x++) g[y][x] = true;
  }
  return g;
})();

export const SEATS: Map<string, "focus" | "chat"> = new Map(
  FURNITURE.filter((it) => it.seat).map((it) => [`${it.x},${it.y}`, it.seat!]),
);

export function tileBlocked(tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true;
  return BLOCKED[ty][tx];
}

/** 발 위치(px) 기준으로 지나갈 수 있는지. 발 폭만큼 네 점을 검사해요. */
export const FOOT_HALF_W = 7;
export const FOOT_HALF_H = 4;
export function walkable(px: number, py: number, shrink = 0): boolean {
  const hw = FOOT_HALF_W - shrink;
  const hh = FOOT_HALF_H - shrink;
  const pts: [number, number][] = [
    [px - hw, py - hh],
    [px + hw, py - hh],
    [px - hw, py + hh],
    [px + hw, py + hh],
  ];
  return pts.every(([x, y]) => !tileBlocked(Math.floor(x / TILE), Math.floor(y / TILE)));
}

export function seatAt(px: number, py: number): "focus" | "chat" | undefined {
  return SEATS.get(`${Math.floor(px / TILE)},${Math.floor(py / TILE)}`);
}

/** 입장 위치 후보: 가운데 통로 */
export const SPAWN_POINTS: [number, number][] = [
  [8, 7],
  [9, 7],
  [10, 7],
  [11, 7],
  [12, 7],
  [13, 7],
  [8, 12],
  [10, 12],
  [12, 12],
].map(([x, y]) => [x * TILE + TILE / 2, y * TILE + TILE / 2]);

/** 타일 단위 A* 길찾기 (4방향). 도착 불가면 null. */
export function findPath(sx: number, sy: number, gx: number, gy: number): [number, number][] | null {
  if (tileBlocked(gx, gy)) return null;
  const key = (x: number, y: number) => y * COLS + x;
  const open: { x: number; y: number; g: number; f: number }[] = [{ x: sx, y: sy, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy) }];
  const came = new Map<number, number>();
  const gScore = new Map<number, number>([[key(sx, sy), 0]]);
  const closed = new Set<number>();
  while (open.length) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    const ck = key(cur.x, cur.y);
    if (cur.x === gx && cur.y === gy) {
      const path: [number, number][] = [];
      let k: number | undefined = ck;
      while (k !== undefined) {
        path.unshift([k % COLS, Math.floor(k / COLS)]);
        k = came.get(k);
      }
      return path;
    }
    if (closed.has(ck)) continue;
    closed.add(ck);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (tileBlocked(nx, ny)) continue;
      const nk = key(nx, ny);
      const g = cur.g + 1;
      if (g < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, g);
        came.set(nk, ck);
        open.push({ x: nx, y: ny, g, f: g + Math.abs(gx - nx) + Math.abs(gy - ny) });
      }
    }
  }
  return null;
}
