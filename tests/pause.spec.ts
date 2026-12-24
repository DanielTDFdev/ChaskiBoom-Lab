import { finishGuide } from "./finishGuide";
import { test, expect, type Page } from "@playwright/test";

const next = (page: Page) => page.locator(".mentor.paused .continue-turn");
async function openPawn(page: Page) {
  await page.locator("[data-square=e2]").click();
  await page.locator("[data-square=e4]").click();
}
test("Aprender espera con la explicación y las flechas aun al recargar", async ({
  page,
}) => {
  await page.goto("./?academia");
  await expect(page.locator(".wordmark")).toContainText("ChaskiBoom-Lab");
  await expect(page.locator(".wordmark small")).toContainText("BattleChess 2D");
  await expect(next(page)).toHaveCount(0);
  await openPawn(page);
  await expect(next(page)).toBeVisible({ timeout: 15000 });
  await page.reload();
  await expect(page.locator(".visual-guide")).toContainText("Moviste el peón");
  await expect(page.locator("[data-from=e2][data-to=e4]")).toBeVisible();
  await page.locator("[data-square=e4]").click();
  await expect(page.locator(".visual-guide")).toContainText("Desde el centro");
  await expect(page.locator(".guide[data-to=d5]")).toBeVisible();
  await expect(page.locator("[data-square=d5]")).toHaveAttribute(
    "data-focus",
    "cover",
  );
  await expect(page.locator(".row button")).toHaveCount(1);
  await page.getByLabel("Anterior", { exact: true }).click();
  await expect(next(page)).toHaveCount(0);
  await page.getByText("Volver a la partida").click();
  await expect(next(page)).toBeVisible();
  await expect(page.locator(".row button")).toHaveCount(1);
  await finishGuide(page);
  await expect(next(page)).toHaveCount(0);
  await expect(page.locator(".row button")).toHaveCount(2, { timeout: 15000 });
  await page.getByText("Deshacer").click();
  await openPawn(page);
  await expect(next(page)).toBeVisible();
  await page.getByText("Deshacer").click();
  await expect(page.locator(".row button")).toHaveCount(0);
});
for (const mode of ["Practicar", "Jugar"]) {
  test(
    mode + " responde automáticamente al salir de la pausa",
    async ({ page }) => {
      await page.goto("./?academia");
      await openPawn(page);
      await expect(next(page)).toBeVisible({ timeout: 15000 });
      await page.getByRole("button", { name: mode, exact: true }).click();
      await expect(next(page)).toHaveCount(0);
      await expect(page.locator(".row button")).toHaveCount(2, {
        timeout: 15000,
      });
    },
  );
}
test("una jugada que termina la partida no deja al rival en pausa", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "chaskiboom-lab:1:game",
      JSON.stringify({
        color: "b",
        mode: "Aprender",
        level: 0,
        date: 1,
        moves: ["f2f3", "e7e5", "g2g4"],
      }),
    ),
  );
  await page.goto("./?academia");
  await page.locator("[data-square=d8]").click();
  await page.locator("[data-square=h4]").click();
  await expect(page.locator(".intro")).toContainText("Jaque mate");
  await expect(next(page)).toHaveCount(0);
});

test("un único botón recorre la explicación y solo el último toque le da el turno al rival", async ({
  page,
}) => {
  await page.goto("./?academia");
  await openPawn(page);
  const action = next(page);
  await expect(action).toHaveText("Continuar", { timeout: 15000 });
  const button = await action.elementHandle();
  for (const square of ["d5", "e2", "e2"]) {
    await expect(
      page.locator(".mentor .step-next, .mentor .continue-turn"),
    ).toHaveCount(1);
    await action.click();
    await expect(page.locator(".guide")).toHaveAttribute("data-to", square);
  }
  await expect(action).toHaveText("Dar turno al rival");
  expect(await button!.evaluate((el) => el.isConnected)).toBe(true);
  await page.locator("[data-square=e4]").click();
  await expect(action).toHaveText("Dar turno al rival");
  await page.getByLabel("Paso anterior").click();
  await expect(action).toHaveText("Continuar");
  await action.click();
  await expect(page.locator(".row button")).toHaveCount(1);
  await action.click();
  await expect(page.locator(".row button")).toHaveCount(2, { timeout: 15000 });
});

test("← y → revisan el historial sin alterar la partida ni liberar al rival", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "chaskiboom-lab:1:game",
      JSON.stringify({
        moves: ["e2e4", "e7e5", "g1f3"],
        mode: "Aprender",
        color: "w",
        level: 0,
        date: 1,
      }),
    ),
  );
  await page.goto("./?academia");
  const current = page.locator(".row button.active");
  await expect(next(page)).toBeVisible();
  const saved = () =>
    page.evaluate(() => localStorage.getItem("chaskiboom-lab:1:game"));
  const before = await saved();
  await page.getByLabel("Configuración").click();
  await page.keyboard.press("ArrowLeft");
  await page.getByLabel("Cerrar").click();
  await expect(next(page)).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(current).toHaveText("e5");
  await expect(page.locator("[data-square=g1] .piece")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(current).toHaveText("e4");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(current).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(current).toHaveText("e4");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(next(page)).toBeVisible();
  await expect(page.locator("[data-square=f3] .piece")).toBeVisible();
  expect(await saved()).toBe(before);
});
