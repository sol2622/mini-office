#!/usr/bin/env node
// 모바일 기준 폭별 스크린샷 + 레이아웃 검사(docs/mobile-layout.md). 사용: BASE=http://127.0.0.1:5173/ OUT=./shots node scripts/mobile-shots.mjs
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:5173/";
const OUT = process.env.OUT ?? "mobile-shots";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const VIEWPORTS = [
  { name: "360x800-portrait", w: 360, h: 800 },
  { name: "390x844-portrait", w: 390, h: 844 },
  { name: "430x932-portrait", w: 430, h: 932 },
  { name: "800x360-landscape", w: 800, h: 360 },
  { name: "844x390-landscape", w: 844, h: 390 },
  { name: "932x430-landscape", w: 932, h: 430 },
  { name: "768x1024-portrait", w: 768, h: 1024 },
];

let fails = 0;
const ok = (c, m) => {
  if (!c) fails++;
  console.log(c ? "ok  " : "FAIL", m);
};
const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const room = "mshots-" + Date.now().toString(36);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(BASE + "?room=" + room, { waitUntil: "domcontentloaded" });
await page.waitForSelector("#guest-name");
await page.type("#guest-name", "모바일");
await page.click(".guest-form button[type=submit]");
await page.waitForSelector(".preset-grid");
await (await page.$(".preset")).click();
await page.click('[data-testid="save-avatar"]');
await page.waitForFunction(() => window.__office?.me?.(), { timeout: 20000 });

const rect = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height, disp: cs.display, vis: cs.visibility }; }, sel);
const overlap = (a, b) => a && b && a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;

for (const v of VIEWPORTS) {
  const portrait = v.h > v.w;
  await page.setViewport({ width: v.w, height: v.h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(1200);
  const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok(!hscroll, v.name + ": 가로 스크롤 없음");
  const joy = await rect('[data-testid="joystick"]');
  const dock = await rect(".bottom-dock");
  const tab = await rect('[data-testid="tab-bar"]');
  const toggle = await rect('[data-testid="sheet-toggle"]');
  const canvas = await rect(".office-canvas");
  ok(joy && !overlap(joy, dock), v.name + ": 조이스틱이 행동 바와 겹치지 않음");
  ok(dock && dock.x >= 0 && dock.r <= v.w + 0.5 && dock.b <= v.h + 0.5, v.name + ": 행동 바가 화면 안");
  ok(canvas && canvas.x >= -0.5 && canvas.r <= v.w + 0.5 && canvas.h > 150, v.name + " 맵 " + Math.round(canvas?.w) + "x" + Math.round(canvas?.h));
  if (portrait) {
    ok(tab && tab.disp === "flex" && tab.b <= v.h + 0.5 && tab.y > canvas.b, v.name + ": 탭 바가 맵 아래");
    ok(!overlap(joy, tab) && !overlap(dock, tab), v.name + ": 조이스틱·행동 바가 탭 바와 겹치지 않음");
    ok(canvas.b <= dock.y + 1, v.name + ": 맵이 행동 바 위");
    const small = await page.evaluate(() => [...document.querySelectorAll(".tab-item, .dock-action, .dock-status, .dock-sound, .hotbar-slot")].filter((e) => getComputedStyle(e).display !== "none" && (e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5)).map((e) => e.className + ":" + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
    ok(small.length === 0, v.name + ": 탭·행동 버튼이 44px 이상 " + small.join(","));
  } else {
    ok(tab && tab.disp === "none", v.name + ": 가로에서는 탭 바 없음");
    ok(canvas.h >= v.h * 0.95, v.name + ": 맵이 전체 높이");
    ok(!overlap(dock, toggle) && !overlap(joy, toggle), v.name + ": 행동 바·조이스틱·패널 버튼이 서로 안 겹침");
  }
  await page.screenshot({ path: OUT + "/" + v.name + ".png" });
  // 패널 열기: 세로=탭 바의 타이머(바닥 시트), 가로=패널 버튼(옆 서랍)
  if (portrait) await page.tap('[data-testid="bottom-tab-timer"]');
  else await page.tap('[data-testid="sheet-toggle"]');
  await sleep(900);
  const side = await rect('[data-testid="side-panel"]');
  if (portrait) ok(side.vis === "visible" && side.b <= tab.y + 1 && side.y > 56, v.name + ": 패널이 탭 바 위 바닥 시트로 열림 (h=" + Math.round(side.h) + ")");
  else ok(side.vis === "visible" && side.r <= v.w + 1 && side.x > v.w * 0.4 && side.h >= v.h - 1, v.name + ": 패널이 오른쪽 옆 서랍으로 열림 (w=" + Math.round(side.w) + ")");
  await page.screenshot({ path: OUT + "/" + v.name + "-panel.png" });
  await page.tap('[data-testid="sheet-close"]');
  await sleep(400);
}
// 세로 채팅 탭
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await sleep(1500);
await page.tap('[data-testid="bottom-tab-chat"]');
await sleep(400);
await page.screenshot({ path: OUT + "/390x844-portrait-chat.png" });
ok(errors.length === 0, "페이지 오류 없음 " + errors.slice(0, 2).join(" | "));
await browser.close();
console.log(fails ? fails + "개 실패" : "모두 통과");
process.exit(fails ? 1 : 0);
