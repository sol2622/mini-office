#!/usr/bin/env node
// 터치 조작 검사(docs/mobile-layout.md "터치 규칙"): 탭 이동·의자 탭 앉기·＋/− 확대와 캐릭터 따라가기·휠·핀치로 배율이 안 바뀌는지.
// 사용: BASE=http://127.0.0.1:5173/ OUT=./touch-shots node scripts/touch-check.mjs   (개발 서버 필요: window.__office는 DEV 전용)
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:5173/";
const OUT = process.env.OUT ?? "touch-shots";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => {
  if (!c) fails++;
  console.log(c ? "ok  " : "FAIL", m);
};
const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await (await browser.createBrowserContext()).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(BASE + "?room=touch-" + Date.now().toString(36), { waitUntil: "domcontentloaded" });
await page.waitForSelector("#guest-name");
await page.type("#guest-name", "터치");
await page.click(".guest-form button[type=submit]");
await page.waitForSelector(".preset-grid");
await (await page.$(".preset")).click();
await page.click('[data-testid="save-avatar"]');
await page.waitForFunction(() => window.__office?.me?.(), { timeout: 20000 });
await sleep(1500);
const cdp = await page.createCDPSession();
const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i })) });
const tap = async (x, y) => {
  await touch("touchStart", [{ x, y }]);
  await sleep(60);
  await touch("touchEnd", []);
};
const pos = () => page.evaluate(() => { const o = window.__office; return o.pos(); });
const zoom = () => page.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('[data-testid="map-zoom"]')).transform); return { z: +m.a.toFixed(2), x: Math.round(m.e), y: Math.round(m.f) }; });
// 바닥 좌표(px) → 화면(client) 좌표: 개발 서버가 주는 소스 모듈을 그대로 써요
const toClient = (fx, fy) => page.evaluate(async (fx, fy) => {
  const { toScreen, VIEW_W, VIEW_H } = await import("/src/game/iso.ts");
  const s = toScreen(fx, fy);
  const r = document.querySelector("canvas").getBoundingClientRect();
  return { x: r.left + (s.x * r.width) / VIEW_W, y: r.top + (s.y * r.height) / VIEW_H };
}, fx, fy);
const resetZoom = async () => {
  for (let i = 0; i < 12; i++) await page.evaluate(() => document.querySelector('[aria-label="축소"]')?.click());
  await sleep(200);
};
const pinch = async (c, d0, d1, steps = 8, dx = 0) => {
  await touch("touchStart", [{ x: c.x - d0 / 2, y: c.y }, { x: c.x + d0 / 2, y: c.y }]);
  for (let i = 1; i <= steps; i++) {
    const d = d0 + ((d1 - d0) * i) / steps;
    const cx = c.x + (dx * i) / steps;
    await touch("touchMove", [{ x: cx - d / 2, y: c.y }, { x: cx + d / 2, y: c.y }]);
    await sleep(20);
  }
  await touch("touchEnd", []);
  await sleep(300);
};
const mapInfo = await page.evaluate(async () => {
  const { getMap, TILE, tileBlocked } = await import("/src/shared/map.ts");
  const m = getMap("office");
  const seat = m.furniture.find((f) => f.seat);
  return { seat: seat && { x: seat.x, y: seat.y, w: seat.w, h: seat.h }, TILE };
});
await resetZoom();
await page.screenshot({ path: OUT + "/00-start.png" });

// 1) 바닥 탭 → 걸어가요(길찾기)
const p0 = await pos();
const target = { x: p0.x + 5 * 32, y: p0.y + 2 * 32 };
const tc = await toClient(target.x, target.y);
await tap(tc.x, tc.y);
await sleep(2500);
const p1 = await pos();
ok(Math.hypot(p1.x - p0.x, p1.y - p0.y) > 32, "바닥 탭: 캐릭터가 움직임 (" + Math.round(p0.x) + "," + Math.round(p0.y) + " → " + Math.round(p1.x) + "," + Math.round(p1.y) + ")");
// 2) 벽·가구 같은 막힌 칸 탭 → 안 움직여요(막힌 타일에서 멈춤)
// 3) 의자 탭 → 걸어가서 앉아요
const sc = { x: (mapInfo.seat.x + mapInfo.seat.w / 2) * 32, y: (mapInfo.seat.y + mapInfo.seat.h / 2) * 32 };
const sCl = await toClient(sc.x, sc.y);
await tap(sCl.x, sCl.y);
await sleep(6000);
const p2 = await pos();
ok(Math.hypot(p2.x - sc.x, p2.y - sc.y) < 20 && !p2.moving, "의자 탭: 의자 자리에 도착해 앉음 (남은 거리 " + Math.round(Math.hypot(p2.x - sc.x, p2.y - sc.y)) + "px)");
await page.screenshot({ path: OUT + "/01-sit.png" });

// 4) 드래그(10px 이상)는 탭이 아니라서 안 움직여요
const before = await pos();
const far = await toClient(before.x + 6 * 32, before.y + 3 * 32);
await touch("touchStart", [far]);
for (let i = 1; i <= 5; i++) { await touch("touchMove", [{ x: far.x + i * 6, y: far.y }]); await sleep(15); }
await touch("touchEnd", []);
await sleep(800);
const after = await pos();
ok(Math.hypot(after.x - before.x, after.y - before.y) < 1, "드래그는 탭으로 안 침");

