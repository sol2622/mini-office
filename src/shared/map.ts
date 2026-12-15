// 맵 정의. 클라이언트(그리기, 충돌, 길찾기)와 서버(위치 검증)가 같이 써요.
// 가구 그림은 src/assets/manifest.ts 에서 kind 별로 바꿔 끼울 수 있어요.

export const TILE = 32;
export const COLS = 17;
export const ROWS = 16;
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
  | "shop"
  | "lamp"
  | "floorLamp"
  | "roundTable"
  | "meetingTable"
  | "neonSign"
  | "armchair"
  | "diningChair"
  | "stool"
  | "sofaSet"
  | "wallClock"
  | "displayCase"
  | "cafeSign"
  | "ottoman";

/** 바라보는 방향(바닥 좌표 기준). N=-y(화면 오른쪽 위), E=+x(오른쪽 아래), S=+y(왼쪽 아래), W=-x(왼쪽 위) */
export type Facing = "N" | "E" | "S" | "W";
export const FACING_DELTA: Record<Facing, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
export const OPPOSITE: Record<Facing, Facing> = { N: "S", S: "N", E: "W", W: "E" };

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
  /**
   * 앞면이 향하는 쪽. 의자·소파: 앉은 사람이 보는 방향. 책상·카운터·책장·커피머신: 화면·진열면이 향하는 쪽(사람이 서는 쪽).
   * 없으면 의자·소파는 N(-y, 뒤쪽 벽 책상을 봐요), 나머지는 S(+y, 카메라 쪽)예요.
   */
  facing?: Facing;
  /** 앉으면 상태가 자동으로 바뀌는 자리 */
  seat?: "focus" | "chat";
  /** 클릭하면 반응하는 물건 */
  interactive?: InteractKind;
  /** 포탈 목적지 맵 */
  portalTo?: MapId;
  /** 푸드트럭 메뉴 */
  food?: FoodKind;
}

const NON_SOLID: FurnitureKind[] = [
  "chair",
  "sofa",
  "rug",
  "window",
  "whiteboard",
  "portal",
  "bench",
  "lamp",
  "floorLamp",
  "neonSign",
  "armchair",
  "diningChair",
  "wallClock",
  "stool",
  "sofaSet",
];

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

function seatFacingsOf(furniture: Furniture[]): Map<string, Facing> {
  return new Map(furniture.filter((it) => it.seat).map((it) => [it.x + "," + it.y, it.facing ?? "N"]));
}

function pxSpawns(tiles: [number, number][]): [number, number][] {
  return tiles.map(([x, y]) => [x * TILE + TILE / 2, y * TILE + TILE / 2]);
}

// ----- 배치 도우미: 의자 좌표는 책상·테이블에서 계산해요(손으로 좌표를 적지 않아요) -----

/**
 * 책상·테이블 한 변에 의자를 놓아요.
 * - side: 의자가 놓이는 변(N=위쪽 y-1, S=아래쪽 y+h, W=왼쪽 x-1, E=오른쪽 x+w)
 * - at: 그 변을 따라 몇 번째 칸에 놓을지(0부터). 칸 하나에 의자 하나라서 간격이 늘 같아요.
 * 의자는 항상 테이블 쪽을 봐요(facing = side 의 반대편).
 */
export function chairsAt(
  table: Furniture,
  kind: "chair" | "diningChair" | "stool",
  side: Facing,
  at: number[],
  seat: "focus" | "chat",
): Furniture[] {
  return at.map((i) => {
    let x = table.x;
    let y = table.y;
    if (side === "N") {
      x = table.x + i;
      y = table.y - 1;
    } else if (side === "S") {
      x = table.x + i;
      y = table.y + table.h;
    } else if (side === "W") {
      x = table.x - 1;
      y = table.y + i;
    } else {
      x = table.x + table.w;
      y = table.y + i;
    }
    return f(table.id + "-" + side.toLowerCase() + i, kind, x, y, 1, 1, { seat, facing: OPPOSITE[side] });
  });
}

/** 벽에 붙은 책상(화면이 아래쪽을 봐요) + 모니터마다 초록 사무용 의자 하나씩 */
function deskSet(id: string, x: number, y: number): Furniture[] {
  const desk = f(id, "desk", x, y, 2, 1, { facing: "S" });
  return [desk, ...chairsAt(desk, "chair", "S", [0, 1], "focus")];
}

/** 테이블 둘레(한 칸 띄운 바깥 한 줄)를 덮는 러그 */
function rugAround(id: string, table: Furniture, pad = 1): Furniture {
  return f(id, "rug", table.x - pad, table.y - pad, table.w + pad * 2, table.h + pad * 2);
}

