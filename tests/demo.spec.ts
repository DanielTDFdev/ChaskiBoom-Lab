import { test, expect, type Page } from "@playwright/test";
const help = (page: Page) =>
  page.getByRole("button", { name: "¿Qué harías vos?", exact: true });
const position = (page: Page) =>
  page
    .locator(".board .cell")
    .evaluateAll((cells) =>
      cells.map((cell) => cell.getAttribute("aria-label")),
    );
test("una sola ayuda muestra la secuencia en el tablero y restaura la partida", async ({
  page,
}) => {
  test.setTimeout(50000);
  await page.goto("./?academia");
  await page.waitForFunction(
    () => localStorage.getItem("chaskiboom-lab:1:game") !== null,
  );
  const initial = await position(page);
  const saved = () =>
    page.evaluate(() => localStorage.getItem("chaskiboom-lab:1:game"));
  const before = await saved();
  await expect(
    page.getByText(
      /Dame una pista|Probar jugadas|Mejor jugada|Preguntale al mentor/,
    ),
  ).toHaveCount(0);
  await help(page).click();
  await expect(page.locator("[data-demo=focus] .selected .piece")).toBeVisible({
    timeout: 15000,
  });
  const discuss = page.getByRole("button", {
    name: "¿Y si el rival juega otra cosa?",
  });
  await expect(discuss).toBeInViewport({ ratio: 0.99 });
  await expect(discuss).toHaveClass(/primary/);
  await page
    .locator("[data-demo=focus] [data-square=a4]")
    .click({ timeout: 15000 });
  await expect(page.locator("[data-demo=move] .guide-solution")).toBeVisible({
    timeout: 10000,
  });
  expect(await position(page)).not.toEqual(initial);
  await expect(page.locator(".board")).toHaveCount(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator(".step-nav button").first().click();
  expect(await position(page)).toEqual(initial);
  for (
    let i = 0;
    i < 10 && !(await page.locator("[data-demo=reply]").count());
    i++
  )
    await page.locator(".step-next").click();
  await expect(page.locator("[data-demo=reply] .guide-rival")).toBeVisible({
    timeout: 15000,
  });
  await expect(page.locator(".demo-line")).not.toContainText(/[a-h][1-8]/);
  await page.locator(".show-me").click();
  await expect(help(page)).toBeVisible({ timeout: 13000 });
  expect(await position(page)).toEqual(initial);
  expect(await saved()).toBe(before);
  await expect(discuss).toBeInViewport({ ratio: 0.99 });
  await page.locator("[data-square=e2]").click();
  await discuss.click();
  await expect(page.locator("[data-demo=choose]")).toBeVisible();
  await expect(page.locator(".row button")).toHaveCount(0);
});
test("se puede interrumpir y jugar sin agregar movimientos del ejemplo", async ({
  page,
}) => {
  await page.goto("./?academia");
  await help(page).click();
  await page
    .locator("[data-demo=focus] [data-square=a4]")
    .click({ timeout: 15000 });
  await expect(page.locator("[data-demo=move]")).toBeVisible({
    timeout: 15000,
  });
  await page.getByText("Volver a la partida", { exact: true }).click();
  await page.locator("[data-square=e2]").click();
  await page.locator("[data-square=e4]").click();
  await expect(page.getByText("Continuar", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.locator(".row button")).toHaveCount(1);
});
