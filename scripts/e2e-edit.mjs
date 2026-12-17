#!/usr/bin/env node
// 편집 모드(가구 배치) 검사: 고르기·옮기기·돌리기·지우기·추가·포탈 편집·저장(다시 들어와도, 빈 방 정리 뒤에도)·서버 검증·터치.
// 사용: npm run dev:test 를 띄운 뒤 BASE=http://127.0.0.1:5173 npm run test:edit
import puppeteer from "puppeteer-core";

const BASE = process.env.BASE ?? "http://127.0.0.1:5173/";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const ROOM = "edit-" + Date.now().toString(36);
const url = BASE + "?room=" + ROOM;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (cond, name, extra = "") => {
  if (!cond) fails++;
  console.log((cond ? "ok   " : "FAIL ") + name + (extra ? " " + extra : ""));
};

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });

async function join(name, opts = {}) {
  const ctx = await browser.createBrowserContext(); // 사람마다 따로(저장된 이름이 섞이지 않게)
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERR", name, e.message));
  page.on("dialog", (d) => d.accept());
  if (opts.mobile) await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
  else await page.setViewport({ width: 1280, height: 860 });
  await page.evaluateOnNewDocument(() => localStorage.setItem("mini-office:quality:v1", "low"));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#guest-name");
  await page.type("#guest-name", name);
  await page.click(".guest-form button[type=submit]");
  await page.waitForSelector(".preset-grid");
  await (await page.$(".preset")).click();
  await page.click('[data-testid="save-avatar"]');
  await page.waitForFunction(() => window.__office?.me?.(), { timeout: 20000 });
  await sleep(800);
  return page;
}
const layout = (p) => p.evaluate(() => window.__office.layout("office"));
const item = async (p, id) => (await layout(p)).find((o) => o.id === id);
const waitFor = async (fn, ms = 5000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn()) return true;
    await sleep(120);
  }
  return false;
};
/** 타일(가운데) 화면 좌표 */
async function tilePoint(p, tx, ty) {
  return p.evaluate((tx, ty) => {
    const cv = document.querySelector(".office-canvas");
    cv.scrollIntoView({ block: "center" });
    const r = cv.getBoundingClientRect();
    const t = window.__office.scene.floorToCanvas(tx * 32, ty * 32);
    return { x: r.left + t.x * r.width, y: r.top + t.y * r.height };
  }, tx, ty);
}

const A = await join("편집이");
const locked = !(await A.$('[data-testid="edit-toggle"]'));
if (locked) {
  ok(true, "확정된 배치에는 편집 버튼이 없음");
  await browser.close();
  console.log(fails ? "실패 " + fails + "건" : "편집 잠금 확인");
  process.exit(fails ? 1 : 0);
}
const B = await join("구경이");

// 편집 모드 켜기 + 고르기(맵 클릭)
await A.click('[data-testid="edit-toggle"]');
ok(!!(await A.$('[data-testid="edit-panel"]')), "편집 모드 켜면 도구 막대가 보임");
let pt = await tilePoint(A, 15.5, 5.7);
await A.mouse.click(pt.x, pt.y);
await sleep(300);
ok((await A.evaluate(() => window.__office.scene.getSelectedId())) === "plant-r", "화분을 클릭하면 골라짐", String(await A.evaluate(() => window.__office.scene.getSelectedId())));
ok((await A.$eval('[data-testid="edit-selected"]', (e) => e.textContent)).includes("화분"), "고른 가구 이름 표시");
// 빈 바닥 클릭 = 선택 해제, 편집 모드에서는 걸어가지 않음
const before = await A.evaluate(() => window.__office.pos());
pt = await tilePoint(A, 9.5, 10.5);
await A.mouse.click(pt.x, pt.y);
await sleep(600);
ok((await A.evaluate(() => window.__office.scene.getSelectedId())) === null, "빈 바닥을 누르면 선택 해제");
const after = await A.evaluate(() => window.__office.pos());
ok(Math.hypot(after.x - before.x, after.y - before.y) < 2, "편집 모드에서 맵을 눌러도 걸어가지 않음");

// 옮기기
await A.evaluate(() => window.__office.scene.selectFurniture("plant-r"));
await A.click('[data-testid="edit-move-S"]');
ok(await waitFor(async () => (await item(B, "plant-r"))?.y === 6), "옮기기(↙)가 다른 사람 화면에 반영");
ok((await A.evaluate(() => window.__office.scene.getSelectedId())) === "plant-r", "옮긴 뒤에도 선택 유지");
// 서버 검증: 방 밖·겹침·벽 장식·모르는 종류는 거절
await A.evaluate(() => window.__office.send({ t: "furn", mapId: "office", edit: { op: "move", id: "plant-r", x: 16, y: 6 } }));
await A.evaluate(() => window.__office.send({ t: "furn", mapId: "office", edit: { op: "move", id: "plant-r", x: 14, y: 2 } }));
await A.evaluate(() => window.__office.send({ t: "furn", mapId: "office", edit: { op: "move", id: "window1", x: 6, y: 3 } }));
await A.evaluate(() => window.__office.send({ t: "furn", mapId: "office", edit: { op: "add", kind: "hacker", x: 9, y: 9 } }));
await sleep(700);
const p6 = await item(B, "plant-r");
ok(p6.x === 15 && p6.y === 6, "방 밖·겹치는 이동은 서버가 거절");
ok((await item(B, "window1")).y === 0, "벽 장식(창문)은 편집할 수 없음");
ok(!(await layout(B)).some((o) => o.kind === "hacker"), "모르는 종류는 추가되지 않음");

