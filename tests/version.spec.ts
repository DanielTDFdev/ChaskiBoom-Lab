import { test, expect } from "@playwright/test";
import pkg from "../package.json" with { type: "json" };
const { version } = pkg;
test("la versión cargada se ve junto al logo y en Configuración", async ({
  page,
}) => {
  await page.goto("./?academia");
  const label = page.locator(".wordmark .version");
  await expect(label).toHaveText("v" + version);
  await expect(label).toBeInViewport({ ratio: 0.99 });
  await page.getByLabel("Configuración").click();
  await expect(page.locator("dialog")).toContainText("v" + version);
  await expect(page.getByLabel("Voz del tutor")).not.toBeChecked();
  await page.getByLabel("Voz del tutor").check();
  await expect(page.getByText("Voz del profe · Alex")).toBeVisible();
});
