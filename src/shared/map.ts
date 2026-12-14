// 맵 정의. 클라이언트(그리기, 충돌, 길찾기)와 서버(위치 검증)가 같이 써요.
// 가구 그림은 src/assets/manifest.ts 에서 kind 별로 바꿔 끼울 수 있어요.

export const TILE = 32;
export const COLS = 22;
export const ROWS = 15;
export const WORLD_W = COLS * TILE;
export const WORLD_H = ROWS * TILE;
export const WALL_ROWS = 2; // 위쪽 벽/울타리 높이(타일)

export type MapId = "office" | "plaza";
export const MAP_IDS: readonly MapId[] = ["office", "plaza"];
export const MAP_LABEL: Record<MapId, string> = { office: "오피스", plaza: "광장" };
export function isMapId(v: unknown): v is MapId {
  return v === "office" || v === "plaza";
}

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
  | "rug"
  | "portal"
  | "fountain"
  | "bench"
  | "foodTruck"
  | "tree"
  | "hedge"
  | "shop";

export type InteractKind = "coffee" | "portal" | "food" | "shop";
export type FoodKind = "icecream" | "hotdog";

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
  interactive?: InteractKind;
  /** 포탈 목적지 맵 */
  portalTo?: MapId;
  /** 푸드트럭 메뉴 */
  food?: FoodKind;
}

const NON_SOLID: FurnitureKind[] = ["chair", "sofa", "rug", "window", "whiteboard", "portal", "bench"];

const f = (id: string, kind: FurnitureKind, x: number, y: number, w = 1, h = 1, extra: Partial<Furniture> = {}): Furniture => ({
  id,
  kind,
  x,
  y,
  w,
  h,
  solid: !NON_SOLID.includes(kind),
  ...extra,
});

function buildBlocked(furniture: Furniture[], softBorder: boolean): boolean[][] {
  const g: boolean[][] = [];
  for (let y = 0; y < ROWS; y++) {
    g.push([]);
    for (let x = 0; x < COLS; x++) {
      // 오피스: 위쪽 벽+사방 테두리 / 광장: 사방만 얇은 울타리(위도 1줄)
      if (softBorder) g[y].push(y === 0 || x === 0 || x === COLS - 1 || y === ROWS - 1);
      else g[y].push(y < WALL_ROWS || x === 0 || x === COLS - 1 || y === ROWS - 1);
    }
  }
  for (const it of furniture) {
    if (!it.solid) continue;
    for (let y = it.y; y < it.y + it.h; y++) for (let x = it.x; x < it.x + it.w; x++) {
      if (y >= 0 && y < ROWS && x >= 0 && x < COLS) g[y][x] = true;
    }
  }
  return g;
}

function seatsOf(furniture: Furniture[]): Map<string, "focus" | "chat"> {
  return new Map(furniture.filter((it) => it.seat).map((it) => [`${it.x},${it.y}`, it.seat!]));
}

function pxSpawns(tiles: [number, number][]): [number, number][] {
  return tiles.map(([x, y]) => [x * TILE + TILE / 2, y * TILE + TILE / 2]);
}

// ----- 오피스 -----
const desks: Furniture[] = [];
const chairs: Furniture[] = [];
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

const OFFICE_FURNITURE: Furniture[] = [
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
  // 광장으로 가는 포탈(아래쪽 통로)
  f("portal-plaza", "portal", 10, 13, 2, 1, { interactive: "portal", portalTo: "plaza", solid: false }),
];

// ----- 광장(공원) -----
const PLAZA_FURNITURE: Furniture[] = [
  // 가운데 분수
  f("fountain", "fountain", 10, 6, 2, 2),
  // 벤치(분수 주변)
  f("bench-n", "bench", 10, 5, 2, 1, { seat: "chat" }),
  f("bench-s", "bench", 10, 9, 2, 1, { seat: "chat" }),
  f("bench-w", "bench", 8, 7, 1, 1, { seat: "chat" }),
  f("bench-e", "bench", 13, 7, 1, 1, { seat: "chat" }),
  // 푸드트럭
  f("truck-icecream", "foodTruck", 3, 4, 3, 2, { interactive: "food", food: "icecream" }),
  f("truck-hotdog", "foodTruck", 16, 4, 3, 2, { interactive: "food", food: "hotdog" }),
  // 상점
  f("shop", "shop", 16, 9, 3, 2, { interactive: "shop" }),
  // 나무·울타리 느낌
  f("tree1", "tree", 2, 2),
  f("tree2", "tree", 5, 2),
  f("tree3", "tree", 16, 2),
  f("tree4", "tree", 19, 2),
  f("tree5", "tree", 2, 11),
  f("tree6", "tree", 19, 11),
  f("hedge1", "hedge", 7, 2, 2, 1),
  f("hedge2", "hedge", 13, 2, 2, 1),
  f("plant-p1", "plant", 1, 8),
  f("plant-p2", "plant", 20, 8),
  f("plant-p3", "plant", 6, 12),
  f("plant-p4", "plant", 15, 12),
  // 오피스로 돌아가는 포탈
  f("portal-office", "portal", 10, 13, 2, 1, { interactive: "portal", portalTo: "office", solid: false }),
];

export interface MapDef {
  id: MapId;
  furniture: Furniture[];
  blocked: boolean[][];
  seats: Map<string, "focus" | "chat">;
  spawns: [number, number][];
  /** 입장 시 기본 스폰(다른 맵에서 워프해 올 때) */
  portalSpawn: [number, number];
}

