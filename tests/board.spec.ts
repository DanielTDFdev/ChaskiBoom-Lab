import { test, expect } from "@playwright/test";

test("las casillas conservan su tamaño al seleccionar y arrastrar", async ({
  page,
  hasTouch,
}) => {
  await page.goto("./?academia");
  const pawn = page.locator('[data-square="e2"]');
  await pawn.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const geometry = () =>
    page.locator(".cell").evaluateAll((cells) =>
      cells.map((cell) => {
        const { x, y, width, height } = cell.getBoundingClientRect();
        return [x, y, width, height];
      }),
    );
  const initial = await geometry();
  expect(initial).toHaveLength(64);
  if (hasTouch) await pawn.tap();
  else await pawn.click();
  await expect(page.locator(".cell i")).toHaveCount(2);
  expect(await geometry()).toEqual(initial);
  const rect = (await pawn.boundingBox())!;
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 2 * rect.height, { steps: 6 });
  expect(await geometry()).toEqual(initial);
  await page.mouse.up();
  await expect(page.locator(".row button").first()).toHaveText("e4");
});

test("el indicador de captura no deforma la fila en el tema claro", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("chaskiboom-lab:1:light", "true");
    localStorage.setItem(
      "chaskiboom-lab:1:game",
      JSON.stringify({
        moves: ["e2e4", "d7d5"],
        color: "w",
        level: 0,
        assist: true,
        date: 1,
      }),
    );
  });
  await page.goto("./?academia");
  const target = page.locator('[data-square="d5"]');
  await target.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const before = await target.boundingBox();
  await page.locator('[data-square="e4"]').click();
  await expect(target.locator(".ring")).toBeVisible();
  expect(await target.boundingBox()).toEqual(before);
  await target.click();
  await expect(
    page.locator(".row").nth(1).locator("button").first(),
  ).toHaveText("exd5");
});