// ----- 오피스 (moyeo-reference: 카페·책상·중앙 회의·라운지·독서 코너) -----
// 유리방(좌하단)은 만들지 않아요. 왼쪽 아래는 독서 코너예요.
const meet = f("meet", "meetingTable", 7, 7, 3, 2);
const round1 = f("round1", "roundTable", 5, 10, 2, 2);
const round2 = f("round2", "roundTable", 12, 6, 2, 2);
// 카페 카운터는 ㄴ자: 왼쪽 벽을 따라 세로 4칸(손님은 오른쪽 E) + 뒤쪽 벽을 따라 가로 3칸(손님은 앞쪽 S). 모서리 칸은 가로 쪽이 가져요.
const cafeCounter = f("cafe-counter", "counter", 1, 3, 1, 4, { facing: "E" });
const cafeCounterBack = f("cafe-counter-back", "counter", 1, 2, 3, 1, { facing: "S" });
const loungeTable = f("lounge-table", "coffeeTable", 12, 13, 2, 1);

/** 오피스 벽 램프 위치: wall "R" = 뒤쪽 벽(a = 타일 x), "L" = 왼쪽 벽(a = 타일 y). 창·시계·진열장·책장·네온과 겹치지 않아야 해요(scripts/check-map.mjs). */
export const WALL_LIGHTS: { wall: "R" | "L"; at: number; z: number }[] = [
  { wall: "R", at: 5.0, z: 64 },
  { wall: "R", at: 13.7, z: 64 },
  { wall: "L", at: 6.6, z: 72 },
  { wall: "L", at: 14.4, z: 70 },
];

const OFFICE_FURNITURE: Furniture[] = [
  // 뒤쪽 벽: 벚꽃 창 + 벽시계, 왼쪽 벽: 네온 간판
  f("window1", "window", 6, 0, 2, 2),
  f("window2", "window", 11, 0, 2, 2),
  f("clock", "wallClock", 9, 0, 1, 1),
  f("neon", "neonSign", 0, 9, 1, 3),

  // 왼쪽 벽 카페 카운터(손님은 오른쪽=E에 서요) + 커피머신 + 진열장 + "Cafe" 입간판
  cafeCounter,
  cafeCounterBack,
  // 세로 카운터 앞 바 스툴 2개(카운터를 봐요)
  ...chairsAt(cafeCounter, "stool", "E", [2, 3], "chat"),
  // 에스프레소 머신은 가로 카운터 위(손님은 앞칸 (2,3)에 서요)
  f("coffee", "coffeeMachine", 2, 2, 1, 1, { interactive: "coffee", facing: "S" }),
  f("cafe-case", "displayCase", 1, 7, 1, 2, { facing: "E" }),
  f("cafe-sign", "cafeSign", 2, 9, 1, 1, { facing: "E" }),

  // 뒷벽 책상 4개 (책상마다 의자 2개, 모두 모니터를 봐요)
  ...deskSet("desk0", 5, 2),
  ...deskSet("desk1", 8, 2),
  ...deskSet("desk2", 11, 2),
  ...deskSet("desk3", 14, 2),

  // 카페 둥근 테이블 2개 + 크림색 다이닝 의자
  round1,
  // 둥근 테이블은 사방에 하나씩, 풍차 모양(N0·E1·S1·W0)으로 4개
  ...chairsAt(round1, "diningChair", "N", [0], "chat"),
  ...chairsAt(round1, "diningChair", "E", [1], "chat"),
  ...chairsAt(round1, "diningChair", "S", [0], "chat"), // 앞쪽 의자는 왼쪽 칸(포탈 게이트와 화면에서 겹치지 않게)
  ...chairsAt(round1, "diningChair", "W", [0], "chat"),
  round2,
  ...chairsAt(round2, "diningChair", "N", [0], "chat"),
  ...chairsAt(round2, "diningChair", "E", [1], "chat"),
  ...chairsAt(round2, "diningChair", "S", [1], "chat"),
  ...chairsAt(round2, "diningChair", "W", [0], "chat"),

  // 중앙 회의 테이블 + 러그(러그 안에 의자가 다 들어와요). 한 변에 의자 3개씩 칸마다 하나
  rugAround("rug", meet),
  meet,
  // 의자 등받이가 거의 닿지 않게 한 칸씩 띄워요(양옆 N·S 는 [0,2], 짧은 변은 가운데 쪽 한 칸씩)
  ...chairsAt(meet, "diningChair", "N", [0, 2], "focus"),
  ...chairsAt(meet, "diningChair", "S", [0, 2], "focus"),
  ...chairsAt(meet, "diningChair", "W", [0], "focus"),
  ...chairsAt(meet, "diningChair", "E", [1], "focus"),

  // 우하단 소파 라운지: 소파(카메라 쪽 S를 봐요, 앉는 칸 4개) + 테이블 + 오토만 + 플로어 램프
  f("lounge-rug", "rug", 10, 10, 6, 5),
  f("sofa-set", "sofaSet", 11, 11, 4, 1, { facing: "S" }),
  ...[11, 12, 13, 14].map((x, i) => f("sofa" + (i + 1), "sofa", x, 11, 1, 1, { seat: "chat", facing: "S" })),
  loungeTable,
  f("ottoman", "ottoman", 14, 13, 1, 1),
  f("floor-lamp", "floorLamp", 10, 13),

  // 좌하단 독서 코너(유리방 없음): 왼쪽 벽 책장 + 안락의자 + 스탠드
  f("nook-shelf", "bookshelf", 1, 12, 1, 2, { facing: "E" }),
  f("nook-chair", "armchair", 3, 13, 1, 1, { seat: "chat", facing: "W" }),
  f("nook-lamp", "floorLamp", 4, 13),

  // 화분(다른 가구에서 최소 한 칸 이상 떨어뜨려요. scripts/check-map.ts 가 검사해요)
  f("plant-r", "plant", 15, 5),

  // 광장 포탈(아래쪽 벽에서 한 줄 안쪽)
  f("portal-plaza", "portal", 7, 13, 2, 1, { interactive: "portal", portalTo: "plaza", solid: false }),
];

