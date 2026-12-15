#!/usr/bin/env node
// 지도 배치 검사: 의자 방향·소속, 가구 겹침, 화분 간격, 러그 안 의자, 스폰/도달 가능 여부. 사용: node scripts/check-map.mjs
import { MAPS, FACING_DELTA, TILE, WALL_LIGHTS } from "../src/shared/map.ts";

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
if (fails) {
  console.log("실패 " + fails + "건");
  process.exit(1);
}
console.log("지도 검사 통과");
