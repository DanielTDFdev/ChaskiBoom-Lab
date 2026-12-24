import { expect, test, type Page } from "@playwright/test";
async function start(page: Page, mode = "two", tc = "3+2") {
  await page.goto("./");
  await page.locator('[data-go="' + mode + '"]').click();
  await page.locator(".lab-time select").selectOption(tc);
  await page.locator("#mBtns .primary").click();
}
async function move(page: Page, from: string, to: string) {
  for (const square of [from, to])
    await page.locator('[data-sq="' + square + '"]').click();
}
test("la portada, el menú y el tutor comparten los 25 sets", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.locator("#homeSets option")).toHaveCount(25);
  await page.locator("#homeSets").selectOption("pixel");
  await expect(page.locator(".lab-picker img").first()).toHaveAttribute(
    "src",
    "./pieces/pixel/wN.svg",
  );
  await page.locator(".academy-link").click();
  await page.getByRole("button", { name: "Partida", exact: true }).click();
  await expect(page.locator("[data-square=e2] img")).toHaveAttribute(
    "src",
    "./pieces/pixel/wP.svg",
  );
  await page.locator(".home-link").click();
  await expect(page.locator("#homeSets")).toHaveValue("pixel");
  await page.locator("[data-go=two]").click();
  await page.locator("#mBtns .primary").click();
  if (await page.locator("#menuBtn").isVisible())
    await page.locator("#menuBtn").click();
  await page.locator("#pset").selectOption("fantasy");
  await expect(page.locator("[data-sq=e2] img")).toHaveAttribute(
    "src",
    "./pieces/fantasy/wP.svg",
  );
});
test("el tutor explica la posición y se cargan los sonidos de BattleChess", async ({
  page,
}) => {
  await start(page);
  await move(page, "e2", "e4");
  await expect(page.locator("#hLabel")).toContainText("e4");
  await expect(page.locator(".fly")).toHaveCount(0);
  await page.locator("#mentorBtn").click();
  await expect(page.locator("#mText")).toContainText("Moviste el peón");
  await expect(page.locator("#mText")).toContainText("e2 → e4");
  await expect(page.locator(".lab-time")).toHaveCount(0);
  await expect(page.locator(".sq2")).toHaveCount(64);
  for (const sound of [
    "come",
    "check",
    "short_in_time",
    "win",
    "lose",
    "prompt",
    "deny",
    "castle",
    "move_w",
    "move_b",
  ]) {
    const r = await page.request.get("./sounds/" + sound + ".mp3");
    expect(r.ok()).toBeTruthy();
  }
});
test("el reloj suma incremento y adjudica la partida al agotar el tiempo", async ({
  page,
}) => {
  await page.clock.install();
  await start(page);
  await move(page, "e2", "e4");
  await expect(page.locator(".fly")).toHaveCount(0);
  await expect(page.locator(".pbar:not(.turn) .clock")).toHaveText(
    /3:0[0-2]|2:5[6-9]/,
  );
  await page.clock.fastForward(185000);
  await expect(page.locator("#mText")).toContainText("por tiempo");
});
test("la CPU contesta y se puede revisar la jugada en 2D", async ({ page }) => {
  await page.goto("./");
  await page.locator("[data-go=cpu]").click();
  await page.locator("[data-c=w]").click();
  await page.locator("#mBtns .primary").click();
  await move(page, "e2", "e4");
  await expect(page.locator("#hLabel")).toContainText("2/2", {
    timeout: 15000,
  });
  await expect(page.locator(".fly")).toHaveCount(0);
  await page.locator("#hPrev").click();
  await expect(page.locator("#hLabel")).toContainText("1/2");
});
test("online presenta el acceso con Google y rechaza códigos ajenos", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.locator("[data-go=login]")).toBeVisible();
  await page.goto("./#abcdef");
  await page.reload();
  await expect(page.locator("#mTitle")).toHaveText("Enlace incorrecto");
});

test("Entrenar usa la misma configuración y tablero de CPU con el tutor encendido", async ({
  page,
}) => {
  await page.goto("./");
  await page.selectOption("#homeSets", "pixel");
  await page.click("[data-go=cpu]");
  await expect(page.locator(".trainingModes")).toHaveCount(0);
  const shared = page.locator(".colPick, .lvlPick, .lab-time");
  const settings = await shared.allTextContents();
  await page.click("#mBtns button:not(.primary)");
  await page.click("[data-go=tutor]");
  expect(await shared.allTextContents()).toEqual(settings);
  await expect(page.getByRole("radio", { name: "Aprender" })).toBeChecked();
  await page.click("[data-c=w]");
  await page.selectOption(".lab-time select", "3+2");
  await page.click("#mBtns .primary");
  await expect(page.locator("#livePanel")).toBeVisible();
  await expect(page.locator(".sq2")).toHaveCount(64);
  await expect(page.locator("#pTop .clock")).toHaveText("3:00");
  if (await page.locator("#menuBtn").isVisible()) await page.click("#menuBtn");
  await expect(page.locator("#liveTutor")).toBeChecked();
  await expect(page.locator("#sound")).toBeChecked();
  await page.uncheck("#sound");
  await expect(page.locator("#pset")).toHaveValue("pixel");
  await page.selectOption("#pset", "fantasy");
  await expect(page.locator("[data-sq=e2] img")).toHaveAttribute(
    "src",
    "./pieces/fantasy/wP.svg",
  );
  await page.goto("./");
  await page.click("[data-go=cpu]");
  await page.click("#mBtns .primary");
  await expect(page.locator("#liveTutor")).not.toBeChecked();
  await expect(page.locator("#sound")).not.toBeChecked();
});

test("el enlace de entrenamiento abre la CPU y permite cancelar", async ({
  page,
}) => {
  await page.goto("./?tutor");
  await page.click("#mBtns button:not(.primary)");
  await expect(page.locator("[data-go=tutor]")).toBeVisible();
  await expect(page).not.toHaveURL(/tutor/);
  await page.goto("./?tutor");
  await page.click("[data-c=w]");
  await page.click("#mBtns .primary");
  await expect(page.locator("#mentorBtn")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#liveArrows .guide").first()).toBeVisible();
});

test("Entrenar permite elegir Practicar, recordar al comenzar y cancelar sin guardar", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto("./?tutor");
  const practice = page.getByRole("radio", { name: "Practicar" });
  const learn = page.getByRole("radio", { name: "Aprender" });
  await practice.check();
  await page.click("[data-c=w]");
  await page.selectOption(".lab-time select", "5+0");
  await page.locator(".lvlPick button").nth(2).click();
  await expect(practice).toBeChecked();
  await page.click("#mBtns .primary");
  await expect(page.locator("#activeMode")).toHaveText("Practicar");
  await expect(page.locator("#livePanel")).toBeHidden();
  await expect(page.locator("#pTop .clock")).toHaveText("5:00");
  await page.goto("./");
  await page.click("[data-go=tutor]");
  await expect(practice).toBeChecked();
  await learn.check();
  await page.click("#mBtns button:not(.primary)");
  await page.click("[data-go=tutor]");
  await expect(practice).toBeChecked();
  await learn.check();
  await page.click("#mBtns .primary");
  await expect(page.locator("#activeMode")).toHaveText("Aprender");
  await expect(page.locator("#livePanel")).toBeVisible();
  if (await page.locator("#menuBtn").isVisible()) await page.click("#menuBtn");
  await page.locator("#mentorModes").getByText("Practicar").click();
  await expect(page.locator("#activeMode")).toHaveText("Practicar");
  await expect(page.locator("#hLabel")).toHaveText("Sin jugadas");
});
