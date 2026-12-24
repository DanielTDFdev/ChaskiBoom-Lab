import { test, expect } from "@playwright/test";

test("la voz automática antigua no se reactiva al jugar ni al pedir ayuda", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("chaskiboom-lab:1:voice", "true");
    window.speechSynthesis.speak = () => {
      document.body.dataset.talked = "yes";
    };
  });
  const downloads: string[] = [];
  page.on("request", (r) => {
    if (/daniela-v\d+.bin|alex-worker|speech-worker/.test(r.url()))
      downloads.push(r.url());
  });
  await page.goto("./?academia");
  await page.locator(".show-me").click();
  await expect(page.locator("[data-demo=focus]")).toBeVisible({
    timeout: 15000,
  });
  await page.waitForTimeout(1600);
  await expect(page.locator("[data-demo=focus]")).toBeVisible();
  await page.locator(".show-me").click();
  for (const square of ["e2", "e4"])
    await page.locator("[data-square=" + square + "]").click();
  await expect(page.locator(".continue-turn")).toBeVisible({ timeout: 15000 });
  await page.locator(".step-next").click();
  await expect(page.locator(".arrow .guide")).toHaveCount(1);
  await expect(page.locator(".reading-now,.listen,.repeat-voice")).toHaveCount(
    0,
  );
  expect(downloads).toEqual([]);
  await expect(page.locator("body")).not.toHaveAttribute("data-talked", "yes");
  await page.getByLabel("Configuración").click();
  await expect(page.getByLabel("Voz del tutor")).not.toBeChecked();
  await page.getByLabel("Voz del tutor").check();
  await page.reload();
  await page.getByLabel("Configuración").click();
  await expect(page.getByLabel("Voz del tutor")).toBeChecked();
});
