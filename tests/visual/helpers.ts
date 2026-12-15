import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";

const font = (file: string) => readFileSync(fileURLToPath(new URL("./fonts/" + file, import.meta.url))).toString("base64");

/** 기준 화면(docs/mobile-layout.md). mobile = 터치 기기 흉내. */
export const SIZES = [
  { name: "360x800-portrait", w: 360, h: 800, mobile: true },
  { name: "390x844-portrait", w: 390, h: 844, mobile: true },
  { name: "430x932-portrait", w: 430, h: 932, mobile: true },
  { name: "780x360-landscape", w: 780, h: 360, mobile: true },
  { name: "800x360-landscape", w: 800, h: 360, mobile: true },
  { name: "844x390-landscape", w: 844, h: 390, mobile: true },
  { name: "932x430-landscape", w: 932, h: 430, mobile: true },
  { name: "768x1024-portrait", w: 768, h: 1024, mobile: true },
  { name: "1440x900-desktop", w: 1440, h: 900, mobile: false },
] as const;

/**
 * 모든 페이지가 열리기 전에 넣는 스크립트: 글꼴(저장소에 넣은 Gothic A1 부분 글꼴)을 `Malgun Gothic` 이름으로 등록하고,
 * 그래픽 품질을 '중'으로 고정하고, 애니메이션·전환·커서를 끄고, 토스트를 숨겨요.
 */
function initScript(args: { regular: string; bold: string }) {
  localStorage.setItem("mini-office:quality:v1", "mid");
  const style = document.createElement("style");
  style.textContent =
    '@font-face{font-family:"Malgun Gothic";font-weight:100 599;src:url(data:font/woff;base64,' + args.regular + ') format("woff")}' +
    '@font-face{font-family:"Malgun Gothic";font-weight:600 900;src:url(data:font/woff;base64,' + args.bold + ') format("woff")}' +
    "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}" +
    ".toast{visibility:hidden!important}";
  document.documentElement.appendChild(style);
  void document.fonts.load('400 12px "Malgun Gothic"');
  void document.fonts.load('700 12px "Malgun Gothic"');
}

/** 고정 이름·고정 미니미·고정 방으로 입장하고, 캐릭터를 늘 같은 자리·같은 방향에 세운 뒤 장면을 멈춰요. */
export async function openOffice(page: Page, room: string) {
  await page.clock.setFixedTime(new Date("2026-12-15T10:00:00+09:00"));
  await page.addInitScript(initScript, { regular: font("GothicA1-regular.woff"), bold: font("GothicA1-bold.woff") });
  await page.goto("/?room=" + room);
  await page.locator("#guest-name").fill("고정");
  await page.locator(".guest-form button[type=submit]").click();
  await page.locator(".preset-grid").waitFor();
  await page.locator(".preset").first().click(); // 첫 번째 기본 미니미
  await page.locator('[data-testid="save-avatar"]').click();
  await page.waitForFunction(() => (window as any).__office?.me?.(), undefined, { timeout: 30_000 });

  // 서버가 시작 위치를 무작위로 골라서, 첫 시작점까지 걸어가 가운데 같은 방향으로 한 칸 더 걸어요(항상 같은 자리·오른쪽 방향).
  const plan = await page.evaluate(async () => {
    const m: any = await import(/* @vite-ignore */ "/src/shared/" + "map.ts");
    const T = m.TILE as number;
    const [sx, sy] = m.SPAWN_POINTS[0] as [number, number];
    const tx = Math.floor(sx / T);
    const ty = Math.floor(sy / T);
    for (const d of [2, 3, 1]) if (!m.tileBlocked(tx - d, ty) && !m.tileBlocked(tx - 1, ty)) return { ax: tx - d, ay: ty, bx: tx, by: ty, cx: sx, cy: sy };
    throw new Error("가까운 빈 칸이 없어요");
  });
  const walk = async (tx: number, ty: number, px?: number, py?: number) => {
    await page.evaluate(([x, y]) => (window as any).__office.scene.walkToTile(x, y), [tx, ty]);
    await expect
      .poll(
        async () => {
          const p = await page.evaluate(() => (window as any).__office.pos());
          if (!p || p.moving) return false;
          return px === undefined ? true : Math.hypot(p.x - px, p.y - py!) < 3;
        },
        { timeout: 20_000, intervals: [200] },
      )
      .toBe(true);
  };
  await walk(plan.ax, plan.ay);
  await walk(plan.bx, plan.by, plan.cx, plan.cy);

  // 걸어오는 길에 의자 칸에서 잠깐 멈추면 자동으로 '집중 중'이 돼서 화면마다 상태가 달라질 수 있어요.
  // 늘 같은 상태(대화 가능)로 맞춰요: 안 바뀌면 서버의 상태 변경 간격이 지난 뒤 다시 보내요.
  await expect
    .poll(
      async () => {
        const st = await page.evaluate(() => {
          const o = (window as any).__office;
          return o.scene.avatars.get(o.me())?.badgeStatus as string | undefined;
        });
        if (st === "chat") return true;
        await page.evaluate(() => (window as any).__office.send({ t: "status", status: "chat" }));
        return false;
      },
      { timeout: 20_000, intervals: [900] },
    )
    .toBe(true);
}

/** 폰트가 다 올라오고 그림이 한 번 그려진 뒤에 장면(Pixi 티커)을 멈춰서 프레임이 더 안 바뀌게 해요. */
export async function freeze(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            (window as any).__office.scene.app.ticker.stop();
            done();
          }),
        );
      }),
  );
  await page.waitForTimeout(150);
}

/** 매번 달라질 수 있는 영역(토스트, 시각, 타이머 숫자)은 가려요. 날짜는 시계를 2026-12-15로 고정해서 가리지 않아요. */
export const dynamicMasks = (page: Page) => [page.locator(".toast"), page.locator("time"), page.locator('[data-testid="pomo-time"]')];
