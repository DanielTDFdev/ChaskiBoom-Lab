import { expect, test, type Page } from "@playwright/test";

async function menu(page: Page) {
  const button = page.locator("#menuBtn");
  if (await button.isVisible()) await button.click();
}

test("apagar el tutor durante la explicación conserva el turno y la partida", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto("./");
  await page.locator("[data-go=cpu]").click();
  await page.locator("[data-c=w]").click();
  await page.locator(".lab-time select").selectOption("3+2");
  await page.locator("#mBtns .primary").click();
  await menu(page);
  const tutor = page.locator("#liveTutor");
  await expect(tutor).not.toBeChecked();
  await tutor.check();
  await page.locator("#liveVoice").uncheck();
  await menu(page);
  await page.locator("[data-sq=e2]").click();
  await page.locator("[data-sq=e4]").click();
  await expect(page.locator("#liveTitle")).toHaveText("Tu jugada", {
    timeout: 20000,
  });
  await expect(
    page.locator("#liveArrows .guide[data-from=e2][data-to=e4]"),
  ).toBeVisible();
  await page.locator("#liveNext").click();
  await expect(page.locator("#liveCount")).toHaveText(/^[2-4] \/ 4$/);
  await menu(page);
  await tutor.uncheck();
  await expect(page.locator("#livePanel")).toBeHidden();
  await expect(page.locator("#liveArrows .guide")).toHaveCount(0);
  await expect(page.locator("#hLabel")).toContainText("2/2", {
    timeout: 15000,
  });
  await tutor.check();
  await expect(page.locator("#liveVoice")).not.toBeChecked();
  await menu(page);
  await expect(page.locator("#livePanel")).toBeVisible();
  await expect(page.locator("#hLabel")).toContainText("2/2");
  await page.locator("#hPrev").click();
  await expect(page.locator("#hLabel")).toContainText("e4");
  await page.locator("#hLast").click();
  await expect(page.locator("#hLabel")).toContainText("2/2");
});

test("con negras el tutor narra la respuesta de la CPU y deja jugar", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    localStorage.setItem("chaskiboom-lab:1:cpu-liveTutor", "true");
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (
        !args.length &&
        this.buffer &&
        this.buffer.duration > 0.3 &&
        this.buffer.getChannelData(0).some((s) => s > 0.025)
      )
        document.body.dataset.spoken = "yes";
      return start.apply(this, args);
    };
  });
  await page.goto("./");
  await page.locator("[data-go=cpu]").click();
  await page.locator("[data-c=b]").click();
  await page.locator("#mBtns .primary").click();
  await expect(page.locator("#liveTitle")).toHaveText("Jugada de la CPU", {
    timeout: 15000,
  });
  await expect(page.locator("body")).toHaveAttribute("data-spoken", "yes", {
    timeout: 15000,
  });
  await page.locator("[data-sq=e7]").click();
  await expect(page.locator("#liveTitle")).toHaveText("Una opción");
  await expect(page.locator("#caption")).not.toHaveText("Pausa del tutor");
  await page.locator("#mentorBtn").click();
  await expect(page.locator("#mentorBtn")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.locator("[data-sq=e5]").click();
  await expect(page.locator("#hLabel")).toContainText("e5");
});
