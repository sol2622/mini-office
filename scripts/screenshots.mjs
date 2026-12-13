#!/usr/bin/env node
import puppeteer from "puppeteer-core";
import { fileURLToPath } from "url";
import path from "path";

const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";

const BASE_URL = "http://127.0.0.1:8787";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function takeScreenshots() {
  const browser = await puppeteer.launch({ 
    headless: true,
    executablePath: CHROME,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 900 });

  // 로그인
  console.log("Navigating to", BASE_URL);
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await sleep(2000);
  
  // 디버깅용 스크린샷
  await page.screenshot({ path: "/opt/cursor/artifacts/debug-login.png" });
  console.log("Login page screenshot saved");
  
  await page.waitForSelector('#guest-name', { timeout: 10000 });
  await page.type('#guest-name', "테스트유저");
  await page.click('button[type="submit"]');
  
  // 아바타 편집기 대기
  await sleep(2000);
  
  // 입장 버튼 클릭
  await page.waitForSelector('[data-testid="save-avatar"]', { timeout: 5000 });
  await page.click('[data-testid="save-avatar"]');
  console.log("Clicked save avatar button");
  
  // 게임 캔버스 대기
  await page.waitForSelector("canvas", { timeout: 15000 });
  console.log("Game loaded");
  
  // 게임 로드 대기
  await sleep(3000);

  // 품질별 스크린샷
  const qualities = ["low", "mid", "high"];
  for (const q of qualities) {
    console.log(`Taking screenshot for ${q} quality...`);
    
    // 품질 변경
    await page.evaluate((quality) => {
      window.__office?.scene?.setQuality(quality);
    }, q);
    
    // 렌더링 완료 대기 (high는 텍스처 로딩 시간 필요)
    if (q === "high") {
      // 텍스처 로딩 상태 확인
      const isLoading = await page.evaluate(() => {
        const scene = window.__office?.scene;
        if (!scene) return "no scene";
        const quality = scene.getQuality();
        return `scene at ${quality}`;
      });
      console.log(`High quality status: ${isLoading}`);
      await sleep(5000); // 텍스처 로딩에 충분한 시간
    } else {
      await sleep(1500);
    }
    
    // 스크린샷
    await page.screenshot({
      path: `/opt/cursor/artifacts/quality-${q}.png`,
      fullPage: false,
    });
    
    console.log(`Saved quality-${q}.png`);
  }

  await browser.close();
  console.log("Done!");
}

takeScreenshots().catch((e) => {
  console.error(e);
  process.exit(1);
});
