import { defineConfig } from "@playwright/test";

/**
 * 화면 회귀 테스트(docs/visual-regression.md). `npm run test:visual`
 * - 개발 서버(wrangler dev :8787 + vite :5173)를 테스트가 직접 띄워요. 외부 네트워크는 안 써요.
 * - 기준 이미지는 tests/visual/__screenshots__ 에 있고, 플랫폼 이름 없이 저장해요(CI 컨테이너 = 기준 생성 환경).
 */
const OFFICE_VARS = "JOIN_TIMEOUT_MS:2500,EMPTY_ROOM_TTL_MS:4000,BOARD_TTL_MS:45000";
const vars = OFFICE_VARS.split(",").flatMap((v) => ["--var", v]).join(" ");

export default defineConfig({
  testDir: "tests/visual",
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}{ext}",
  outputDir: "test-results/visual",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 150_000,
  forbidOnly: !!process.env.CI,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  expect: {
    timeout: 60_000, // 소프트웨어 렌더러(SwiftShader)가 느린 PC·CI(vCPU 2개)에서 스크린샷이 안정되기까지 여유를 둬요
    toHaveScreenshot: {
      // 같은 컨테이너에서는 거의 0이에요. 다른 PC(글꼴·GPU 소프트웨어 렌더러가 다름)에서는 글자 가장자리 몇 픽셀이 달라질 수 있어서 여유를 둬요.
      maxDiffPixelRatio: 0.005,
      threshold: 0.08,
      animations: "disabled",
      caret: "hide",
      scale: "css",
    },
  },
  use: {
    baseURL: "http://127.0.0.1:5173",
    colorScheme: "light",
    reducedMotion: "reduce",
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    trace: "off",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium", launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } } }],
  webServer: [
    {
      command: "node -e \"require('node:fs').mkdirSync('dist',{recursive:true})\" && npx wrangler dev --port 8787 --ip 127.0.0.1 " + vars,
      port: 8787,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { WRANGLER_SEND_METRICS: "false", CI: "1" },
    },
    {
      command: "npx vite --host 127.0.0.1 --port 5173 --strictPort",
      port: 5173,
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
