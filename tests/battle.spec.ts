import { expect, test, type Page } from "@playwright/test";
async function start(page: Page, mode = "two", tc = "3+2") {
  await page.goto("./");
  await page.locator('[data-go="' + mode + '"]').click();
  await page.locator(".lab-time select").selectOption(tc);
  await page.locator("#mBtns .primary").click();
}
async function move(page: Page, from: string, to: string) {
  for (const square of [from, to])
    await page.locator('[data-sq="' + square + '"]').click();
}
test("la portada, el menú y el tutor comparten los 25 sets", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.locator("#homeSets option")).toHaveCount(25);
  await page.locator("#homeSets").selectOption("pixel");
  await expect(page.locator(".lab-picker img").first()).toHaveAttribute(
    "src",
    "./pieces/pixel/wN.svg",
  );
  await page.locator("[data-go=tutor]").click();
  await expect(page.locator("[data-square=e2] img")).toHaveAttribute(
    "src",
    "./pieces/pixel/wP.svg",
  );
  await page.locator(".home-link").click();
  await expect(page.locator("#homeSets")).toHaveValue("pixel");
  await page.locator("[data-go=two]").click();
  await page.locator("#mBtns .primary").click();
  if (await page.locator("#menuBtn").isVisible())
    await page.locator("#menuBtn").click();
  await page.locator("#pset").selectOption("fantasy");
  await expect(page.locator("[data-sq=e2] img")).toHaveAttribute(
    "src",
    "./pieces/fantasy/wP.svg",
  );
});
test("el tutor explica la posición y se cargan los sonidos de BattleChess", async ({
  page,
}) => {
  await start(page);
  await move(page, "e2", "e4");
  await expect(page.locator("#hLabel")).toContainText("e4");
  await expect(page.locator(".fly")).toHaveCount(0);
  await page.locator("#mentorBtn").click();
  await expect(page.locator("#mText")).toContainText("Moviste el peón");
  await expect(page.locator("#mText")).toContainText("e2 → e4");
  await expect(page.locator(".lab-time")).toHaveCount(0);
  await expect(page.locator(".sq2")).toHaveCount(64);
  for (const sound of [
    "come",
    "check",
    "short_in_time",
    "win",
    "lose",
    "prompt",
    "deny",
    "castle",
    "move_w",
    "move_b",
  ]) {
    const r = await page.request.get("./sounds/" + sound + ".mp3");
    expect(r.ok()).toBeTruthy();
  }
});
test("el reloj suma incremento y adjudica la partida al agotar el tiempo", async ({
  page,
}) => {
  await page.clock.install();
  await start(page);
  await move(page, "e2", "e4");
  await expect(page.locator(".fly")).toHaveCount(0);
  await expect(page.locator(".pbar:not(.turn) .clock")).toHaveText(
    /3:0[0-2]|2:5[6-9]/,
  );
  await page.clock.fastForward(185000);
  await expect(page.locator("#mText")).toContainText("por tiempo");
});
test("la CPU contesta y se puede revisar la jugada en 2D", async ({ page }) => {
  await page.goto("./");
  await page.locator("[data-go=cpu]").click();
  await page.locator("[data-c=w]").click();
  await page.locator("#mBtns .primary").click();
  await move(page, "e2", "e4");
  await expect(page.locator("#hLabel")).toContainText("2/2", {
    timeout: 15000,
  });
  await expect(page.locator(".fly")).toHaveCount(0);
  await page.locator("#hPrev").click();
  await expect(page.locator("#hLabel")).toContainText("1/2");
});
test("online presenta el acceso con Google y rechaza códigos ajenos", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.locator("[data-go=login]")).toBeVisible();
  await page.goto("./#abcdef");
  await page.reload();
  await expect(page.locator("#mTitle")).toHaveText("Enlace incorrecto");
});