export const MAPS: Record<MapId, MapDef> = {
  office: {
    id: "office",
    furniture: OFFICE_FURNITURE,
    blocked: buildBlocked(OFFICE_FURNITURE, false),
    seats: seatsOf(OFFICE_FURNITURE),
    spawns: pxSpawns([
      [8, 7],
      [9, 7],
      [10, 7],
      [11, 7],
      [12, 7],
      [13, 7],
      [8, 12],
      [10, 12],
      [12, 12],
    ]),
    portalSpawn: [11 * TILE + TILE / 2, 12 * TILE + TILE / 2],
  },
  plaza: {
    id: "plaza",
    furniture: PLAZA_FURNITURE,
    blocked: buildBlocked(PLAZA_FURNITURE, true),
    seats: seatsOf(PLAZA_FURNITURE),
    spawns: pxSpawns([
      [9, 11],
      [10, 11],
      [11, 11],
      [12, 11],
      [8, 10],
      [13, 10],
    ]),
    portalSpawn: [11 * TILE + TILE / 2, 12 * TILE + TILE / 2],
  },
};

export function getMap(id: MapId = "office"): MapDef {
  return MAPS[id] ?? MAPS.office;
}

/** 하위 호환: 기본(오피스) 가구·충돌·스폰 */
export const FURNITURE = OFFICE_FURNITURE;
export const BLOCKED = MAPS.office.blocked;
export const SEATS = MAPS.office.seats;
export const SPAWN_POINTS = MAPS.office.spawns;

export function tileBlocked(tx: number, ty: number, mapId: MapId = "office"): boolean {
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true;
  return getMap(mapId).blocked[ty][tx];
}

/** 발 위치(px) 기준으로 지나갈 수 있는지. 발 폭만큼 네 점을 검사해요. */
export const FOOT_HALF_W = 7;
export const FOOT_HALF_H = 4;

function footClear(px: number, py: number, hw: number, hh: number, mapId: MapId): boolean {
  const eps = 1e-6;
  const x0 = Math.floor((px - hw) / TILE);
  const x1 = Math.floor((px + hw - eps) / TILE);
  const y0 = Math.floor((py - hh) / TILE);
  const y1 = Math.floor((py + hh - eps) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tileBlocked(tx, ty, mapId)) return false;
  return true;
}

export function walkable(px: number, py: number, shrink = 0, mapId: MapId = "office"): boolean {
  return footClear(px, py, FOOT_HALF_W - shrink, FOOT_HALF_H - shrink, mapId);
}

export function seatAt(px: number, py: number, mapId: MapId = "office"): "focus" | "chat" | undefined {
  return getMap(mapId).seats.get(`${Math.floor(px / TILE)},${Math.floor(py / TILE)}`);
}

/**
 * 두 점 사이를 발 상자(FOOT_HALF_W x FOOT_HALF_H)가 쓸고 지나갈 때 막힌 타일이 없는지.
 */
export function segmentWalkable(x0: number, y0: number, x1: number, y1: number, shrink = 0, tol = 0, mapId: MapId = "office"): boolean {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(d / 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (!footClear(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, FOOT_HALF_W - shrink + tol, FOOT_HALF_H - shrink + tol, mapId)) return false;
  }
  return true;
}

const SQRT2 = Math.SQRT2;
const NEIGHBORS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

export function findPath(sx: number, sy: number, gx: number, gy: number, mapId: MapId = "office"): [number, number][] | null {
  if (tileBlocked(gx, gy, mapId)) return null;
  const key = (x: number, y: number) => y * COLS + x;
  const h = (x: number, y: number) => {
    const dx = Math.abs(gx - x);
    const dy = Math.abs(gy - y);
    return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
  };
  const open: { x: number; y: number; g: number; f: number }[] = [{ x: sx, y: sy, g: 0, f: h(sx, sy) }];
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
    for (const [dx, dy, cost] of NEIGHBORS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (tileBlocked(nx, ny, mapId)) continue;
      if (dx && dy && (tileBlocked(cur.x + dx, cur.y, mapId) || tileBlocked(cur.x, cur.y + dy, mapId))) continue;
      const nk = key(nx, ny);
      const g = cur.g + cost;
      if (g < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, g);
        came.set(nk, ck);
        open.push({ x: nx, y: ny, g, f: g + h(nx, ny) });
      }
    }
  }
  return null;
}

export function planPath(px: number, py: number, gx: number, gy: number, mapId: MapId = "office"): [number, number][] | null {
  const tiles = findPath(Math.floor(px / TILE), Math.floor(py / TILE), gx, gy, mapId);
  if (!tiles) return null;
  const pts = tiles.map(([x, y]) => [x * TILE + TILE / 2, y * TILE + TILE / 2] as [number, number]);
  const out: [number, number][] = [];
  let ax = px;
  let ay = py;
  let i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !segmentWalkable(ax, ay, pts[j][0], pts[j][1], 0, 0, mapId)) j--;
    out.push(pts[j]);
    [ax, ay] = pts[j];
    i = j + 1;
  }
  return out;
}

/** 타일 위에 있는 포탈(있으면) */
export function portalAt(tx: number, ty: number, mapId: MapId): Furniture | undefined {
  return getMap(mapId).furniture.find(
    (it) => it.interactive === "portal" && tx >= it.x && tx < it.x + it.w && ty >= it.y && ty < it.y + it.h,
  );
}
