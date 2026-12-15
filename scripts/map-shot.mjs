import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
const BASE = process.env.BASE ?? "http://127.0.0.1:5173/";
const OUT = process.env.OUT ?? "/workspace/mini-office-shots/moyeo-map";
const Q = process.env.Q ?? "mid";
const TAG = process.env.TAG ?? "after";
const W = +(process.env.W ?? 1440), H = +(process.env.H ?? 900);
const TP = process.env.TELEPORT; // "x,y" tile
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGEERR", e.message));
await page.setViewport({ width: W, height: H, deviceScaleFactor: +(process.env.DPR ?? 1) });
await page.evaluateOnNewDocument((q) => localStorage.setItem("mini-office:quality:v1", q), Q);
await page.goto(BASE + "?room=shot-" + Date.now().toString(36), { waitUntil: "domcontentloaded" });
await page.waitForSelector("#guest-name");
await page.type("#guest-name", "진우");
await page.click(".guest-form button[type=submit]");
await page.waitForSelector(".preset-grid");
await (await page.$(".preset")).click();
await page.click('[data-testid="save-avatar"]');
await page.waitForFunction(() => window.__office?.me?.(), { timeout: 20000 });
await sleep(2500);
if (process.env.SIT) {
  const [sx, sy] = process.env.SIT.split(",").map(Number);
  await page.evaluate((x, y) => window.__office.scene.walkToTile(x, y), sx, sy);
  await sleep(+(process.env.SITWAIT ?? 6000));
}
const cv = await page.$(".office-canvas");
await cv.screenshot({ path: OUT + "/" + TAG + "-" + Q + "-" + W + (process.env.DPR ? "-x" + process.env.DPR : "") + ".png" });
console.log("saved");
await browser.close();
