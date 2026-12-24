import { expect, test } from "@playwright/test";

test("BattleChess comparte las piezas con el tutor y conserva las preferencias por separado", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("mentor:1:game", "null"));
  await page.goto("./?academia");
  const pawn = page.locator("[data-square=e2] img");
  await expect(pawn).toHaveAttribute("src", "./pieces/merida/wP.svg");
  await page.getByLabel("Configuración").click();
  await page.getByLabel("Piezas 2D").selectOption("fantasy");
  await page.getByLabel("Cerrar", { exact: true }).click();
  await page.reload();
  await expect(pawn).toHaveAttribute("src", "./pieces/fantasy/wP.svg");
  await expect
    .poll(() => pawn.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await page.locator("[data-square=e2]").click();
  await page.locator("[data-square=e4]").click();
  await expect(page.locator(".visual-guide")).toContainText("Moviste el peón", {
    timeout: 15000,
  });
  await expect(page.locator("[data-square=e4] img")).toHaveClass(/landSoft/);
  expect(await page.evaluate(() => localStorage.getItem("mentor:1:game"))).toBe(
    "null",
  );
});
test("el rey vencido cae y el vencedor festeja en el mate del loco", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "chaskiboom-lab:1:game",
      JSON.stringify({
        moves: ["f2f3", "e7e5", "g2g4", "d8h4"],
        color: "w",
        level: 0,
        date: 1,
        mode: "Jugar",
      }),
    ),
  );
  await page.goto("./?academia");
  await expect(page.locator("[data-square=e1] .fallen")).toBeVisible();
  await expect(page.locator("[data-square=e8] .cheer")).toBeVisible();
});
