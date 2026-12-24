import { test, expect, type Page } from "@playwright/test";

async function start(page: Page, moves: string[] = []) {
  await page.addInitScript((moves) => {
    if (!localStorage.getItem("chaskiboom-lab:1:game"))
      localStorage.setItem(
        "chaskiboom-lab:1:game",
        JSON.stringify({
          color: "w",
          level: 0,
          mode: "Aprender",
          date: 1,
          moves,
        }),
      );
  }, moves);
  await page.goto("./?academia");
}
test("flechas de selección, demostración, vista girada y modos sin ayuda", async ({
  page,
}) => {
  await start(page);
  await expect(page.locator(".arrow")).toHaveCount(0);
  await page.locator("[data-square=e2]").click();
  const pawn = page.locator("[data-from=e2][data-to=e4]");
  await expect(pawn).toHaveAttribute("transform", /translate\(4.5 6.5\)/);
  await page.getByText("Girar tablero").click();
  await page.locator("[data-square=e2]").click();
  await expect(pawn).toHaveAttribute("transform", /translate\(3.5 1.5\)/);
  await page.locator(".step-next").click();
  await expect(page.locator("[data-from=e4][data-to=d5]")).toHaveAttribute(
    "data-kind",
    "cover",
  );
  await page.getByText("¿Qué harías vos?").click();
  await page.locator(".step-next").click({ timeout: 15000 });
  await expect(page.locator(".arrow .guide-solution")).toBeVisible({
    timeout: 15000,
  });
  for (const name of ["Practicar", "Jugar"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator(".arrow,.arrow-key")).toHaveCount(0);
  }
});
test("repasar un comentario, volver al rival y guardar la preferencia", async ({
  page,
}) => {
  await start(page, ["e2e4", "d7d5"]);
  const attack = page.locator("[data-from=d5][data-to=e4]");
  await page.locator(".step-next").click();
  await expect(attack).toHaveAttribute("data-kind", "attack");
  await page.locator(".review-previous").click();
  await expect(page.locator("[data-from=e2][data-to=e4]")).toHaveAttribute(
    "data-kind",
    "own",
  );
  await expect(attack).toHaveCount(0);
  await page.getByText("Volver a la partida").click();
  await page.locator(".step-next").click();
  await expect(attack).toBeVisible();
  await page.locator(".arrow-key button").click();
  await page.reload();
  await expect(page.locator(".arrow-key button")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.locator(".arrow")).toHaveCount(0);
});
test("la voz sigue primero la jugada propia y después la respuesta", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("chaskiboom-lab:1:narration", "true");
    localStorage.setItem("chaskiboom-lab:1:daniela", "no");
    let current: SpeechSynthesisUtterance;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak: (u: SpeechSynthesisUtterance) => {
          current = u;
          u.onstart?.call(u, {} as SpeechSynthesisEvent);
        },
        cancel: () => {},
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {},
    });
    window.addEventListener("next-voice", () =>
      current.onend?.call(current, {} as SpeechSynthesisEvent),
    );
  });
  await start(page, ["e2e4", "d7d5"]);
  await page.getByText("Escuchar", { exact: true }).click();
  await expect(page.locator(".arrow .guide-own")).toBeVisible();
  const advance = () =>
    page.evaluate(() => window.dispatchEvent(new Event("next-voice")));
  for (const from of ["e4", "d1", "f1", "d7"]) {
    await advance();
    await expect(page.locator(".arrow .guide")).toHaveAttribute(
      "data-from",
      from,
    );
  }
  await expect(page.locator(".arrow .guide-rival")).toBeVisible();
  await advance();
  await expect(page.locator(".arrow .guide")).toHaveCount(1);
  await expect(page.locator(".arrow .guide-attack")).toBeVisible();
  await page.locator(".listen").click();
  await expect(page.locator(".reading-now")).toHaveCount(0);
  await advance();
  await expect(page.locator(".arrow .guide-rival")).toBeVisible();
});
