import { finishGuide } from "./finishGuide";
import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.goto("./?academia");
});
test("motor, ayuda, revisión y deshacer", async ({ page }) => {
  const square = (s: string) => page.locator("[data-square=" + s + "]");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByText("¿Qué harías vos?").click();
  await page.getByText("Volver a la partida").click();
  await square("e2").click();
  await square("e4").click();
  await finishGuide(page);
  await expect(page.locator(".row button")).toHaveCount(2, { timeout: 15000 });
  await page.reload();
  await page.getByLabel("Anterior", { exact: true }).click();
  await expect(page.getByText("Revisión de la partida")).toBeVisible();
  await page.getByLabel("Última").click();
  await page.getByText("Deshacer").click();
  await expect(page.locator(".row")).toHaveCount(0);
});
test("jugar con negras y girar", async ({ page }) => {
  await page.getByText("Nueva partida").click();
  await page.getByLabel("Jugás con").selectOption("b");
  await page.getByText("Empezar partida").click();
  await expect(page.locator(".row button")).toHaveCount(1, { timeout: 15000 });
  await expect(page.locator(".cell").first()).toHaveAttribute(
    "data-square",
    "h1",
  );
  await page.getByText("Girar tablero").click();
  await expect(page.locator(".cell").first()).toHaveAttribute(
    "data-square",
    "a8",
  );
});
test("corrección y progreso persistente", async ({ page }) => {
  await page.getByText("Academia", { exact: true }).click();
  await page.locator(".course").first().click();
  for (const s of ["e4", "c5", "e4", "g3"])
    await page.locator("[data-square=" + s + "]:visible").click();
  await expect(page.getByText("¡Muy bien!")).toBeVisible();
  await page.reload();
  await page.getByText("Progreso", { exact: true }).click();
  await expect(page.getByText(/1 de 4/)).toBeVisible();
});
test("arrastre y PWA sin conexión", async ({
  page,
  context,
  browserName,
}, info) => {
  test.skip(browserName !== "chromium" || info.project.name === "android");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await page
    .locator("[data-square=d2]")
    .dragTo(page.locator("[data-square=d4]"));
  await finishGuide(page);
  await expect(page.locator(".row button")).toHaveCount(2, { timeout: 15000 });
});
test("toques en pantalla y respuesta del motor", async ({ page, hasTouch }) => {
  test.skip(!hasTouch);
  for (const s of ["e2", "e4"])
    await page.locator("[data-square=" + s + "]").tap();
  await finishGuide(page);
  await expect(page.locator(".row button")).toHaveCount(2, { timeout: 15000 });
});
test("deshacer antes de la respuesta cancela la búsqueda", async ({ page }) => {
  await page.locator("[data-square=e2]").click();
  await page.locator("[data-square=e4]").click();
  await page.getByText("Deshacer").click();
  await page.getByText("¿Qué harías vos?").click();
  await page.locator(".step-next").click({ timeout: 15000 });
  await expect(page.locator(".arrow")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".row")).toHaveCount(0);
});
