import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("chaskiboom-lab:1:narration", "true"),
  );
});
test("Daniela reproduce una grabación y permite recuperar la voz anterior", async ({
  page,
}) => {
  test.setTimeout(60000);
  let pack = false;
  page.on("request", (req) => {
    if (req.url().endsWith("daniela-v8.bin")) pack = true;
  });
  await page.addInitScript(() => {
    localStorage.setItem("chaskiboom-lab:1:alex", "yes");
    const decode = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = function (...args) {
      document.body.dataset.decoded = "yes";
      return decode.apply(this, args);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (
        document.body.dataset.decoded &&
        this.buffer &&
        this.buffer.duration > 0.3 &&
        this.buffer.getChannelData(0).some((s) => s > 0.025)
      )
        document.body.dataset.clip = "yes";
      return start.apply(this, args);
    };
  });
  await page.goto("./?academia");
  await page.getByLabel("Configuración").click();
  await expect(page.getByLabel("Muestra de Daniela")).toBeVisible();
  expect(pack).toBe(false);
  await page.getByText("Usar a Daniela gratis").click();
  await expect(page.locator(".daniela small")).toContainText(
    "Daniela está activa",
    { timeout: 18000 },
  );
  await page.getByLabel("Cerrar").click();
  await page.reload();
  await page.locator(".show-me").click();
  await expect(page.locator("body")).toHaveAttribute("data-clip", "yes", {
    timeout: 15000,
  });
  await page.locator(".show-me").click();
  await page.getByLabel("Configuración").click();
  await page.locator(".daniela button").click();
  await expect(page.locator(".alex small")).toContainText("Alex está activo");
});
test("Daniela viene activa y recuerda si se elige la voz del dispositivo", async ({
  page,
}) => {
  await page.goto("./?academia");
  await page.getByLabel("Configuración").click();
  await expect(page.locator(".daniela small")).toContainText(
    "Daniela está activa",
  );
  await page.getByText("Usar la voz del dispositivo").click();
  await page.reload();
  await page.getByLabel("Configuración").click();
  await expect(page.getByText("Usar a Daniela gratis")).toBeVisible();
});
test("al repetir el enroque se escucha a Daniela con cada flecha en su turno", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "chaskiboom-lab:1:game",
      JSON.stringify({
        moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "e1g1"],
        color: "w",
        mode: "Aprender",
        date: 1,
        level: 0,
      }),
    );
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (
        this.buffer &&
        this.buffer.duration > 0.3 &&
        this.buffer.getChannelData(0).some((v) => Math.abs(v) > 0.03)
      ) {
        const line = document.querySelector(".reading-now")?.textContent;
        const arrow = document.querySelector(".arrow .guide");
        document.body.dataset.clips = JSON.stringify([
          ...JSON.parse(document.body.dataset.clips ?? "[]"),
          [
            line,
            arrow?.getAttribute("data-from"),
            arrow?.getAttribute("data-to"),
          ],
        ]);
      }
      return start.apply(this, args);
    };
  });
  await page.goto("./?academia");
  await page.locator(".own .repeat-voice").click();
  await expect
    .poll(
      () =>
        page.evaluate(() => JSON.parse(document.body.dataset.clips ?? "[]")),
      { timeout: 12000 },
    )
    .toEqual([
      ["Enrocaste.", "e1", "g1"],
      [
        "El rey se va a un costado y la torre se mueve hacia el centro.",
        "h1",
        "f1",
      ],
    ]);
});
