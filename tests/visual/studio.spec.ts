import { expect, test } from "@playwright/test";

test("/test 픽셀 맵·캐릭터·착석·커피", async ({ page }) => {
  await page.goto("/test/");
  await page.locator("#guest-name").fill("스튜디오" + Date.now().toString(36).slice(-5));
  await page.locator(".guest-form button[type=submit]").click();

  const picker = page.getByRole("region", { name: "캐릭터 꾸미기" });
  await expect(picker.getByRole("radiogroup", { name: "캐릭터 기본형" }).getByRole("radio")).toHaveCount(2);
  await expect(picker.getByRole("radiogroup", { name: "헤어" }).getByRole("radio")).toHaveCount(4);
  await expect(picker.getByRole("radiogroup", { name: "의상" }).getByRole("radio")).toHaveCount(4);
  await expect(picker.getByRole("radiogroup", { name: "신발" }).getByRole("radio")).toHaveCount(3);
  await picker.getByRole("radiogroup", { name: "캐릭터 기본형" }).getByRole("radio", { name: "여자" }).click();
  await picker.getByRole("radiogroup", { name: "헤어" }).getByRole("radio", { name: "포니테일" }).click();
  await picker.getByRole("radiogroup", { name: "의상" }).getByRole("radio", { name: "민트 카디건" }).click();
  await picker.getByRole("radiogroup", { name: "신발" }).getByRole("radio", { name: "카멜 부츠" }).click();
  await page.locator('[data-testid="save-avatar"]').click();
  await page.waitForFunction(() => (window as any).__office?.me?.(), undefined, { timeout: 30_000 });

  const current = await page.evaluate(() => {
    const api = (window as any).__office;
    return {
      count: api.layout().length,
      seats: api.layout().filter((item: any) => item.seat).length,
      studioId: JSON.parse(api.scene.avatars.get(api.me()).avatarKey).studioId,
    };
  });
  expect(current).toEqual({ count: 118, seats: 25, studioId: "f-h2-c2-s2" });
  await expect.poll(() => page.evaluate(() => {
    const api = (window as any).__office;
    return api.scene.avatars.get(api.me())?.sheet.width;
  }), { timeout: 15_000 }).toBe(448);

  // 실제 화면의 좌석 중심을 클릭하고 서버와 공유하는 월드 타일까지 이동합니다.
  const seatPoint = await page.evaluate(() => {
    const rect = (window as any).__office.scene.app.canvas.getBoundingClientRect();
    return { x: rect.x + (739 * 0.625) / (window as any).__office.scene.app.screen.width * rect.width,
      y: rect.y + (706 * 0.625 - 8) / (window as any).__office.scene.app.screen.height * rect.height };
  });
  await page.mouse.click(seatPoint.x, seatPoint.y);
  await expect.poll(() => page.evaluate(() => {
    const api = (window as any).__office, p = api.pos();
    const actor = api.scene.avatars.get(api.me());
    return p && Math.floor(p.x / 32) === 10 && Math.floor(p.y / 32) === 11 && actor?.sprite.texture.frame.x === 336;
  }), { timeout: 30_000, intervals: [250] }).toBe(true);

  const coffeePoint = await page.evaluate(() => {
    const scene = (window as any).__office.scene, sprite = scene.coffeeSprite;
    const rect = scene.app.canvas.getBoundingClientRect();
    return { x: rect.x + (sprite.x + sprite.width / 2) / scene.app.screen.width * rect.width,
      y: rect.y + (sprite.y + sprite.height / 2) / scene.app.screen.height * rect.height };
  });
  await page.mouse.click(coffeePoint.x, coffeePoint.y);
  await expect.poll(() => page.evaluate(() => {
    const api = (window as any).__office;
    return api.scene.avatars.get(api.me())?.held;
  }), { timeout: 30_000, intervals: [250] }).toBe("americano");
});
