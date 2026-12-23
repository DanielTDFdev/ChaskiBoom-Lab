import { expect, type Page } from "@playwright/test";

export async function finishGuide(page: Page) {
  const action = page.locator(".mentor.paused .continue-turn");
  await expect(action).toBeVisible({ timeout: 15000 });
  const steps = await page.locator(".step-track i").count();
  for (let i = 1; i < steps; i++) {
    await expect(action).toHaveText("Continuar");
    await action.click();
  }
  await expect(action).toHaveText("Dar turno al rival");
  await action.click();
}
