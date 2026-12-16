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

/**
 * 푸드트럭 안으로 들어가는 칸. 판매창·차양이 있는 앞의 반대편(뒤)만 문이에요.
 * 앞면 아래는 카운터라 막혀 있고, 편집 모드의 고체 판정(겹침)은 발자국 전체를 그대로 써요.
 * - 방향 없음·S(핫도그): 앞=남(+y), 뒤=북. 북쪽 가운데 칸.
 * - E(아이스크림, 판매창이 분수 쪽): 앞=동(+x), 뒤=서.
 *   서쪽 칸 전체로 들어가고, 판매창 바로 안(북쪽 가운데)에도 설 수 있어요.
 *   남쪽 가운데·동쪽 칸은 막혀 있습니다.
 */
export function foodTruckInterior(it: Furniture, tx: number, ty: number): boolean {
  if (it.kind !== "foodTruck") return false;
  const lx = tx - it.x;
  const ly = ty - it.y;
  if (lx < 0 || ly < 0 || lx >= it.w || ly >= it.h) return false;
  const facing = it.facing ?? "S";
  if (facing === "E") return lx === 0 || (lx === 1 && ly === 0);
  if (facing === "W") return lx === it.w - 1 || (lx === it.w - 2 && ly === 0);
  if (facing === "N") return ly === it.h - 1 && lx === Math.floor((it.w - 1) / 2);
  return ly === 0 && lx === Math.floor((it.w - 1) / 2);
}

/** 카페·푸드트럭 판매대. 근무와 주문이 이 이름을 써요. */
export type StationId = "cafe" | "icecream" | "hotdog";

/**
 * 카페 세로 카운터의 가운데 칸. 직원이 서는 통로라서 걸어 들어갈 수 있어요.
 * 가구 id는 바꾸지 않아요. 저장된 배치가 새 id를 지운 가구로 오해하지 않게.
 * 긴 변이 4칸 이상일 때 둘째 칸(0부터 1)만 통로예요.
 */
export function isStaffAisle(it: Furniture, tx: number, ty: number): boolean {
  if (it.id !== "cafe-counter") return false;
  const lx = tx - it.x;
  const ly = ty - it.y;
  if (lx < 0 || ly < 0 || lx >= it.w || ly >= it.h) return false;
  if (it.h > it.w && it.h >= 4) return ly === 1;
  if (it.w > it.h && it.w >= 4) return lx === 1;
  return false;
}

/**
 * 그 판매대에서 일하거나 주문할 수 있는 거리인지.
 * 카페는 커피머신 앞(3타일)이거나 직원 통로 위.
 * 푸드트럭은 차 중심에서 3.2타일(손님 도착 거리와 같게).
 */
export function nearStation(station: StationId, x: number, y: number, furniture: Furniture[]): boolean {
  if (station === "cafe") {
    const machine = furniture.find((it) => it.kind === "coffeeMachine");
    if (machine) {
      const cx = (machine.x + machine.w / 2) * TILE;
      const cy = (machine.y + machine.h / 2) * TILE;
      if (Math.hypot(x - cx, y - cy) <= TILE * 3) return true;
    }
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    return furniture.some((it) => isStaffAisle(it, tx, ty));
  }
  const truck = furniture.find((it) => it.kind === "foodTruck" && it.food === station);
  if (!truck) return false;
  const cx = (truck.x + truck.w / 2) * TILE;
  const cy = (truck.y + truck.h / 2) * TILE;
  return Math.hypot(x - cx, y - cy) <= TILE * 3.2;
}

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
      if (y >= 0 && y < ROWS && x >= 0 && x < COLS && !foodTruckInterior(it, x, y) && !isStaffAisle(it, x, y)) g[y][x] = true;
    }
  }
  return g;
}

/** 자리 가구가 차지하는 칸마다 같은 자리·방향을 넣어요. 2칸 벤치의 가운데(둘째 칸)도 앉는 자리예요. */
function eachSeatTile(furniture: Furniture[], fn: (it: Furniture, x: number, y: number) => void) {
  for (const it of furniture) {
    if (!it.seat) continue;
    for (let y = it.y; y < it.y + it.h; y++) for (let x = it.x; x < it.x + it.w; x++) fn(it, x, y);
  }
}