// 5) 핀치·휠로는 배율이 안 바뀌고, ＋/− 버튼만 바꿔요
const stage = await page.evaluate(() => { const r = document.querySelector(".map-stage").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
const pp0 = await pos();
const z0 = await zoom();
await pinch(stage, 60, 220);
const zPinch = await zoom();
const pp1 = await pos();
ok(Math.abs(zPinch.z - z0.z) < 0.02, "핀치로는 배율이 안 바뀜: " + zPinch.z);
ok(Math.hypot(pp1.x - pp0.x, pp1.y - pp0.y) < 1 && !pp1.moving, "핀치가 캐릭터를 움직이지 않음");
await page.mouse.move(stage.x, stage.y);
await page.mouse.wheel({ deltaY: -400 });
await sleep(200);
const zWheel = await zoom();
ok(Math.abs(zWheel.z - z0.z) < 0.02, "마우스 휠로는 배율이 안 바뀜: " + zWheel.z);
for (let i = 0; i < 8; i++) await page.evaluate(() => document.querySelector('[aria-label="확대"]')?.click());
await sleep(250);
const z2 = await zoom();
ok(Math.abs(z2.z - 2.5) < 0.02, "＋ 버튼은 최대 배율 2.5에서 멈춤: " + z2.z);
const st = await page.evaluate(() => {
  const stage = document.querySelector(".map-stage");
  const map = document.querySelector(".map");
  return { w: stage.clientWidth, h: stage.clientHeight, mw: map.clientWidth, mh: map.clientHeight };
});
const maxX = Math.max(0, (2.5 * st.mw - st.w) / 2);
const maxY = Math.max(0, (2.5 * st.mh - st.h) / 2);
ok(Math.abs(z2.x) <= maxX + 2 && Math.abs(z2.y) <= maxY + 2, "확대 중 이동 범위가 지도 안");
await page.screenshot({ path: OUT + "/02-zoom-in.png" });
for (let i = 0; i < 12; i++) await page.evaluate(() => document.querySelector('[aria-label="축소"]')?.click());
await sleep(200);
const z4 = await zoom();
ok(Math.abs(z4.z - 0.8) < 0.02 && z4.x === 0 && z4.y === 0, "− 버튼은 최소 배율 0.8에서 가운데로 돌아옴: " + z4.z);
const pp2 = await pos();
ok(Math.hypot(pp2.x - pp0.x, pp2.y - pp0.y) < 1, "확대·축소를 해도 캐릭터는 제자리");

// 6) 두 번째 손가락이 닿는 순간 첫 손가락 탭이 취소돼요
await resetZoom();
const z5 = await zoom();
const b2 = await pos();
const f2 = await toClient(b2.x + 6 * 32, b2.y + 3 * 32);
await touch("touchStart", [f2]);
await sleep(40);
await touch("touchStart", [f2, { x: f2.x + 80, y: f2.y }]);
await sleep(40);
await touch("touchEnd", []);
await sleep(900);
const a2 = await pos();
ok(Math.hypot(a2.x - b2.x, a2.y - b2.y) < 1, "두 손가락이 닿은 탭은 이동 안 함");
// 7) 확대한 상태에서도 탭 위치가 맞고, 걸으면 화면이 캐릭터를 따라가요
for (let i = 0; i < 3; i++) await page.evaluate(() => document.querySelector('[aria-label="확대"]')?.click());
await sleep(200);
const zz = await zoom();
const b3 = await pos();
const t3 = await toClient(b3.x + 3 * 32, b3.y);
await tap(t3.x, t3.y);
await sleep(2200);
const a3 = await pos();
ok(zz.z > 1.2 && Math.hypot(a3.x - b3.x, a3.y - b3.y) > 20, "확대 상태에서도 탭 이동 동작 (배율 " + zz.z + ")");
const followed = await page.evaluate(() => {
  const stage = document.querySelector(".map-stage").getBoundingClientRect();
  const m = new DOMMatrix(getComputedStyle(document.querySelector('[data-testid="map-zoom"]')).transform);
  return { x: Math.round(m.e), y: Math.round(m.f), left: stage.left, top: stage.top, right: stage.right, bottom: stage.bottom };
});
const feet = await toClient(a3.x, a3.y);
const inside = feet.x > followed.left + 4 && feet.x < followed.right - 4 && feet.y > followed.top + 4 && feet.y < followed.bottom - 4;
ok(inside, "걸은 뒤에도 캐릭터가 화면 안 (" + Math.round(feet.x) + "," + Math.round(feet.y) + ")");
ok(followed.x !== zz.x || followed.y !== zz.y, "보이는 범위가 캐릭터를 따라 이동 (" + zz.x + "," + zz.y + " → " + followed.x + "," + followed.y + ")");
// 8) 마우스 클릭(데스크톱)은 그대로 누르는 즉시 움직임
await resetZoom();
const b4 = await pos();
const m4 = await toClient(b4.x - 3 * 32, b4.y);
await page.mouse.click(m4.x, m4.y);
await sleep(1800);
const a4 = await pos();
ok(Math.hypot(a4.x - b4.x, a4.y - b4.y) > 20, "마우스 클릭 이동 유지");
ok(errors.length === 0, "페이지 오류 없음 " + errors.slice(0, 2).join(" | "));
await browser.close();
console.log(fails ? fails + "개 실패" : "모두 통과");
process.exit(fails ? 1 : 0);
