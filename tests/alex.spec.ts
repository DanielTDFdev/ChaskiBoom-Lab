import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("chaskiboom-lab:1:narration", "true"),
  );
});
test("la muestra no carga el modelo y un fallo conserva la voz anterior", async ({
  page,
}) => {
  let loads = 0;
  page.on("request", (req) => {
    if (req.url().includes("/alex-v1/")) loads++;
  });
  await page.goto("./?academia");
  await page.getByLabel("Configuración").click();
  await expect(page.locator(".alex audio")).toHaveAttribute(
    "src",
    "./engine/alex.wav",
  );
  expect(loads).toBe(0);
  // A cached worker bypasses request interception when the PWA is active.
  await page.evaluate(() => {
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        if (String(url).endsWith("alex-worker.js"))
          throw new Error("Worker no disponible");
        super(url, options);
      }
    };
  });
  await page.getByText(/Usar a Alex/).click();
  await expect(page.locator(".alex small")).toContainText("No se pudo");
  expect(
    await page.evaluate(() => localStorage.getItem("chaskiboom-lab:1:alex")),
  ).toBeNull();
});
test("Alex genera audio en el dispositivo y se puede desactivar", async ({
  page,
}) => {
  test.setTimeout(100000);
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const b = this.buffer;
      if (
        b &&
        b.sampleRate === 24000 &&
        b.duration > 0.3 &&
        b.getChannelData(0).some((x) => x > 0.03)
      )
        document.body.dataset.alex = "yes";
      return start.apply(this, args);
    };
  });
  await page.goto("./?academia");
  await page.getByLabel("Configuración").click();
  await page.getByText(/Usar a Alex/).click();
  await expect(page.locator(".alex small")).toContainText("Alex está activo", {
    timeout: 40000,
  });
  await page.getByLabel("Cerrar").click();
  await page.locator(".show-me").click();
  await expect(page.locator("body")).toHaveAttribute("data-alex", "yes", {
    timeout: 38000,
  });
  await page.locator(".show-me").click();
  await page.getByLabel("Configuración").click();
  await page.getByText("Volver a la voz anterior").click();
  expect(await page.evaluate(() => localStorage.getItem("chaskiboom-lab:1:alex"))).toBe(
    "no",
  );
});
test("Alex enlaza las frases del avance del peón sin esperar dos segundos", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    localStorage.setItem("chaskiboom-lab:1:alex", "yes");
    let last = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.sampleRate === 24000) {
        const now = this.context.currentTime;
        if (last) document.body.dataset.gap = String(Math.max(0, now - last));
        last = now + this.buffer.duration;
      }
      return start.apply(this, args);
    };
  });
  await page.goto("./?academia");
  await page.locator("[data-square=e2]").click();
  await page.locator("[data-square=e4]").click();
  await page.locator("body[data-gap]").waitFor({ timeout: 40000 });
  expect(
    Number(await page.locator("body").getAttribute("data-gap")),
  ).toBeLessThan(2);
});