function seatsOf(furniture: Furniture[]): Map<string, "focus" | "chat"> {
  const seats = new Map<string, "focus" | "chat">();
  eachSeatTile(furniture, (it, x, y) => seats.set(`${x},${y}`, it.seat!));
  return seats;
}

function seatFacingsOf(furniture: Furniture[]): Map<string, Facing> {
  const facings = new Map<string, Facing>();
  eachSeatTile(furniture, (it, x, y) => facings.set(x + "," + y, it.facing ?? "N"));
  return facings;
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
// 세로 카운터의 가운데 칸(기본 (1,4))은 직원 통로예요. id는 cafe-counter 그대로라 저장 배치·스툴 id가 유지돼요.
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
  f("bench-n", "bench", 7, 5, 2, 1, { seat: "chat", facing: "S" }), // 분수(아래쪽)를 봐요
  f("bench-s", "bench", 7, 9, 2, 1, { seat: "chat" }),
  f("bench-w", "bench", 5, 7, 1, 1, { seat: "chat" }),
  f("bench-e", "bench", 10, 7, 1, 1, { seat: "chat", facing: "W" }), // 분수(왼쪽)를 봐요
  // 푸드트럭
  f("truck-icecream", "foodTruck", 2, 3, 3, 2, { interactive: "food", food: "icecream", facing: "E" }), // 판매창·차양이 분수(오른쪽) 쪽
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

export function getMap(id: MapRef = "office"): MapDef {
  if (typeof id === "object") return id;
  return MAPS[id] ?? MAPS.office;
}

/** 하위 호환: 기본(오피스) 가구·충돌·스폰 */
export const FURNITURE = OFFICE_FURNITURE;
export const BLOCKED = MAPS.office.blocked;
export const SEATS = MAPS.office.seats;
export const SPAWN_POINTS = MAPS.office.spawns;

export function tileBlocked(tx: number, ty: number, mapId: MapRef = "office"): boolean {
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true;
  return getMap(mapId).blocked[ty][tx];
}

/** 그 칸이 어떤 푸드트럭 안이면 그 트럭. 없으면 undefined. */
export function interiorFoodTruck(tx: number, ty: number, mapId: MapRef = "office"): Furniture | undefined {
  return getMap(mapId).furniture.find((it) => foodTruckInterior(it, tx, ty));
}

/** 발 위치(px) 기준으로 지나갈 수 있는지. 발 폭만큼 네 점을 검사해요. */
export const FOOT_HALF_W = 7;
export const FOOT_HALF_H = 4;

function footClear(px: number, py: number, hw: number, hh: number, mapId: MapRef): boolean {
  const eps = 1e-6;
  const x0 = Math.floor((px - hw) / TILE);
  const x1 = Math.floor((px + hw - eps) / TILE);
  const y0 = Math.floor((py - hh) / TILE);
  const y1 = Math.floor((py + hh - eps) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tileBlocked(tx, ty, mapId)) return false;
  return true;
}

export function walkable(px: number, py: number, shrink = 0, mapId: MapRef = "office"): boolean {
  return footClear(px, py, FOOT_HALF_W - shrink, FOOT_HALF_H - shrink, mapId);
}

/** 자리에 앉은 사람이 보는 방향(자리가 아니면 undefined) */
export function seatFacingAt(px: number, py: number, mapId: MapRef = "office"): Facing | undefined {
  return getMap(mapId).seatFacings.get(Math.floor(px / TILE) + "," + Math.floor(py / TILE));
}

export function seatAt(px: number, py: number, mapId: MapRef = "office"): "focus" | "chat" | undefined {
  return getMap(mapId).seats.get(`${Math.floor(px / TILE)},${Math.floor(py / TILE)}`);
}

/**
 * 두 점 사이를 발 상자(FOOT_HALF_W x FOOT_HALF_H)가 쓸고 지나갈 때 막힌 타일이 없는지.
 */
export function segmentWalkable(x0: number, y0: number, x1: number, y1: number, shrink = 0, tol = 0, mapId: MapRef = "office"): boolean {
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

export function findPath(sx: number, sy: number, gx: number, gy: number, mapId: MapRef = "office"): [number, number][] | null {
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

export function planPath(px: number, py: number, gx: number, gy: number, mapId: MapRef = "office"): [number, number][] | null {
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
export function portalAt(tx: number, ty: number, mapId: MapRef): Furniture | undefined {
  return getMap(mapId).furniture.find(
    (it) => it.interactive === "portal" && tx >= it.x && tx < it.x + it.w && ty >= it.y && ty < it.y + it.h,
  );
}

// ----- 편집 모드(가구 배치): 서버 검증과 클라이언트 미리 검사가 같이 써요 -----

/** 맵 id 또는(서버가 방마다 만든) 맵 정의. 충돌·길찾기 함수가 둘 다 받아요. */
export type MapRef = MapId | MapDef;

/** 처음(아무도 편집하지 않았을 때) 배치. 편집해도 바뀌지 않는 복사본이에요. */
const DEFAULT_FURNITURE: Record<MapId, Furniture[]> = {
  office: OFFICE_FURNITURE.map((o) => ({ ...o })),
  plaza: PLAZA_FURNITURE.map((o) => ({ ...o })),
};
export function defaultFurniture(mapId: MapId): Furniture[] {
  return DEFAULT_FURNITURE[mapId].map((o) => ({ ...o }));
}

/** 가구 목록으로 맵 정의를 새로 만들어요(서버: 방마다 따로, 모듈 상태를 바꾸지 않아요). */
export function buildMapDef(mapId: MapId, furniture: Furniture[]): MapDef {
  const base = MAPS[mapId];
  return {
    id: mapId,
    furniture,
    blocked: buildBlocked(furniture, mapId === "plaza"),
    seats: seatsOf(furniture),
    seatFacings: seatFacingsOf(furniture),
    spawns: base.spawns,
    portalSpawn: base.portalSpawn,
  };
}

/**
 * 클라이언트 전용: 이 탭의 맵 가구를 바꿔요. 배열·충돌표·자리표를 제자리에서 바꿔서
 * FURNITURE·BLOCKED·SEATS 를 들고 있는 그림 코드도 같이 새 배치를 봐요. (서버는 buildMapDef 를 써요)
 */
export function setMapFurniture(mapId: MapId, list: Furniture[]): void {
  const m = MAPS[mapId];
  m.furniture.length = 0;
  for (const o of list) m.furniture.push({ ...o });
  const b = buildBlocked(m.furniture, mapId === "plaza");
  for (let y = 0; y < ROWS; y++) m.blocked[y] = b[y];
  m.seats.clear();
  for (const [k, v] of seatsOf(m.furniture)) m.seats.set(k, v);
  m.seatFacings.clear();
  for (const [k, v] of seatFacingsOf(m.furniture)) m.seatFacings.set(k, v);
}

/** 서 있을 수 있는 칸(막히지 않았고 의자도 아닌 칸) 중 원하는 자리 → 가까운 빈칸 순으로 골라요. */
export function safeSpawn(def: MapDef, preferred: [number, number][]): [number, number] {
  const free = (px: number, py: number) => walkable(px, py, 1, def) && !def.seats.has(Math.floor(px / TILE) + "," + Math.floor(py / TILE));
  for (const p of preferred) if (free(p[0], p[1])) return p;
  const [ox, oy] = preferred[0] ?? [WORLD_W / 2, WORLD_H / 2];
  let best: [number, number] | null = null;
  let bd = Infinity;
  for (let ty = 0; ty < ROWS; ty++)
    for (let tx = 0; tx < COLS; tx++) {
      const px = tx * TILE + TILE / 2;
      const py = ty * TILE + TILE / 2;
      if (!free(px, py)) continue;
      const d = Math.hypot(px - ox, py - oy);
      if (d < bd) {
        bd = d;
        best = [px, py];
      }
    }
  return best ?? preferred[0] ?? [WORLD_W / 2, WORLD_H / 2];
}

export interface KindSpec {
  label: string;
  icon: string;
  /** 새로 놓을 때 크기(facing 기본값 기준) */
  w: number;
  h: number;
  /** 고를 수 있는 방향(비어 있으면 방향 없음). 첫 번째가 기본값이에요. */
  facings: Facing[];
  /** 방향이 없는 가구: 돌리면 가로·세로를 바꿔요 */
  swap?: boolean;
  seat?: "focus" | "chat";
  interactive?: InteractKind;
  /** 추가 목록에 보여요(푸드트럭·상점은 옮기기·지우기만) */
  addable: boolean;
}
const ALL4: Facing[] = ["S", "W", "N", "E"];
const SE: Facing[] = ["S", "E"];
/** 편집할 수 있는 가구 종류. 여기에 없는 것(창문·시계·네온 같은 벽 장식, 소파 자리)은 고를 수 없어요. */
export const KIND_SPECS: Partial<Record<FurnitureKind, KindSpec>> = {
  desk: { label: "책상", icon: "🖥️", w: 2, h: 1, facings: SE, addable: true },
  chair: { label: "사무용 의자", icon: "💺", w: 1, h: 1, facings: ["N", "E", "S", "W"], seat: "focus", addable: true },
  diningChair: { label: "식탁 의자", icon: "🪑", w: 1, h: 1, facings: ALL4, seat: "chat", addable: true },
  stool: { label: "바 스툴", icon: "🍄", w: 1, h: 1, facings: ALL4, seat: "chat", addable: true },
  armchair: { label: "안락의자", icon: "🛋️", w: 1, h: 1, facings: ALL4, seat: "chat", addable: true },
  sofaSet: { label: "소파", icon: "🛋️", w: 3, h: 1, facings: SE, addable: true },
  coffeeTable: { label: "낮은 테이블", icon: "🟫", w: 2, h: 1, facings: [], swap: true, addable: true },
  roundTable: { label: "둥근 테이블", icon: "⭕", w: 2, h: 2, facings: [], addable: true },
  meetingTable: { label: "회의 테이블", icon: "🟧", w: 3, h: 2, facings: [], swap: true, addable: true },
  counter: { label: "카운터", icon: "🧱", w: 3, h: 1, facings: SE, addable: true },
  coffeeMachine: { label: "커피머신", icon: "☕", w: 1, h: 1, facings: SE, interactive: "coffee", addable: true },
  bookshelf: { label: "책장", icon: "📚", w: 2, h: 1, facings: SE, addable: true },
  displayCase: { label: "진열장", icon: "🍰", w: 2, h: 1, facings: SE, addable: true },
  cafeSign: { label: "입간판", icon: "🪧", w: 1, h: 1, facings: SE, addable: true },
  plant: { label: "화분", icon: "🪴", w: 1, h: 1, facings: [], addable: true },
  floorLamp: { label: "스탠드", icon: "💡", w: 1, h: 1, facings: [], addable: true },
  ottoman: { label: "오토만", icon: "🟣", w: 1, h: 1, facings: [], addable: true },
  rug: { label: "러그", icon: "🟪", w: 3, h: 2, facings: [], swap: true, addable: true },
  portal: { label: "포탈", icon: "🌀", w: 2, h: 1, facings: SE, interactive: "portal", addable: true },
  bench: { label: "벤치", icon: "🪵", w: 2, h: 1, facings: [], seat: "chat", addable: true },
  tree: { label: "나무", icon: "🌳", w: 1, h: 1, facings: [], addable: true },
  hedge: { label: "생울타리", icon: "🌿", w: 2, h: 1, facings: [], swap: true, addable: true },
  fountain: { label: "분수", icon: "⛲", w: 2, h: 2, facings: [], addable: false },
  foodTruck: { label: "푸드트럭", icon: "🚚", w: 3, h: 2, facings: [], addable: false },
  shop: { label: "상점", icon: "🏪", w: 3, h: 2, facings: [], addable: false },
};
export const EDIT_LIMITS = { maxItems: 160, maxSide: 8, idMax: 40 } as const;
/** 커피머신을 올려 둘 수 있는 가구 */
const SUPPORTS: FurnitureKind[] = ["counter", "desk", "coffeeTable", "roundTable", "meetingTable", "displayCase"];

export function isEditableKind(k: unknown): k is FurnitureKind {
  return typeof k === "string" && Object.prototype.hasOwnProperty.call(KIND_SPECS, k);
}
export function otherMap(mapId: MapId): MapId {
  return mapId === "office" ? "plaza" : "office";
}
/** 소파 자리를 누르면 그 소파 덩어리를 골라요. 편집 대상이 아니면 undefined. */
export function editTarget(list: Furniture[], id: string): Furniture | undefined {
  const it = list.find((o) => o.id === id);
  if (!it) return undefined;
  if (it.kind === "sofa") return list.find((o) => o.kind === "sofaSet" && o.x <= it.x && it.x < o.x + o.w && o.y <= it.y && it.y < o.y + o.h);
  return isEditableKind(it.kind) ? it : undefined;
}

export type FurnitureOp =
  | { op: "add"; kind: FurnitureKind; x: number; y: number }
  | { op: "move"; id: string; x: number; y: number }
  | { op: "rotate"; id: string }
  | { op: "delete"; id: string };
export type EditResult = { ok: true; list: Furniture[]; id: string } | { ok: false; error: string };

const overlaps = (a: Furniture, b: Furniture) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const isNS = (f: Facing) => f === "N" || f === "S";

/** 한 가구를 이 자리에 둘 수 있는지(안 되면 이유). skip 은 같이 움직이는 가구(자기 자신·소파 자리). */
export function checkPlacement(list: Furniture[], cand: Furniture, mapId: MapId, skip: ReadonlySet<string>, occupied: readonly [number, number][] = []): string | null {
  const spec = KIND_SPECS[cand.kind];
  if (!spec && cand.kind !== "sofa") return "편집할 수 없는 가구예요.";
  if (![cand.x, cand.y, cand.w, cand.h].every((v) => Number.isInteger(v))) return "위치가 올바르지 않아요.";
  if (cand.w < 1 || cand.h < 1 || cand.w > EDIT_LIMITS.maxSide || cand.h > EDIT_LIMITS.maxSide) return "크기가 올바르지 않아요.";
  const top = mapId === "plaza" ? 1 : WALL_ROWS;
  if (cand.x < 1 || cand.y < top || cand.x + cand.w > COLS - 1 || cand.y + cand.h > ROWS - 1) return "방 밖으로는 옮길 수 없어요.";
  if (spec && spec.facings.length && !spec.facings.includes(cand.facing ?? spec.facings[0])) return "그 방향으로는 돌릴 수 없어요.";
  const others = list.filter((o) => !skip.has(o.id) && o.id !== cand.id && overlaps(o, cand));
  if (cand.solid) {
    for (const o of others) {
      if (!o.solid) continue;
      if (cand.kind === "coffeeMachine" && SUPPORTS.includes(o.kind)) continue;
      if (o.kind === "coffeeMachine" && SUPPORTS.includes(cand.kind)) continue;
      return "다른 가구와 겹쳐요.";
    }
    for (const [tx, ty] of occupied) if (tx >= cand.x && tx < cand.x + cand.w && ty >= cand.y && ty < cand.y + cand.h) return "누가 서 있는 자리에는 놓을 수 없어요.";
  } else if (cand.kind !== "rug") {
    if (others.some((o) => o.solid)) return "가구 위에는 놓을 수 없어요.";
  }
  return null;
}

function sofaSeats(set: Furniture, list: Furniture[]): Furniture[] {
  return list.filter((o) => o.kind === "sofa" && o.x >= set.x && o.x < set.x + set.w && o.y >= set.y && o.y < set.y + set.h);
}
function makeSofaSeats(set: Furniture): Furniture[] {
  const out: Furniture[] = [];
  for (let y = set.y; y < set.y + set.h; y++)
    for (let x = set.x; x < set.x + set.w; x++) out.push(f(set.id + "-s" + out.length, "sofa", x, y, 1, 1, { seat: "chat", facing: set.facing ?? "S" }));
  return out;
}

/**
 * 편집 한 번을 적용한 새 목록(원래 목록은 그대로). 서버가 그대로 쓰고, 클라이언트는 미리 검사에 써요.
 * occupied: 그 맵에 서 있는 사람들의 타일(고체 가구를 그 위에 놓지 않게).
 */
export function applyFurnitureEdit(list: Furniture[], edit: FurnitureOp, mapId: MapId, opts: { occupied?: [number, number][]; newId: () => string }): EditResult {
  const occ = opts.occupied ?? [];
  if (!edit || typeof edit !== "object") return { ok: false, error: "잘못된 편집이에요." };
  if (edit.op === "add") {
    if (!isEditableKind(edit.kind) || !KIND_SPECS[edit.kind]!.addable) return { ok: false, error: "추가할 수 없는 가구예요." };
    const spec = KIND_SPECS[edit.kind]!;
    if (!Number.isInteger(edit.x) || !Number.isInteger(edit.y)) return { ok: false, error: "위치가 올바르지 않아요." };
    const extra: Partial<Furniture> = {};
    if (spec.facings.length) extra.facing = spec.facings[0];
    if (spec.seat) extra.seat = spec.seat;
    if (spec.interactive) extra.interactive = spec.interactive;
    if (edit.kind === "portal") extra.portalTo = otherMap(mapId);
    const it = f(opts.newId(), edit.kind, edit.x, edit.y, spec.w, spec.h, extra);
    const seats = it.kind === "sofaSet" ? makeSofaSeats(it) : [];
    if (list.length + 1 + seats.length > EDIT_LIMITS.maxItems) return { ok: false, error: "가구가 너무 많아요. 몇 개 지운 뒤 추가해 주세요." };
    const err = checkPlacement(list, it, mapId, new Set(), occ);
    if (err) return { ok: false, error: err };
    return { ok: true, list: [...list, it, ...seats], id: it.id };
  }
  if (typeof edit.id !== "string" || edit.id.length > EDIT_LIMITS.idMax) return { ok: false, error: "잘못된 편집이에요." };
  const target = editTarget(list, edit.id);
  if (!target) return { ok: false, error: "편집할 수 없는 가구예요." };
  const spec = KIND_SPECS[target.kind]!;
  const group = target.kind === "sofaSet" ? sofaSeats(target, list) : [];
  const skip = new Set([target.id, ...group.map((g) => g.id)]);
  const rest = list.filter((o) => !skip.has(o.id));
  if (edit.op === "delete") {
    if (target.kind === "portal" && !rest.some((o) => o.kind === "portal" && o.portalTo === target.portalTo)) return { ok: false, error: "마지막 포탈은 지울 수 없어요. 다른 곳에 포탈을 하나 더 놓은 뒤 지워 주세요." };
    return { ok: true, list: rest, id: target.id };
  }
  let moved: Furniture;
  if (edit.op === "move") {
    if (!Number.isInteger(edit.x) || !Number.isInteger(edit.y)) return { ok: false, error: "위치가 올바르지 않아요." };
    moved = { ...target, x: edit.x, y: edit.y };
  } else if (edit.op === "rotate") {
    if (spec.facings.length >= 2) {
      const cur = target.facing ?? spec.facings[0];
      const nf = spec.facings[(spec.facings.indexOf(cur) + 1) % spec.facings.length];
      const swap = isNS(cur) !== isNS(nf) && target.w !== target.h;
      moved = { ...target, facing: nf, w: swap ? target.h : target.w, h: swap ? target.w : target.h };
    } else if (spec.swap && target.w !== target.h) moved = { ...target, w: target.h, h: target.w };
    else return { ok: false, error: "이 가구는 돌릴 수 없어요." };
    // 돌려서 방 밖으로 나가면 안쪽으로 당겨요
    moved.x = Math.max(1, Math.min(moved.x, COLS - 1 - moved.w));
    moved.y = Math.max(mapId === "plaza" ? 1 : WALL_ROWS, Math.min(moved.y, ROWS - 1 - moved.h));
  } else return { ok: false, error: "잘못된 편집이에요." };
  const err = checkPlacement(rest, moved, mapId, new Set(), occ);
  if (err) return { ok: false, error: err };
  let seats: Furniture[] = [];
  if (target.kind === "sofaSet") seats = makeSofaSeats(moved);
  const out: Furniture[] = [];
  for (const o of list) {
    if (o.id === target.id) out.push(moved, ...seats);
    else if (!skip.has(o.id)) out.push(o);
  }
  return { ok: true, list: out, id: target.id };
}

export function isFurnitureList(v: unknown): v is Furniture[] {
  return Array.isArray(v) && v.length <= EDIT_LIMITS.maxItems + 20 && v.every((o) => o && typeof o === "object" && typeof o.id === "string" && typeof o.kind === "string" && Number.isInteger(o.x) && Number.isInteger(o.y) && Number.isInteger(o.w) && Number.isInteger(o.h));
}

/**
 * 방에 저장하는 편집 차이.
 * 통째로 저장하면 다음 배포의 기본 배치(벤치 방향, 새로 넣은 가구)가 방마다 얼어붙어요.
 * 그래서 사용자가 옮기거나 돌리거나 지운 것만 기억하고, 나머지는 지금 코드의 기본 배치를 써요.
 */
export type LayoutEdit = { id: string; x: number; y: number; w?: number; h?: number; facing?: Facing };
export type LayoutPatch = { v: 2; deleted: string[]; edits: LayoutEdit[]; added: Furniture[] };

const FACINGS: readonly Facing[] = ["N", "E", "S", "W"];

function facingEditable(kind: FurnitureKind): boolean {
  const spec = KIND_SPECS[kind];
  return !!spec && spec.facings.length >= 2;
}

/** 돌리거나 가로·세로를 바꿀 수 있는 가구만 크기를 사용자 편집으로 기억해요. */
function sizeEditable(kind: FurnitureKind): boolean {
  const spec = KIND_SPECS[kind];
  if (!spec) return false;
  return !!spec.swap || spec.facings.length >= 2;
}

function isFacing(v: unknown): v is Facing {
  return typeof v === "string" && (FACINGS as readonly string[]).includes(v);
}

/** 기본 가구와 비교해, 사용자가 실제로 바꾼 칸·방향·크기만 추려요. 방향만 코드에서 고친 벤치·트럭은 편집이 아니에요. */
function layoutEditFrom(saved: Furniture, base: Furniture): LayoutEdit | null {
  if (!isEditableKind(base.kind) || saved.kind !== base.kind) return null;
  const edit: LayoutEdit = { id: base.id, x: saved.x, y: saved.y };
  let changed = saved.x !== base.x || saved.y !== base.y;
  if (facingEditable(base.kind) && saved.facing && saved.facing !== base.facing) {
    edit.facing = saved.facing;
    changed = true;
  }
  if (sizeEditable(base.kind) && saved.w === base.h && saved.h === base.w && saved.w !== saved.h) {
    edit.w = saved.w;
    edit.h = saved.h;
    changed = true;
  }
  return changed ? edit : null;
}

function emptyPatch(patch: LayoutPatch): boolean {
  return patch.deleted.length === 0 && patch.edits.length === 0 && patch.added.length === 0;
}

/**
 * 지금 화면에 있는 가구 목록을, 기본 배치와의 차이로 바꿔요.
 * 차이가 없으면 null (저장을 지우고 기본 배치를 따라가게).
 */
export function layoutPatchFromList(list: Furniture[], mapId: MapId): LayoutPatch | null {
  const defaults = defaultFurniture(mapId);
  const savedById = new Map(list.map((o) => [o.id, o]));
  const defIds = new Set(defaults.map((o) => o.id));
  const deleted: string[] = [];
  const edits: LayoutEdit[] = [];
  for (const base of defaults) {
    if (base.kind === "sofa" || !isEditableKind(base.kind)) continue;
    const saved = savedById.get(base.id);
    if (!saved) {
      deleted.push(base.id);
      continue;
    }
    const edit = layoutEditFrom(saved, base);
    if (edit) edits.push(edit);
  }
  const added = list.filter((o) => !defIds.has(o.id) && o.kind !== "sofa" && isEditableKind(o.kind)).map((o) => ({ ...o }));
  const patch: LayoutPatch = { v: 2, deleted, edits, added };
  return emptyPatch(patch) ? null : patch;
}

function asPatch(v: unknown): LayoutPatch | null {
  if (!v || typeof v !== "object" || (v as { v?: unknown }).v !== 2) return null;
  const raw = v as { deleted?: unknown; edits?: unknown; added?: unknown };
  if (!Array.isArray(raw.deleted) || !Array.isArray(raw.edits) || !Array.isArray(raw.added)) return null;
  if (raw.deleted.length > EDIT_LIMITS.maxItems || raw.edits.length > EDIT_LIMITS.maxItems) return null;
  const deleted: string[] = [];
  for (const id of raw.deleted) {
    if (typeof id !== "string" || !id || id.length > EDIT_LIMITS.idMax) return null;
    deleted.push(id);
  }
  const edits: LayoutEdit[] = [];
  for (const e of raw.edits) {
    if (!e || typeof e !== "object") return null;
    const o = e as Partial<LayoutEdit>;
    if (typeof o.id !== "string" || !o.id || o.id.length > EDIT_LIMITS.idMax) return null;
    if (!Number.isInteger(o.x) || !Number.isInteger(o.y)) return null;
    const edit: LayoutEdit = { id: o.id, x: o.x as number, y: o.y as number };
    if (o.w != null || o.h != null) {
      if (!Number.isInteger(o.w) || !Number.isInteger(o.h)) return null;
      edit.w = o.w as number;
      edit.h = o.h as number;
    }
    if (o.facing != null) {
      if (!isFacing(o.facing)) return null;
      edit.facing = o.facing;
    }
    edits.push(edit);
  }
  if (!isFurnitureList(raw.added)) return null;
  const patch: LayoutPatch = { v: 2, deleted, edits, added: raw.added.map((o) => ({ ...o })) };
  return emptyPatch(patch) ? null : patch;
}

/**
 * 저장소 값을 편집 차이로 읽어요.
 * - 예전 형식(가구 배열 전체)이면 legacy. 차이가 없으면 patch 는 null 이라 키를 지워요.
 * - v2 이면 keep. 깨진 값은 무시하고 저장은 그대로 둬요.
 */
export function readStoredLayout(stored: unknown, mapId: MapId): { patch: LayoutPatch | null; rewrite: "legacy" | "keep" } {
  if (Array.isArray(stored)) {
    // 배열이 가구 목록이 아니면 그대로 두고 기본 배치를 써요. 저장을 지우지 않아요.
    if (!isFurnitureList(stored)) return { patch: null, rewrite: "keep" };
    return { patch: layoutPatchFromList(stored, mapId), rewrite: "legacy" };
  }
  if (stored == null) return { patch: null, rewrite: "keep" };
  return { patch: asPatch(stored), rewrite: "keep" };
}

/**
 * 기본 배치 위에 저장된 차이를 덮어요.
 * 손대지 않은 가구는 지금 기본값(방향·새 가구)을 따르고, 옮기거나 돌리거나 지운 것만 저장을 따라요.
 */
export function resolveLayout(mapId: MapId, patch: LayoutPatch | null): Furniture[] {
  if (!patch) return defaultFurniture(mapId);
  const defaults = defaultFurniture(mapId);
  const deleted = new Set(patch.deleted);
  const editById = new Map(patch.edits.map((e) => [e.id, e]));
  const out: Furniture[] = [];
  for (const base of defaults) {
    if (base.kind === "sofa" || !isEditableKind(base.kind)) continue;
    if (deleted.has(base.id)) continue;
    const edit = editById.get(base.id);
    if (!edit) {
      out.push({ ...base });
      continue;
    }
    const next: Furniture = { ...base, x: edit.x, y: edit.y };
    if (edit.facing && facingEditable(base.kind)) next.facing = edit.facing;
    if (edit.w != null && edit.h != null && sizeEditable(base.kind)) {
      next.w = edit.w;
      next.h = edit.h;
    }
    out.push(next);
  }
  const defIds = new Set(defaults.map((o) => o.id));
  const seen = new Set(out.map((o) => o.id));
  for (const extra of patch.added) {
    if (defIds.has(extra.id) || seen.has(extra.id) || extra.kind === "sofa" || !isEditableKind(extra.kind)) continue;
    out.push({ ...extra });
    seen.add(extra.id);
  }
  // 마지막 포탈은 저장이 깨져도 남겨 두어요.
  const need = otherMap(mapId);
  if (!out.some((o) => o.kind === "portal" && o.portalTo === need)) {
    for (const base of defaults) if (base.kind === "portal" && base.portalTo === need) out.push({ ...base });
  }
  for (const base of defaults) if (!isEditableKind(base.kind) && base.kind !== "sofa") out.push({ ...base });
  const seatEdited = new Set<string>([...editById.keys(), ...patch.added.map((o) => o.id)]);
  const withSeats: Furniture[] = out.filter((o) => o.kind !== "sofa");
  for (const set of withSeats) {
    if (set.kind !== "sofaSet") continue;
    if (seatEdited.has(set.id)) withSeats.push(...makeSofaSeats(set));
    else {
      for (const base of defaults) {
        if (base.kind === "sofa" && base.x >= set.x && base.x < set.x + set.w && base.y >= set.y && base.y < set.y + set.h) withSeats.push({ ...base });
      }
    }
  }
  return withSeats;
}
