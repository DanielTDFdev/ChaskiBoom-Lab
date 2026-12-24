import { finishGuide } from "./finishGuide";
import { test, expect, type Page } from "@playwright/test";
async function position(page: Page, mode: string, moves: string[]) {
  await page.addInitScript(
    ({ mode, moves }) =>
      localStorage.setItem(
        "chaskiboom-lab:1:game",
        JSON.stringify({ color: "w", level: 0, date: 1, mode, moves }),
      ),
    { mode, moves },
  );
  await page.goto("./?academia");
}
async function move(page: Page, from: string, to: string) {
  for (const s of [from, to])
    await page.locator("[data-square=" + s + "]").click();
}
test("Aprender explica la selección, ambas jugadas y el historial", async ({
  page,
}) => {
  await page.goto("./?academia");
  await expect(page.getByRole("button", { name: "Aprender" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("[data-square=e2]").click();
  await expect(page.locator(".visual-guide")).toContainText(
    "mover tu peón acá",
  );
  await page.locator("[data-square=e4]").click();
  await expect(page.locator(".visual-guide")).toContainText("Moviste el peón", {
    timeout: 15000,
  });
  await expect(page.locator(".arrow .guide-own")).toBeVisible();
  await finishGuide(page);
  await expect(page.locator(".visual-guide")).toContainText(
    "Jugada del rival",
    {
      timeout: 15000,
    },
  );
  await page.getByLabel("Anterior", { exact: true }).click();
  await expect(page.locator(".visual-guide")).toContainText("Moviste el peón");
  await expect(page.locator(".opponent")).toHaveCount(0);
  await page.getByText("Volver a la partida").click();
  await page.getByRole("button", { name: "Practicar" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Practicar" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".comments,.help,.evaluation")).toHaveCount(0);
  await expect(page.locator(".row button")).toHaveCount(2);
});
for (const mode of ["Aprender", "Practicar"]) {
  test(
    mode + " avisa antes de permitir mate y respeta la decisión",
    async ({ page }) => {
      await position(page, mode, ["f2f3", "e7e5"]);
      await move(page, "g2", "g4");
      await expect(page.locator(".inline-warning")).toContainText("mate", {
        timeout: 15000,
      });
      await expect(page.locator(".frame .arrow .guide-attack")).toHaveCount(1);
      await page.getByText("Pensarlo de nuevo").click();
      await expect(page.locator(".row button")).toHaveCount(2);
      await move(page, "g2", "g4");
      await page.getByText("Jugar igual").click();
      await expect(page.locator(".row button").nth(2)).toHaveText("g4");
    },
  );
}
test("Jugar oculta ayuda hasta el final y habilita revisión", async ({
  page,
}) => {
  await position(page, "Jugar", [
    "e2e4",
    "e7e5",
    "f1c4",
    "b8c6",
    "d1h5",
    "g8f6",
  ]);
  await expect(page.locator(".comments,.help,.evaluation")).toHaveCount(0);
  await move(page, "h5", "f7");
  await expect(page.locator(".own")).toContainText("mate");
  await page.getByText("Revisar desde la primera jugada").click();
  await expect(page.locator(".own")).toContainText("e2 → e4");
  await page.getByLabel("Siguiente").click();
  await expect(page.locator(".opponent")).toContainText("e7 → e5");
});

test("Practicar explica el peligro en el tablero sin puntajes ni notación y permite volver", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    let first = true;
    Worker.prototype.postMessage = function (msg) {
      if (msg === "go depth 10") {
        const best = first ? "g1f3" : "d8h4";
        const score = first ? 0 : 310;
        first = false;
        for (const data of [
          "info score cp " +
            score +
            " pv " +
            best +
            (best === "d8h4" ? " g2g3" : ""),
          "bestmove " + best,
        ])
          this.dispatchEvent(new MessageEvent("message", { data }));
      } else post.call(this, msg);
    };
  });
  await position(page, "Practicar", ["e2e4", "e7e5", "b1c3", "f8c5"]);
  await move(page, "d2", "d3");
  const advice = page.locator(".inline-warning");
  await expect(advice).toContainText("jaque mate");
  await expect(advice).not.toContainText(/puntos|motor|[a-h][1-8]|\d/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-from=d8][data-to=h4]")).toBeVisible();
  await page.getByText("Ver la amenaza").click();
  await expect(advice).toContainText("el alfil rival protege esa casilla");
  await expect(page.locator("[data-from=c5][data-to=f2]")).toBeVisible();
  await expect(page.locator("[data-from=h4][data-to=f2]")).toBeVisible();
  await expect(page.locator(".row button")).toHaveCount(4);
  await page.getByText("Ver cómo defenderme").click();
  await expect(advice).toContainText("ya no puede llegar");
  await expect(page.locator("[data-from=g2][data-to=g3]")).toBeVisible();
  await expect(page.locator("[data-square=h4] .piece")).toBeVisible();
  await expect(page.locator(".row button")).toHaveCount(4);
  await expect(page.locator(".material")).toHaveCount(0);
  await page.getByText("Volver a mi idea").click();
  await expect(page.locator("[data-square=d8] .piece")).toBeVisible();
  await page.getByText("Pensarlo de nuevo").click();
  await expect(page.locator("[data-square=d2] .piece")).toBeVisible();
  await expect(page.locator(".arrow")).toHaveCount(0);
});

test("el +3 acompaña las capturas, el giro y la revisión sin sumar dos veces", async ({
  page,
}) => {
  await position(page, "Jugar", [
    "e2e4",
    "e7e5",
    "g1f3",
    "b8c6",
    "f1b5",
    "a7a6",
    "b5c6",
    "d7c6",
  ]);
  await expect(page.locator(".material")).toHaveCount(0);
  await page.getByLabel("Anterior", { exact: true }).click();
  const own = page.locator(".player").filter({ hasText: "Vos" });
  await expect(own.locator(".taken .material")).toHaveText("+3");
  await page.getByText("Girar tablero").click();
  await expect(own.locator(".material")).toHaveText("+3");
  await page.getByLabel("Última").click();
  await expect(page.locator(".material")).toHaveCount(0);
});
