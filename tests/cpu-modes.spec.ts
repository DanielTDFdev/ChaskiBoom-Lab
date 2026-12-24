import { test, expect, type Page } from "@playwright/test";

test.setTimeout(75000);
async function mode(page: Page, name: string) {
  const menu = page.locator("#menuBtn");
  if (await menu.isVisible()) await menu.click();
  const choice = page
    .locator("#mentorModes")
    .getByRole("button", { name, exact: true, includeHidden: true });
  await choice.click();
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  if (name === "Jugar") await expect(page.locator("#tutorBadge")).toBeHidden();
  else {
    await expect(page.locator("#tutorBadge")).toBeVisible();
    await expect(page.locator("#activeMode")).toHaveText(name);
  }
}
async function move(page: Page, from: string, to: string) {
  for (const sq of [from, to]) await page.click("[data-sq=" + sq + "]");
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("chaskiboom-lab:1:cpu-liveVoice", "false");
  });
});
test("Aprender espera el último paso y Jugar oculta destinos sin reiniciar", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.locator(".hCard").last()).toHaveAttribute("data-go", "two");
  await page.click("[data-go=tutor]");
  await page.click("[data-c=w]");
  await page.selectOption(".lab-time select", "3+2");
  await page.click("#mBtns .primary");
  await move(page, "e2", "e4");
  const next = page.locator("#liveNext");
  await expect(next).toHaveText("Continuar", { timeout: 20000 });
  await page.click("[data-sq=a3]");
  await expect(page.locator("#liveCount")).toHaveText("2 / 4");
  await page.click("#liveBack");
  await expect(page.locator("#liveCount")).toHaveText("1 / 4");
  for (let i = 0; i < 3; i++) await next.click();
  await expect(next).toHaveText("Dar turno al rival");
  await expect(page.locator("#pTop .clock")).toHaveText("3:00");
  await expect(page.locator("#hLabel")).toContainText("1/1");
  await next.click();
  await expect(page.locator("#hLabel")).toContainText("2/2", {
    timeout: 15000,
  });
  await expect(page.locator("#liveTitle")).toHaveText("Jugada de la CPU");
  await mode(page, "Jugar");
  await page.click("[data-sq=g1]");
  await expect(page.locator(".mk:visible,#liveArrows .guide")).toHaveCount(0);
  await expect(page.locator(".fly")).toHaveCount(0);
  await mode(page, "Practicar");
  await expect(page.locator(".mk:visible").first()).toBeVisible();
  await mode(page, "Aprender");
  await expect(page.locator("#liveTitle")).toHaveText("Una opción");
  await expect(page.locator("#hLabel")).toContainText("2/2");
});

test("Practicar permite revisar un mate y descartar la variante al cambiar de modo", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("chaskiboom-lab.level", "4");
    // Fijamos sólo la respuesta de la CPU. El análisis de la amenaza usa Stockfish.
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (msg) {
      if (msg === "go depth 8")
        this.dispatchEvent(
          new MessageEvent("message", { data: "bestmove e7e5" }),
        );
      else post.call(this, msg);
    };
  });
  await page.goto("./");
  await page.click("[data-go=cpu]");
  await page.click("[data-c=w]");
  await page.click("#mBtns .primary");
  await move(page, "f2", "f3");
  await expect(page.locator("#hLabel")).toContainText("2/2", {
    timeout: 20000,
  });
  await expect(page.locator(".fly")).toHaveCount(0);
  await mode(page, "Practicar");
  await move(page, "g2", "g4");
  await expect(page.locator("#reviewText")).toContainText("mate", {
    timeout: 25000,
  });
  await page.locator("#reviewTabs").getByText("Amenaza").click();
  await expect(page.locator("[data-sq=h4] img")).toHaveAttribute(
    "src",
    /bQ.svg$/,
  );
  await page.locator("#reviewTabs").getByText("Defensa").click();
  await expect(page.locator("#reviewText")).toContainText("evitás");
  await mode(page, "Aprender");
  await expect(page.locator("#moveReview")).toBeHidden();
  await expect(page.locator("[data-sq=g2] img")).toBeVisible();
  await expect(page.locator("#hLabel")).toContainText("2/2");
  await move(page, "g2", "g4");
  await expect(page.locator("#reviewText")).toContainText("mate", {
    timeout: 15000,
  });
  await page.click("#commitMove");
  await expect(page.locator("#liveTitle")).toHaveText("Tu jugada");
  await expect(page.locator("#hLabel")).toContainText("3/3");
});

test("cambiar de modo cancela el análisis pendiente y no duplica la respuesta de la CPU", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (msg) {
      if (msg === "go depth 10") {
        document.body.dataset.search = "waiting";
        window.addEventListener(
          "finish-search",
          () => {
            this.dispatchEvent(
              new MessageEvent("message", { data: "bestmove e2e4" }),
            );
          },
          { once: true },
        );
      } else post.call(this, msg);
    };
  });
  await page.goto("./?tutor");
  await page.click("[data-c=w]");
  await page.click("#mBtns .primary");
  await move(page, "e2", "e4");
  await expect(page.locator("body")).toHaveAttribute("data-search", "waiting");
  await mode(page, "Jugar");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-search")));
  await expect(page.locator("#hLabel")).toHaveText("Sin jugadas");
  await expect(page.locator("[data-sq=e2] img")).toBeVisible();
  await move(page, "d2", "d4");
  await expect(page.locator("#hLabel")).toContainText("1/1");
  await mode(page, "Practicar");
  await expect(page.locator("#hLabel")).toContainText("2/2", {
    timeout: 15000,
  });
  await expect(page.locator(".fly")).toHaveCount(0);
  await expect(page.locator("#moveReview")).toBeHidden();
  await expect(page.locator("[data-sq=d4] img")).toBeVisible();
});
