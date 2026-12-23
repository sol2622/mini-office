#!/usr/bin/env node
// 관리자 모드(멤버 삭제·강퇴) 검사: 켜기/끄기, 꺼져 있으면 버튼 숨김, 강퇴하면 연결 끊김, 삭제하면 명단에서 빠지고 연결 끊김,
// 자기 자신 삭제·강퇴 막힘, 모바일에서 꽃 표시 탭. 사용: npm run dev 를 띄운 뒤 npm run test:admin
import puppeteer from "puppeteer-core";

const BASE = process.env.BASE ?? "http://127.0.0.1:5173/";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const ROOM = "admin-" + Date.now().toString(36);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (cond, name, extra = "") => {
  if (!cond) fails++;
  console.log((cond ? "ok   " : "FAIL ") + name + (extra ? " " + extra : ""));
};
const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });

async function join(name, opts = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERR", name, e.message));
  page.on("dialog", (d) => d.accept());
  if (opts.mobile) await page.emulate({ viewport: { width: opts.w, height: opts.h, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
  else await page.setViewport({ width: 1440, height: 1000 });
  await page.goto(BASE + "?room=" + ROOM, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#guest-name");
  await page.type("#guest-name", name);
  await page.click(".guest-form button[type=submit]");
  await page.waitForSelector(".preset-grid");
  await (await page.$(".preset")).click();
  await page.click('[data-testid="save-avatar"]');
  await page.waitForFunction(() => window.__office?.me?.(), { timeout: 20000 });
  await sleep(900);
  return page;
}
const waitFor = async (fn, ms = 6000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn()) return true;
    await sleep(120);
  }
  return false;
};
const names = (p, sel) => p.$$eval(sel, (els) => els.map((e) => e.textContent.trim()));
const panelNames = (p) => names(p, '[data-testid="user-list"] .uname');
const online = (p) => p.evaluate(() => !!window.__office.me());
const adminButtons = (p) => p.$$eval('[data-testid="member-delete"], [data-testid="member-kick"]', (els) => els.length);
const panelButtons = (p) => p.$$eval('[data-testid="user-list"] [data-testid="member-delete"], [data-testid="user-list"] [data-testid="member-kick"]', (els) => els.length);
// 연결이 끊기면 위쪽 연결 표시가 바뀌어요(me()는 끊긴 뒤에도 남아요).
const connected = (p) => p.$eval(".connection-pill", (e) => e.textContent.includes("연결됨")).catch(() => false);
const opens = (p) => p.evaluate(() => window.__office?.conn?.().opens ?? -1);
const pressed = (p) => p.$eval('[data-testid="admin-toggle"]', (e) => e.getAttribute("aria-pressed"));
/** 멤버 목록 안에서 이름이 name 인 줄의 버튼 */
async function clickAction(p, scope, name, action) {
  const handle = await p.evaluateHandle((scope, name, action) => {
    const root = document.querySelector(scope);
    const rows = [...root.querySelectorAll(scope.includes("user-list") ? "li" : ".member-card")];
    const row = rows.find((r) => (r.querySelector(scope.includes("user-list") ? ".uname" : "strong")?.textContent ?? "").trim().startsWith(name));
    return row?.querySelector('[data-testid="member-' + action + '"]') ?? null;
  }, scope, name, action);
  const el = handle.asElement();
  if (!el) throw new Error("button not found " + name + " " + action);
  await el.click();
}

const A = await join("관리자");
const B = await join("멤버비");
const C = await join("멤버씨");
await sleep(800);

// 꺼져 있으면 버튼 없음
ok((await pressed(A)) === "false", "처음엔 관리자 모드 꺼짐");
ok((await adminButtons(A)) === 0, "관리자 모드가 꺼져 있으면 삭제·강퇴 버튼이 없음");
// 켜기/끄기
await A.click('[data-testid="admin-toggle"]');
await sleep(300);
ok((await pressed(A)) === "true", "꽃 표시를 누르면 관리자 모드 켜짐");
ok((await panelButtons(A)) === 4, "켜면 오른쪽 멤버 목록에 다른 멤버마다 삭제·강퇴(2명 x 2)", String(await panelButtons(A)));
const selfRow = await A.$$eval('[data-testid="user-list"] li', (els) => els.filter((li) => li.textContent.includes("(나)")).map((li) => li.querySelectorAll('[data-testid="member-delete"],[data-testid="member-kick"]').length));
ok(selfRow.length === 1 && selfRow[0] === 0, "내 줄에는 삭제·강퇴 버튼이 없음");
await A.click('[data-testid="admin-toggle"]');
await sleep(300);
ok((await pressed(A)) === "false" && (await adminButtons(A)) === 0, "다시 누르면 꺼지고 버튼이 사라짐");
await A.click('[data-testid="admin-toggle"]');
await sleep(300);

// 멤버 페이지에서도
await A.evaluate(() => [...document.querySelectorAll(".top-tab")].find((b) => b.textContent.includes("멤버"))?.click());
await sleep(400);
ok((await A.$$eval('.members-grid [data-testid="member-delete"]', (e) => e.length)) === 2, "멤버 페이지에도 관리자 모드일 때 삭제·강퇴가 보임");
await A.evaluate(() => [...document.querySelectorAll(".top-tab")].find((b) => b.textContent.includes("작업실"))?.click());
await sleep(400);

// 자기 자신은 서버도 막음
const myName = "관리자";
await A.evaluate((n) => window.__office.send({ t: "kick", name: n }), myName);
await A.evaluate((n) => window.__office.send({ t: "member_delete", name: n }), myName);
await sleep(800);
ok(await connected(A), "자기 자신 강퇴·삭제는 서버가 막고 연결이 유지됨");
ok((await panelNames(B)).some((n) => n.startsWith("관리자")), "자기 삭제 뒤에도 명단에 남아 있음");

// 강퇴: 멤버비
await clickAction(A, '[data-testid="user-list"]', "멤버비", "kick");
const bOpens = await opens(B);
ok(await waitFor(async () => !(await connected(B))), "강퇴하면 멤버비의 연결이 끊김");
ok(await waitFor(() => B.$('[data-testid="fatal"]').then(Boolean)), "강퇴된 사람에게 안내가 보임");
await sleep(2500);
ok(!(await connected(B)) && (await opens(B)) === bOpens, "강퇴된 사람은 자동으로 다시 붙지 않음", String(bOpens) + "->" + String(await opens(B)));
ok((await panelNames(A)).some((n) => n.startsWith("멤버비")), "강퇴만 하면 명단에는 남아 있음(오프라인)");

// 삭제: 멤버씨(접속 중)
await clickAction(A, '[data-testid="user-list"]', "멤버씨", "delete");
ok(await waitFor(async () => !(await connected(C))), "삭제하면 접속 중인 멤버씨의 연결이 끊김");
ok(await waitFor(async () => !(await panelNames(A)).some((n) => n.startsWith("멤버씨"))), "삭제하면 멤버 목록에서 사라짐", JSON.stringify(await panelNames(A)));
// 삭제: 오프라인인 멤버비(명단에만 있음)
await clickAction(A, '[data-testid="user-list"]', "멤버비", "delete");
ok(await waitFor(async () => !(await panelNames(A)).some((n) => n.startsWith("멤버비"))), "오프라인 멤버도 삭제하면 목록에서 사라짐", JSON.stringify(await panelNames(A)));

// 다시 들어온 사람도 삭제된 명단을 받음(저장된 roster)
const D = await join("새손님");
const dn = await panelNames(D);
ok(!dn.some((n) => n.startsWith("멤버씨")) && !dn.some((n) => n.startsWith("멤버비")) && dn.some((n) => n.startsWith("관리자")), "다시 들어와도 삭제된 멤버는 명단에 없음", JSON.stringify(dn));
// 삭제된 사람이 다시 들어오면 새 멤버로 다시 등록됨(차단이 아님)
const C2 = await join("멤버씨");
ok((await panelNames(D).then(async () => waitFor(async () => (await panelNames(D)).some((n) => n.startsWith("멤버씨"))))), "삭제된 사람이 다시 들어오면 명단에 다시 올라감");

// 모바일 탭
for (const vp of [{ w: 390, h: 844 }, { w: 360, h: 800 }, { w: 844, h: 390 }]) {
  const M = await join("폰" + vp.w, { ...vp, mobile: true });
  const box = await M.$eval('[data-testid="admin-toggle"]', (e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const hit = await M.evaluate((x, y) => { const el = document.elementFromPoint(x, y); return !!el && !!el.closest('[data-testid="admin-toggle"]'); }, box.x, box.y);
  ok(box.w >= 44 && box.h >= 44 && hit, "모바일 " + vp.w + "x" + vp.h + ": 꽃 표시가 보이고 44px 이상이며 다른 것에 가리지 않음", JSON.stringify(box));
  await M.touchscreen.tap(box.x, box.y);
  await sleep(400);
  ok((await pressed(M)) === "true", "모바일 " + vp.w + "x" + vp.h + ": 탭하면 관리자 모드 켜짐");
  await M.touchscreen.tap(box.x, box.y);
  await sleep(400);
  ok((await pressed(M)) === "false", "모바일 " + vp.w + "x" + vp.h + ": 다시 탭하면 꺼짐");
  await M.close();
}

await browser.close();
console.log(fails ? "실패 " + fails + "건" : "관리자 모드 검사 통과");
process.exit(fails ? 1 : 0);