// ----- 광장(공원) -----
const PLAZA_FURNITURE: Furniture[] = [
  // 가운데 분수
  f("fountain", "fountain", 7, 6, 2, 2),
  // 벤치(분수 주변)
  f("bench-n", "bench", 7, 5, 2, 1, { seat: "chat" }),
  f("bench-s", "bench", 7, 9, 2, 1, { seat: "chat" }),
  f("bench-w", "bench", 5, 7, 1, 1, { seat: "chat" }),
  f("bench-e", "bench", 10, 7, 1, 1, { seat: "chat" }),
  // 푸드트럭
  f("truck-icecream", "foodTruck", 2, 3, 3, 2, { interactive: "food", food: "icecream" }),
  f("truck-hotdog", "foodTruck", 12, 3, 3, 2, { interactive: "food", food: "hotdog" }),
  // 상점
  f("shop", "shop", 12, 9, 3, 2, { interactive: "shop" }),
  // 나무·울타리 느낌
  f("tree1", "tree", 1, 1),
  f("tree2", "tree", 5, 1),
  f("tree3", "tree", 11, 1),
  f("tree4", "tree", 15, 1),
  f("tree5", "tree", 1, 11),
  f("tree6", "tree", 15, 13),
  f("hedge1", "hedge", 6, 1, 2, 1),
  f("hedge2", "hedge", 9, 1, 2, 1),
  f("plant-p1", "plant", 1, 8),
  f("plant-p2", "plant", 15, 7),
  f("plant-p3", "plant", 4, 12),
  f("plant-p4", "plant", 12, 13),
  // 오피스로 돌아가는 포탈
  f("portal-office", "portal", 7, 13, 2, 1, { interactive: "portal", portalTo: "office", solid: false }),
];

export interface MapDef {
  id: MapId;
  furniture: Furniture[];
  blocked: boolean[][];
  seats: Map<string, "focus" | "chat">;
  /** 자리(타일)마다 앉은 사람이 보는 방향 */
  seatFacings: Map<string, Facing>;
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
    seatFacings: seatFacingsOf(OFFICE_FURNITURE),
    spawns: pxSpawns([
      [7, 5],
      [9, 5],
      [12, 4],
      [3, 6],
      [8, 12],
      [9, 11],
      [5, 14],
      [11, 14],
    ]),
    portalSpawn: [8 * TILE + TILE / 2, 12 * TILE + TILE / 2],
  },
  plaza: {
    id: "plaza",
    furniture: PLAZA_FURNITURE,
    blocked: buildBlocked(PLAZA_FURNITURE, true),
    seats: seatsOf(PLAZA_FURNITURE),
    seatFacings: seatFacingsOf(PLAZA_FURNITURE),
    spawns: pxSpawns([
      [6, 11],
      [7, 11],
      [8, 11],
      [9, 11],
      [5, 10],
      [10, 10],
    ]),
    portalSpawn: [8 * TILE + TILE / 2, 12 * TILE + TILE / 2],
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

/** 자리에 앉은 사람이 보는 방향(자리가 아니면 undefined) */
export function seatFacingAt(px: number, py: number, mapId: MapId = "office"): Facing | undefined {
  return getMap(mapId).seatFacings.get(Math.floor(px / TILE) + "," + Math.floor(py / TILE));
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
