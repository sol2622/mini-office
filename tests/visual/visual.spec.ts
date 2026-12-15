import { expect, test } from "@playwright/test";
import { SIZES, dynamicMasks, freeze, openOffice } from "./helpers";

// docs/mobile-layout.md 의 기준 화면마다 '작업실 메인'과 '패널/시트가 열린 상태' 스크린샷을 비교해요.
for (const s of SIZES) {
  test.describe(s.name, () => {
    test.use({ viewport: { width: s.w, height: s.h }, isMobile: s.mobile, hasTouch: s.mobile, deviceScaleFactor: 1 });

    test("메인 화면", async ({ page }) => {
      await openOffice(page, "vr-" + s.name + "-main");
      await freeze(page);
      await expect(page).toHaveScreenshot(s.name + "-main.png", { mask: dynamicMasks(page) });
    });

    test("패널/시트 열림", async ({ page }) => {
      await openOffice(page, "vr-" + s.name + "-panel");
      const portrait = s.h > s.w;
      if (!s.mobile) {
        // 데스크톱은 패널이 늘 보여서, 다른 페이지(할 일)를 연 상태를 비교해요.
        await page.locator(".main-nav .nav-item", { hasText: "할 일" }).first().click();
      } else if (portrait) {
        await page.locator('[data-testid="bottom-tab-timer"]').click();
      } else {
        await page.locator('[data-testid="sheet-toggle"]').click();
      }
      await freeze(page);
      await expect(page).toHaveScreenshot(s.name + "-panel.png", { mask: dynamicMasks(page) });
    });
  });
}
