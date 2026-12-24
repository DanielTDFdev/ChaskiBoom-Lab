import { test, expect } from "@playwright/test";
test("discutir una sugerencia débil con texto y en el tablero sin afectar la partida", async ({
  page,
}) => {
  test.setTimeout(50000);
  await page.addInitScript(() => {
    localStorage.setItem("chaskiboom-lab:1:voice", "false");
    localStorage.setItem(
      "chaskiboom-lab:1:game",
      JSON.stringify({
        mode: "Aprender",
        moves: ["d2d4", "d7d5", "c1f4", "e7e6"],
        color: "w",
        date: 1,
        level: 0,
      }),
    );
    // Reproduce only the original bad suggestion. Stockfish runs the actual review.
    const send = Worker.prototype.postMessage;
    let first = true;
    Worker.prototype.postMessage = function (msg) {
      if (first && msg === "go depth 10") {
        first = false;
        for (const data of ["info score cp 0 pv f4c7 d8d7", "bestmove f4c7"])
          this.dispatchEvent(new MessageEvent("message", { data }));
      } else send.call(this, msg);
    };
  });
  await page.goto("./?academia");
  await page.locator(".show-me").click();
  await page.locator(".discuss").click({ timeout: 15000 });
  await expect(page.locator("[data-square=c7]")).toHaveAccessibleName(
    /alfil Blancas/,
  );
  await page
    .getByLabel("Preguntar por una captura")
    .fill("¿Y si la reina se come al alfil?");
  await page.getByText("Preguntar", { exact: true }).click();
  await expect(page.locator(".demo-line")).toContainText(
    "No podés capturar su dama",
  );
  await expect(page.locator("[data-square=c7]")).toHaveAccessibleName(
    /dama Negras/,
  );
  await page.getByText("Ver otra sugerencia").click({ timeout: 25000 });
  await expect(page.locator("[data-demo=alternative]")).toBeVisible();
  await page.getByText("Volver a tu idea").click();
  await page.getByText("Ver cómo sigo").click();
  await expect(page.locator("[data-demo=follow]")).toBeVisible();
  await page.getByText("Probar otra respuesta").click();
  for (const square of ["d8", "c7"])
    await page.locator("[data-square=" + square + "]").click();
  await expect(page.locator(".demo-line")).toContainText("alfil por un peón");
  await page.locator(".show-me").click();
  await expect(page.locator("[data-square=f4]")).toHaveAccessibleName(
    /alfil Blancas/,
  );
  await expect(page.locator(".row button")).toHaveCount(4);
  await expect(page.locator("[data-demo]")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("chaskiboom-lab:1:game")!).moves,
    ),
  ).toHaveLength(4);
});