// 돌리기(의자)
await A.evaluate(() => window.__office.scene.selectFurniture("desk0-s0"));
await A.click('[data-testid="edit-rotate"]');
ok(await waitFor(async () => (await item(B, "desk0-s0"))?.facing === "E"), "의자 돌리기(N→E) 반영");
// 지우기
await A.evaluate(() => window.__office.scene.selectFurniture("plant-r"));
await A.click('[data-testid="edit-delete"]');
ok(await waitFor(async () => !(await item(B, "plant-r"))), "지우기 반영");
ok((await A.evaluate(() => window.__office.scene.getSelectedId())) === null, "지운 뒤 선택 해제");
// 추가
const n0 = (await layout(B)).length;
await A.click('[data-testid="edit-add"]');
await A.waitForSelector('[data-testid="edit-palette"]');
await A.click('[data-testid="edit-add-plant"]');
ok(await waitFor(async () => (await layout(B)).length === n0 + 1), "추가(화분) 반영");
const newId = await A.evaluate(() => window.__office.scene.getSelectedId());
ok(!!newId && (await item(B, newId))?.kind === "plant", "추가한 가구가 바로 골라짐", String(newId));

// 포탈 편집: 옮기기·돌리기, 마지막 포탈은 못 지움
await A.evaluate(() => window.__office.scene.selectFurniture("portal-plaza"));
ok((await A.$eval('[data-testid="edit-selected"]', (e) => e.textContent)).includes("포탈"), "포탈도 고를 수 있음");
await A.click('[data-testid="edit-move-N"]');
ok(await waitFor(async () => (await item(B, "portal-plaza"))?.y === 12), "포탈 옮기기 반영");
await A.click('[data-testid="edit-rotate"]');
ok(await waitFor(async () => (await item(B, "portal-plaza"))?.h === 2), "포탈 돌리기(2x1→1x2) 반영");
await A.click('[data-testid="edit-delete"]');
await sleep(600);
ok(!!(await item(B, "portal-plaza")), "마지막 포탈은 지워지지 않음");
// 옮긴 포탈로 실제로 광장에 갈 수 있는지(B가 포탈 위로 걸어감)
const portal = await item(B, "portal-plaza");
await B.evaluate((x, y) => window.__office.scene.walkToTile(x, y), portal.x, portal.y);
ok(await waitFor(async () => (await B.evaluate(() => window.__office.scene.getMapId())) === "plaza", 15000), "옮긴 포탈로 광장에 감");

// 저장: 새로 들어온 사람도 같은 배치
const expected = JSON.stringify((await layout(A)).map((o) => [o.id, o.x, o.y, o.w, o.h, o.facing ?? ""]));
const C = await join("새손님");
const got = JSON.stringify((await C.evaluate(() => window.__office.layout("office"))).map((o) => [o.id, o.x, o.y, o.w, o.h, o.facing ?? ""]));
ok(got === expected, "새로 들어온 사람도 편집된 배치를 받음");

// 터치(모바일): 탭으로 켜기·고르기·옮기기, 버튼 44px 이상
const M = await join("폰손님", { mobile: true });
await M.tap('[data-testid="edit-toggle"]');
await M.waitForSelector('[data-testid="edit-panel"]');
const small = await M.$$eval('[data-testid="edit-panel"] button, [data-testid="edit-toggle"]', (els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length);
ok(small === 0, "편집 버튼은 모두 44px 이상", "작은 버튼 " + small + "개");
const cs = await item(M, "cafe-sign");
pt = await tilePoint(M, cs.x + 0.5, cs.y + 0.6);
await M.touchscreen.tap(pt.x, pt.y);
await sleep(400);
ok((await M.evaluate(() => window.__office.scene.getSelectedId())) === "cafe-sign", "탭으로 가구 고르기", String(await M.evaluate(() => window.__office.scene.getSelectedId())));
await M.tap('[data-testid="edit-move-E"]');
ok(await waitFor(async () => (await item(A, "cafe-sign"))?.x === cs.x + 1), "탭으로 옮기기 반영");

// 빈 방 정리 뒤에도 남아 있는지(dev:test 의 EMPTY_ROOM_TTL_MS=4000)
const keep = JSON.stringify((await layout(A)).map((o) => [o.id, o.x, o.y]));
for (const p of [A, B, C, M]) await p.close();
await sleep(7000);
const D = await join("다음날");
const kept = JSON.stringify((await D.evaluate(() => window.__office.layout("office"))).map((o) => [o.id, o.x, o.y]));
ok(kept === keep, "빈 방 정리 뒤 다음 방문에도 배치가 남아 있음");

// 처음 배치로 되돌리기
await D.click('[data-testid="edit-toggle"]');
await D.click('[data-testid="edit-add"]');
await D.waitForSelector('[data-testid="edit-reset"]');
await D.click('[data-testid="edit-reset"]');
ok(await waitFor(async () => (await item(D, "plant-r"))?.y === 5 && (await item(D, "portal-plaza"))?.y === 13), "처음 배치로 되돌리기");

await browser.close();
console.log(fails ? "실패 " + fails + "건" : "편집 모드 검사 통과");
process.exit(fails ? 1 : 0);
