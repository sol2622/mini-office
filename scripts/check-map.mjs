#!/usr/bin/env node
// 지도 배치 검사: 의자 방향·소속, 가구 겹침, 화분 간격, 러그 안 의자, 스폰/도달 가능 여부. 사용: node scripts/check-map.mjs
import { MAPS, FACING_DELTA, TILE, WALL_LIGHTS, KIND_SPECS, applyFurnitureEdit, buildMapDef, checkPlacement, defaultFurniture, editTarget, findPath, foodTruckInterior, isStaffAisle, layoutPatchFromList, nearStation, readStoredLayout, resolveLayout, safeSpawn, walkable } from "../src/shared/map.ts";
import { RIDES, SHOP_SHOES, SHOE_MULT, travelMult } from "../src/shared/rides.ts";

let fails = 0;
const bad = (m) => {
  fails++;
  console.log("FAIL", m);
};
const inside = (it, x, y) => x >= it.x && x < it.x + it.w && y >= it.y && y < it.y + it.h;
const TABLES = ["desk", "roundTable", "table", "meetingTable", "coffeeTable"];

for (const [mapId, map] of Object.entries(MAPS)) {
  const F = map.furniture;
  const where = (it) => mapId + ":" + it.id;
  const at = (x, y, pred = () => true) => F.filter((o) => inside(o, x, y) && pred(o));

  // 1) 의자: 바로 앞(facing 쪽 칸)에 알맞은 책상/테이블이 있어야 해요
  for (const c of F.filter((o) => o.kind === "chair" || o.kind === "diningChair" || o.kind === "stool")) {
    if (!c.facing) bad(where(c) + " facing 없음");
    const [dx, dy] = FACING_DELTA[c.facing ?? "N"];
    const front = at(c.x + dx, c.y + dy, (o) => o.solid);
    const want = c.kind === "chair" ? ["desk"] : c.kind === "stool" ? ["counter"] : ["roundTable", "table", "meetingTable"];
    if (!front.some((o) => want.includes(o.kind))) bad(where(c) + " 앞에 " + want.join("/") + " 없음(" + (front.map((o) => o.kind).join(",") || "빈칸") + ")");
    if (c.kind === "chair" && !c.seat) bad(where(c) + " seat 없음");
    if ((c.kind === "diningChair" || c.kind === "stool") && !c.seat) bad(where(c) + " seat 없음");
    // 책상 의자는 책상 화면 쪽(desk.facing)에만 앉아요
    const d = front.find((o) => o.kind === "desk");
    if (c.kind === "chair" && d) {
      const [fx, fy] = FACING_DELTA[d.facing ?? "S"];
      if (!inside(d, c.x - fx, c.y - fy)) bad(where(c) + " 책상 화면 쪽이 아님");
    }
    // 같은 칸에 다른 고체 가구 없음
    if (at(c.x, c.y, (o) => o !== c && o.solid).length) bad(where(c) + " 고체 가구와 겹침");
  }
  // 자리 가구의 모든 칸(2칸 벤치의 둘째 칸 포함)이 같은 자리·방향이어야 해요
  for (const s of F.filter((o) => o.seat)) {
    const face = s.facing ?? "N";
    for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) {
      if (map.seats.get(x + "," + y) !== s.seat) bad(where(s) + " 자리 칸 " + x + "," + y + " 이 좌석이 아님");
      if (map.seatFacings.get(x + "," + y) !== face) bad(where(s) + " 자리 방향 " + x + "," + y);
    }
  }
  // 2) 책상/테이블마다 의자 수: 책상은 모니터(너비) 수만큼
  for (const d of F.filter((o) => o.kind === "desk")) {
    const n = F.filter((c) => c.kind === "chair" && inside(d, c.x + FACING_DELTA[c.facing][0], c.y + FACING_DELTA[c.facing][1])).length;
    if (n !== d.w) bad(where(d) + " 의자 " + n + "개(모니터 " + d.w + "개)");
  }
  // 3) 회의 테이블 의자는 러그 안·한 줄에 균등 간격
  for (const t of F.filter((o) => o.kind === "table" || o.kind === "meetingTable")) {
    const cs = F.filter((c) => c.kind === "diningChair" && inside(t, c.x + FACING_DELTA[c.facing][0], c.y + FACING_DELTA[c.facing][1]));
    const rug = F.find((r) => r.kind === "rug" && inside(r, t.x, t.y));
    for (const c of cs) if (!rug || !inside(rug, c.x, c.y)) bad(where(c) + " 러그 밖");
    const bySide = {};
    for (const c of cs) (bySide[c.facing] ??= []).push(c);
    for (const [side, list] of Object.entries(bySide)) {
      const key = side === "N" || side === "S" ? "x" : "y";
      const v = list.map((c) => c[key]).sort((a, b) => a - b);
      // 같은 변 의자는 간격이 같고, 등받이가 거의 닿지 않게 한 칸 이상 띄워요(칸 간격 2 이상)
      for (let i = 1; i < v.length; i++) {
        if (v[i] - v[i - 1] < 2) bad(where(t) + " " + side + " 쪽 의자가 너무 붙어 있음(칸 간격 " + (v[i] - v[i - 1]) + ")");
        if (v[i] - v[i - 1] !== v[1] - v[0]) bad(where(t) + " " + side + " 쪽 의자 간격이 고르지 않음");
      }
    }
  }
  // 3-1) 둥근 테이블: 사방(N·E·S·W)에 의자가 하나씩, 모두 4개
  for (const t of F.filter((o) => o.kind === "roundTable")) {
    const cs = F.filter((c) => c.kind === "diningChair" && inside(t, c.x + FACING_DELTA[c.facing][0], c.y + FACING_DELTA[c.facing][1]));
    const sides = cs.map((c) => c.facing).sort().join("");
    if (cs.length !== 4 || sides !== "ENSW") bad(where(t) + " 의자는 N·E·S·W 한 개씩 4개여야 함(현재 " + cs.length + "개: " + sides + ")");
    // 테이블에 딱 붙은 칸에만 놓여야 해요(떠 있는 의자 금지)
    for (const c of cs) {
      const [dx, dy] = FACING_DELTA[c.facing];
      if (!inside(t, c.x + dx, c.y + dy)) bad(where(c) + " 테이블과 붙어 있지 않음");
    }
  }
  // 3-2) 안락의자: 방향이 있고, 그 방향 두 칸 안에 책장·테이블 같은 고체 가구가 있어야 해요(빈 바닥을 보지 않게)
  for (const c of F.filter((o) => o.kind === "armchair")) {
    if (!c.facing) bad(where(c) + " facing 없음");
    const [dx, dy] = FACING_DELTA[c.facing ?? "N"];
    const hit = [1, 2].map((k) => at(c.x + dx * k, c.y + dy * k, (o) => o.solid)[0]).find(Boolean);
    if (!hit) bad(where(c) + " 가 빈 바닥을 보고 있음(" + c.facing + ")");
  }
  // 3-3) 소파 자리(sofa)는 같은 방향의 sofaSet 한 덩어리 안에 있어야 해요(그림은 sofaSet 이 그려요)
  for (const c of F.filter((o) => o.kind === "sofa")) {
    const set = F.find((o) => o.kind === "sofaSet" && inside(o, c.x, c.y));
    if (!set) bad(where(c) + " 가 sofaSet 밖에 있음");
    else if ((set.facing ?? "S") !== c.facing) bad(where(c) + " 방향이 sofaSet 과 다름");
  }
  for (const set of F.filter((o) => o.kind === "sofaSet")) {
    const n = F.filter((o) => o.kind === "sofa" && inside(set, o.x, o.y)).length;
    if (n !== set.w * set.h) bad(where(set) + " 자리 " + n + "개(칸 " + set.w * set.h + "개)");
  }
  // 3-4) 벽 램프·벽 장식 겹침: 뒤쪽 벽(R)은 창·시계와, 왼쪽 벽(L)은 진열장·책장·네온과 안 겹쳐야 해요
  if (mapId === "office") {
    for (const l of WALL_LIGHTS) {
      const items = F.filter((o) => (l.wall === "R" ? o.y <= 1 && ["window", "wallClock"].includes(o.kind) : o.x <= 1 && ["displayCase", "bookshelf", "neonSign"].includes(o.kind)));
      for (const o of items) {
        const lo = l.wall === "R" ? o.x : o.y;
        const hi = lo + (l.wall === "R" ? o.w : o.h);
        if (l.at > lo - 0.3 && l.at < hi + 0.3) bad("벽 램프(" + l.wall + " " + l.at + ")가 " + o.id + " 와 겹침");
      }
    }
    // 네온은 진열장·책장 높이와 겹치지 않는 벽 구간에 있어야 해요
    for (const n of F.filter((o) => o.kind === "neonSign"))
      for (const o of F.filter((o) => o.x <= 1 && ["displayCase", "bookshelf"].includes(o.kind)))
        if (n.y < o.y + o.h && o.y < n.y + n.h) bad(where(n) + " 가 " + o.id + " 와 같은 벽 구간");
  }
  // 4) 고체 가구끼리 겹침 금지
  const solids = F.filter((o) => o.solid);
  for (let i = 0; i < solids.length; i++)
    for (let j = i + 1; j < solids.length; j++) {
      const a = solids[i];
      const b = solids[j];
      if (a.kind === "coffeeMachine" || b.kind === "coffeeMachine") continue; // 커피머신은 카운터 위에 올라가요
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) bad(where(a) + " 와 " + where(b) + " 겹침");
    }
  // 5) 화분은 다른 가구(러그·벽 장식 제외)와 한 칸 이상 띄우기
  const NOT_BLOCKING = ["rug", "window", "wallClock", "neonSign", "whiteboard"];
  for (const p of F.filter((o) => o.kind === "plant")) {
    for (const o of F) {
      if (o === p || NOT_BLOCKING.includes(o.kind)) continue;
      const gx = Math.max(o.x - (p.x + p.w), p.x - (o.x + o.w), 0);
      const gy = Math.max(o.y - (p.y + p.h), p.y - (o.y + o.h), 0);
      if (Math.max(gx, gy) < 1 && !(gx > 0 && gy > 0 && false)) bad(where(p) + " 가 " + where(o) + " 에 붙어 있음");
    }
  }
  // 6) 스폰·도달 가능
  const blocked = (x, y) => map.blocked[y]?.[x] ?? true;
  for (const [sx, sy] of map.spawns) {
    const tx = Math.floor(sx / TILE);
    const ty = Math.floor(sy / TILE);
    if (blocked(tx, ty)) bad(mapId + " 스폰 막힘 " + tx + "," + ty);
    if (map.seats.has(tx + "," + ty)) bad(mapId + " 스폰이 의자 위 " + tx + "," + ty);
  }
  const start = map.spawns[0];
  const seen = new Set();
  const q = [[Math.floor(start[0] / TILE), Math.floor(start[1] / TILE)]];
  while (q.length) {
    const [x, y] = q.pop();
    const k = x + "," + y;
    if (seen.has(k) || blocked(x, y)) continue;
    seen.add(k);
    for (const [dx, dy] of Object.values(FACING_DELTA)) q.push([x + dx, y + dy]);
  }
  for (const k of map.seats.keys()) if (!seen.has(k)) bad(mapId + " 도달 불가 자리 " + k);
  if (mapId === "office") {
    if (blocked(1, 4)) bad("office 카페 직원 통로 (1,4) 가 막혀 있음");
    else if (!seen.has("1,4")) bad("office 카페 직원 통로 (1,4) 에 갈 수 없음");
    const counter = F.find((o) => o.id === "cafe-counter");
    if (!counter || !isStaffAisle(counter, 1, 4)) bad("office (1,4) 가 직원 통로가 아님");
    if (!nearStation("cafe", 1.5 * TILE, 4.5 * TILE, F)) bad("office 직원 통로가 카페 근무 거리가 아님");
    if (blocked(2, 3)) bad("office 커피머신 앞칸 (2,3) 이 막혀 있음");
  }
  if (mapId === "plaza") {
    for (const id of ["icecream", "hotdog"]) {
      const t = F.find((o) => o.food === id);
      if (!t) bad(mapId + " " + id + " 트럭 없음");
      else if (!nearStation(id, (t.x + 0.5) * TILE, (t.y + t.h + 0.5) * TILE, F)) bad(mapId + " " + id + " 앞이 근무 거리가 아님");
    }
  }
  for (const it of F.filter((o) => o.interactive)) {
    let ok = false;
    for (let y = it.y - 1; y <= it.y + it.h; y++) for (let x = it.x - 1; x <= it.x + it.w; x++) if (seen.has(x + "," + y)) ok = true;
    if (!ok) bad(where(it) + " 주변에 서 있을 자리 없음");
  }
  // 7) 커피머신은 카운터 위에 있고 앞칸(facing)이 비어 있어야 해요 / 포탈은 앞쪽 벽 바로 앞 줄에 붙지 않게 한 줄 안쪽
  for (const c of F.filter((o) => o.kind === "coffeeMachine")) {
    if (!at(c.x, c.y, (o) => o.kind === "counter").length) bad(where(c) + " 가 카운터 위에 있지 않음");
    const [dx, dy] = FACING_DELTA[c.facing ?? "S"];
    if (blocked(c.x + dx, c.y + dy) || map.seats.has(c.x + dx + "," + (c.y + dy))) bad(where(c) + " 앞칸이 막혀 있거나 의자");
  }
  for (const p of F.filter((o) => o.kind === "portal")) {
    const rows = map.blocked.length;
    if (p.y + p.h > rows - 2) bad(where(p) + " 가 방 앞쪽 가장자리에 붙어 있음(y " + p.y + ")");
    const [px, py] = map.portalSpawn;
    if (blocked(Math.floor(px / TILE), Math.floor(py / TILE)) || inside(p, Math.floor(px / TILE), Math.floor(py / TILE))) bad(mapId + " portalSpawn 이 막혔거나 포탈 위");
  }
  console.log(mapId + ": 가구 " + F.length + "개, 의자 " + F.filter((o) => o.kind === "chair").length + " + 식탁 의자 " + F.filter((o) => o.kind === "diningChair").length + ", 걸을 수 있는 칸 " + seen.size);
}
// 8) 편집 모드: 처음 배치가 서버 검증을 통과하고, 추가·옮기기·돌리기·지우기·포탈 편집이 규칙대로 동작해요
{
  let n = 0;
  const expectOk = (name, res) => {
    n++;
    if (!res.ok) bad("편집 " + name + " 실패: " + res.error);
    return res.ok ? res : null;
  };
  const expectErr = (name, res) => {
    n++;
    if (res.ok) bad("편집 " + name + " 은 거절돼야 함");
  };
  for (const mapId of ["office", "plaza"]) {
    const list = defaultFurniture(mapId);
    for (const it of list) {
      if (!KIND_SPECS[it.kind]) continue;
      const err = checkPlacement(list, it, mapId, new Set([it.id]));
      if (err) bad(mapId + ":" + it.id + " 처음 배치가 편집 검증에 걸림: " + err);
    }
    const def = buildMapDef(mapId, list);
    if (JSON.stringify(def.blocked) !== JSON.stringify(MAPS[mapId].blocked)) bad(mapId + " buildMapDef 충돌표가 기본과 다름");
  }
  let id = 0;
  const opts = { newId: () => "t" + id++ };
  const L = defaultFurniture("office");
  const get = (list, i) => list.find((o) => o.id === i);
  // 옮기기
  const mv = expectOk("옮기기", applyFurnitureEdit(L, { op: "move", id: "plant-r", x: 15, y: 6 }, "office", opts));
  if (mv && (get(mv.list, "plant-r").y !== 6 || get(L, "plant-r").y !== 5)) bad("옮기기 결과가 이상함(원본이 바뀌었거나 위치가 그대로)");
  expectErr("방 밖으로 옮기기", applyFurnitureEdit(L, { op: "move", id: "plant-r", x: 16, y: 5 }, "office", opts));
  expectErr("벽 줄로 옮기기", applyFurnitureEdit(L, { op: "move", id: "plant-r", x: 15, y: 1 }, "office", opts));
  expectErr("책상과 겹치기", applyFurnitureEdit(L, { op: "move", id: "plant-r", x: 14, y: 2 }, "office", opts));
  expectErr("사람이 선 칸에 고체 놓기", applyFurnitureEdit(L, { op: "move", id: "plant-r", x: 15, y: 6 }, "office", { ...opts, occupied: [[15, 6]] }));
  expectErr("벽 장식(창문) 옮기기", applyFurnitureEdit(L, { op: "move", id: "window1", x: 6, y: 2 }, "office", opts));
  expectErr("정수가 아닌 위치", applyFurnitureEdit(L, { op: "move", id: "plant-r", x: 15.5, y: 6 }, "office", opts));
  // 돌리기
  const rc = expectOk("의자 돌리기", applyFurnitureEdit(L, { op: "rotate", id: "desk0-s0" }, "office", opts));
  if (rc && get(rc.list, "desk0-s0").facing !== "E") bad("의자 돌리기: N 다음은 E 여야 함(현재 " + get(rc.list, "desk0-s0").facing + ")");
  expectErr("둥근 테이블 돌리기", applyFurnitureEdit(L, { op: "rotate", id: "round1" }, "office", opts));
  const rt = expectOk("회의 테이블 돌리기", applyFurnitureEdit(L, { op: "rotate", id: "meet" }, "office", opts));
  if (rt && (get(rt.list, "meet").w !== 2 || get(rt.list, "meet").h !== 3)) bad("회의 테이블 돌리기: 3x2 → 2x3 이어야 함");
  // 소파 덩어리: 옮기면 자리도 같이, 돌리면 자리 방향도 같이
  const sm = expectOk("소파 옮기기", applyFurnitureEdit(L, { op: "move", id: "sofa2", x: 11, y: 10 }, "office", opts));
  if (sm) {
    const seats = sm.list.filter((o) => o.kind === "sofa");
    if (seats.length !== 4 || seats.some((o) => o.y !== 10)) bad("소파 옮기기: 자리 4개가 같이 옮겨져야 함");
  }
  const sr = expectOk("소파 돌리기", applyFurnitureEdit(L, { op: "rotate", id: "sofa-set" }, "office", opts));
  if (sr) {
    const set = get(sr.list, "sofa-set");
    const seats = sr.list.filter((o) => o.kind === "sofa");
    if (set.facing !== "E" || set.w !== 1 || set.h !== 4 || seats.length !== 4 || seats.some((o) => o.facing !== "E" || o.x !== set.x)) bad("소파 돌리기: E 방향 1x4 + 자리 4개(E)여야 함");
  }
  if (editTarget(L, "sofa1")?.id !== "sofa-set") bad("소파 자리를 고르면 소파 덩어리가 골라져야 함");
  // 지우기
  const dl = expectOk("화분 지우기", applyFurnitureEdit(L, { op: "delete", id: "plant-r" }, "office", opts));
  if (dl && (dl.list.length !== L.length - 1 || get(dl.list, "plant-r"))) bad("지우기 결과가 이상함");
  const ds = expectOk("소파 지우기", applyFurnitureEdit(L, { op: "delete", id: "sofa-set" }, "office", opts));
  if (ds && ds.list.some((o) => o.kind === "sofa" || o.kind === "sofaSet")) bad("소파를 지우면 자리도 같이 지워져야 함");
  // 추가
  expectErr("모르는 종류 추가", applyFurnitureEdit(L, { op: "add", kind: "window", x: 8, y: 11 }, "office", opts));
  expectErr("겹치게 추가", applyFurnitureEdit(L, { op: "add", kind: "plant", x: 5, y: 2 }, "office", opts));
  const ad = expectOk("화분 추가", applyFurnitureEdit(L, { op: "add", kind: "plant", x: 9, y: 11 }, "office", opts));
  if (ad) {
    const it = get(ad.list, ad.id);
    if (!it || it.kind !== "plant" || it.w !== 1 || !it.solid) bad("추가한 화분이 이상함");
  }
  const af = expectOk("소파 추가", applyFurnitureEdit(L, { op: "add", kind: "sofaSet", x: 2, y: 14 }, "office", opts));
  if (af && af.list.filter((o) => o.kind === "sofa").length !== 7) bad("소파를 추가하면 자리 3개가 생겨야 함");
  // 포탈: 옮기기·돌리기·추가, 마지막 포탈은 못 지움
  const pm = expectOk("포탈 옮기기", applyFurnitureEdit(L, { op: "move", id: "portal-plaza", x: 8, y: 12 }, "office", opts));
  if (pm && get(pm.list, "portal-plaza").portalTo !== "plaza") bad("포탈을 옮겨도 목적지는 그대로여야 함");
  const pr = expectOk("포탈 돌리기", applyFurnitureEdit(L, { op: "rotate", id: "portal-plaza" }, "office", opts));
  if (pr && (get(pr.list, "portal-plaza").w !== 1 || get(pr.list, "portal-plaza").h !== 2)) bad("포탈 돌리기: 2x1 → 1x2");
  expectErr("마지막 포탈 지우기", applyFurnitureEdit(L, { op: "delete", id: "portal-plaza" }, "office", opts));
  const pa = expectOk("포탈 추가", applyFurnitureEdit(L, { op: "add", kind: "portal", x: 12, y: 9 }, "office", opts));
  if (pa) {
    if (get(pa.list, pa.id).portalTo !== "plaza") bad("오피스에 추가한 포탈은 광장으로 가야 함");
    expectOk("포탈 하나 더 있으면 지우기", applyFurnitureEdit(pa.list, { op: "delete", id: "portal-plaza" }, "office", opts));
  }
  // 막힌 스폰은 가까운 빈칸으로
  const blockedDef = buildMapDef("office", [...L, { id: "x", kind: "plant", x: 7, y: 5, w: 1, h: 1, solid: true }]);
  const sp = safeSpawn(blockedDef, [[7 * TILE + 16, 5 * TILE + 16]]);
  if (Math.floor(sp[0] / TILE) === 7 && Math.floor(sp[1] / TILE) === 5) bad("막힌 스폰을 피하지 않음");
  // 광장: 분수 둘레 벤치는 분수를 보고, 아이스크림 트럭 판매창은 분수 쪽(E)을 봐요
  {
    const P = defaultFurniture("plaza");
    const g = (id) => P.find((o) => o.id === id);
    const want = { "bench-n": "S", "bench-e": "W" };
    for (const [id, fc] of Object.entries(want)) if (g(id)?.facing !== fc) bad("plaza:" + id + " 방향은 " + fc + " 여야 함(현재 " + g(id)?.facing + ")");
    if (g("truck-icecream")?.facing !== "E") bad("plaza:truck-icecream 은 분수 쪽(E)을 봐야 함");
    if (g("bench-s")?.facing !== undefined || g("bench-w")?.facing !== undefined) bad("plaza: 서·남 벤치는 그대로(방향 없음)여야 함");
    // 푸드트럭: 뒤쪽 문으로만 들어가고, 앞(판매창) 칸은 막혀 있어요
    {
      const dog = g("truck-hotdog");
      const dogDoor = [dog.x + 1, dog.y]; // 뒤 = 북
      if (!foodTruckInterior(dog, dogDoor[0], dogDoor[1]) || MAPS.plaza.blocked[dogDoor[1]][dogDoor[0]]) bad("핫도그 뒤문이 막혀 있음");
      if (!walkable(dogDoor[0] * TILE + TILE / 2, dogDoor[1] * TILE + TILE / 2, 0, "plaza")) bad("핫도그 뒤에 설 수 없음");
      if (!findPath(dogDoor[0], dogDoor[1] - 1, dogDoor[0], dogDoor[1], "plaza")) bad("핫도그 뒤에서 안으로 길이 없음");
      if (!MAPS.plaza.blocked[dog.y + dog.h - 1][dog.x + 1]) bad("핫도그 앞(남쪽) 칸이 열려 있음");
      const ice = g("truck-icecream");
      for (let y = ice.y; y < ice.y + ice.h; y++) {
        if (!foodTruckInterior(ice, ice.x, y) || MAPS.plaza.blocked[y][ice.x]) bad("아이스크림 뒤(서)가 막혀 있음 " + y);
        if (!findPath(ice.x - 1, y, ice.x, y, "plaza")) bad("아이스크림 뒤에서 안으로 길이 없음 " + y);
      }
      if (!MAPS.plaza.blocked[ice.y + 1][ice.x + 1]) bad("아이스크림 남쪽 문이 아직 열려 있음");
      if (!MAPS.plaza.blocked[ice.y][ice.x + ice.w - 1] || !MAPS.plaza.blocked[ice.y + 1][ice.x + ice.w - 1]) bad("아이스크림 앞(동) 칸이 열려 있음");
      const iceStand = [ice.x + 1, ice.y];
      if (!foodTruckInterior(ice, iceStand[0], iceStand[1]) || MAPS.plaza.blocked[iceStand[1]][iceStand[0]]) bad("아이스크림 판매창 안쪽이 막혀 있음");
      if (!findPath(ice.x - 1, ice.y, iceStand[0], iceStand[1], "plaza")) bad("아이스크림 뒤에서 판매창 안쪽까지 길이 없음");
    }
    n += 14;
  }
  console.log("편집 검사 " + n + "건");

  // 저장한 배치는 차이만 기억해요. 손대지 않은 기본 가구의 나중 수정(벤치·트럭 방향)은 따라오고, 옮기거나 지운 것은 남아요.
  {
    const oldPlaza = defaultFurniture("plaza").map((o) => {
      const c = { ...o };
      if (c.id === "bench-n" || c.id === "bench-e" || c.id === "truck-icecream") delete c.facing;
      return c;
    });
    const frozen = readStoredLayout(oldPlaza, "plaza");
    if (frozen.rewrite !== "legacy" || frozen.patch) bad("방향만 옛 값인 광장 저장은 사용자 편집이 아니어야 함");
    const moved = oldPlaza.map((o) => (o.id === "plant-p1" ? { ...o, x: 3 } : o));
    const kept = layoutPatchFromList(moved, "plaza");
    if (!kept || kept.edits.length !== 1 || kept.edits[0].id !== "plant-p1" || kept.edits[0].x !== 3) bad("옮긴 화분만 편집으로 남아야 함");
    if (kept && (kept.deleted.length || kept.edits.some((e) => e.facing || e.w))) bad("손대지 않은 방향·크기가 편집에 섞임");
    const resolved = resolveLayout("plaza", kept);
    const plant = resolved.find((o) => o.id === "plant-p1");
    const bench = resolved.find((o) => o.id === "bench-n");
    const ice = resolved.find((o) => o.id === "truck-icecream");
    if (!plant || plant.x !== 3 || plant.y !== 8) bad("저장한 화분 위치가 기본값으로 돌아감");
    if (bench?.facing !== "S" || ice?.facing !== "E") bad("손대지 않은 벤치·트럭이 옛 방향을 유지함");
    const gone = defaultFurniture("office").filter((o) => o.id !== "plant-r");
    const removed = layoutPatchFromList(gone, "office");
    if (!removed || !removed.deleted.includes("plant-r")) bad("지운 화분이 삭제 목록에 없음");
    const afterDelete = resolveLayout("office", removed);
    if (afterDelete.some((o) => o.id === "plant-r")) bad("지운 화분이 다시 나타남");
    if (!afterDelete.some((o) => o.id === "window1")) bad("저장 때문에 벽 장식이 빠짐");
    const opts2 = { occupied: [], newId: () => "e-test" };
    const spun = applyFurnitureEdit(defaultFurniture("office"), { op: "rotate", id: "portal-plaza" }, "office", opts2);
    if (!spun.ok) bad("포탈 돌리기 실패");
    else {
      const patch = layoutPatchFromList(spun.list, "office");
      const back = resolveLayout("office", patch);
      const portal = back.find((o) => o.id === "portal-plaza");
      if (!portal || portal.w !== 1 || portal.h !== 2 || portal.facing !== "E") bad("돌린 포탈이 저장 뒤에 풀림");
      const again = layoutPatchFromList(back, "office");
      if (JSON.stringify(again) !== JSON.stringify(patch)) bad("배치 차이가 왕복하면 달라짐");
    }
    const shifted = applyFurnitureEdit(defaultFurniture("office"), { op: "move", id: "plant-r", x: 14, y: 6 }, "office", opts2);
    if (!shifted.ok) bad("화분 옮기기 실패");
    else {
      const patch = layoutPatchFromList(shifted.list, "office");
      const back = resolveLayout("office", patch);
      const plantR = back.find((o) => o.id === "plant-r");
      if (!plantR || plantR.x !== 14 || plantR.y !== 6) bad("옮긴 화분이 왕복 뒤에 풀림");
      if (back.find((o) => o.id === "portal-plaza")?.x !== 7) bad("손대지 않은 포탈 위치가 바뀜");
      const sofaN = (list) => list.filter((o) => o.kind === "sofa").length;
      if (sofaN(back) !== sofaN(defaultFurniture("office"))) bad("손대지 않은 소파 자리가 저장 뒤에 달라짐");
    }
    n += 8;
  }
}
{
  const shoe = SHOE_MULT;
  if (Math.abs(shoe - 1.2) > 1e-9 || SHOP_SHOES.price !== 5) bad("신발은 5원, 속도 1.2배");
  const expect = [
    ["board", 15, 1.1],
    ["inline", 25, 1.2],
    ["bicycle", 35, 1.3],
    ["ebike", 45, 1.4],
    ["motorcycle", 55, 1.5],
  ];
  for (const [id, price, extra] of expect) {
    const ride = RIDES[id];
    if (ride.price !== price) bad(id + " 가격 " + ride.price);
    if (Math.abs(ride.mult - shoe * extra) > 1e-9) bad(id + " 속도 " + ride.mult);
  }
  if (RIDES.cybertruck.price !== 105 || Math.abs(RIDES.cybertruck.mult - 2) > 1e-9) bad("사이버트럭은 105원, 기본 속도 2배");
  if (Math.abs(travelMult(false, null) - 1) > 1e-9) bad("맨발 속도");
  if (Math.abs(travelMult(true, null) - shoe) > 1e-9) bad("신발 속도");
  if (Math.abs(travelMult(true, "board") - RIDES.board.mult) > 1e-9) bad("탈것은 신발 속도와 겹치지 않음");
  if (Math.abs(travelMult(false, "cybertruck") - 2) > 1e-9) bad("사이버트럭은 신발 없이 2배");
}
if (fails) {
  console.log("실패 " + fails + "건");
  process.exit(1);
}
console.log("지도 검사 통과");
