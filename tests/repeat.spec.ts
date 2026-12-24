import { test, expect, type Page } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    () =>
      localStorage.getItem("chaskiboom-lab:1:narration") === null &&
      localStorage.setItem("chaskiboom-lab:1:narration", "true"),
  );
});

async function loadGame(page: Page, moves: string[], voice = true) {
  await page.addInitScript(
    ({ moves, voice }) => {
      localStorage.setItem(
        "chaskiboom-lab:1:game",
        JSON.stringify({
          moves,
          mode: "Aprender",
          level: 0,
          color: "w",
          date: 1,
        }),
      );
      localStorage.setItem("chaskiboom-lab:1:daniela", "no");
      localStorage.setItem("chaskiboom-lab:1:guides", "false");
      const queue: string[] = [];
      let current: SpeechSynthesisUtterance | undefined;
      Object.defineProperty(window, "speechSynthesis", {
        value: voice
          ? {
              speak(u: SpeechSynthesisUtterance) {
                current = u;
                queue.push(u.text);
                document.body.dataset.voice = JSON.stringify(queue);
                u.onstart?.call(u, {} as SpeechSynthesisEvent);
              },
              cancel() {
                current = undefined;
              },
            }
          : undefined,
      });
      Object.defineProperty(window, "SpeechSynthesisUtterance", {
        value: class {
          constructor(public text: string) {}
        },
      });
      window.addEventListener("finish-speech", () =>
        current?.onend?.call(current, {} as SpeechSynthesisEvent),
      );
    },
    { moves, voice },
  );
  await page.goto("./?academia");
}
const words = (p: Page) =>
  p.evaluate(() => JSON.parse(document.body.dataset.voice ?? "[]") as string[]);

async function nextPhrase(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("finish-speech")));
}
async function checkPhrase(
  page: Page,
  wordsMatch: RegExp,
  from: string,
  to: string,
) {
  const guide = page.locator(".arrow .guide");
  await expect(guide).toHaveCount(1);
  await expect(guide).toHaveAttribute("data-from", from);
  await expect(guide).toHaveAttribute("data-to", to);
  const spoken = (await words(page)).at(-1)!;
  expect(spoken).toMatch(wordsMatch);
  const highlight = page.locator(".reading-now");
  await expect(highlight).toHaveCount(1);
  await expect(highlight).toHaveText(spoken);
  await expect(highlight).toBeVisible();
}
test("repetir en pausa reinicia la voz y las flechas sin habilitar el audio automático", async ({
  page,
}) => {
  await loadGame(page, ["e2e4"]);
  const repeat = page.locator(".own .repeat-voice");
  await expect(page.locator(".arrow")).toHaveCount(0);
  await repeat.click();
  const marker = page.locator(".arrow [data-from=e2][data-to=e4]");
  await expect(marker).toBeVisible();
  const previous = await marker.elementHandle();
  await repeat.click();
  await expect.poll(() => words(page)).toHaveLength(2);
  await checkPhrase(page, /Moviste el peón/, "e2", "e4");
  await nextPhrase(page);
  await checkPhrase(page, /Ocupa el centro/, "e4", "d5");
  await nextPhrase(page);
  await checkPhrase(page, /paso a la dama/, "d1", "e2");
  await nextPhrase(page);
  await checkPhrase(page, /paso al alfil/, "f1", "e2");
  await nextPhrase(page);
  await expect(page.locator(".reading-now")).toHaveCount(0);
  await expect(page.locator(".arrow .guide")).toHaveCount(4);
  expect(await previous!.evaluate((el) => el.isConnected)).toBe(false);
  await expect(page.locator(".listen")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.locator(".row button")).toHaveCount(1);
  await page.getByText("Continuar", { exact: true }).click();
  await expect(page.locator(".opponent")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".arrow")).toHaveCount(0);
  expect(await words(page)).toHaveLength(5);
});
test("cada comentario repite solo la explicación elegida con su posición", async ({
  page,
}) => {
  await loadGame(page, ["e2e4", "d7d5"]);
  await page.locator(".opponent .repeat-voice").click();
  await checkPhrase(page, /Tu oponente movió el peón/, "d7", "d5");
  await nextPhrase(page);
  await checkPhrase(page, /ataca tu peón/, "d5", "e4");
  await page.locator(".own .repeat-voice").click();
  await checkPhrase(page, /Moviste el peón/, "e2", "e4");
  await nextPhrase(page);
  await checkPhrase(page, /Ocupa el centro/, "e4", "d5");
  await expect(page.locator("[data-square=d7] .piece")).toHaveCount(1);
  await page.getByText("Volver a la partida").click();
  await expect(page.locator(".reading-now")).toHaveCount(0);
  await expect(page.locator(".row button")).toHaveCount(2);
  await expect(page.locator(".arrow")).toHaveCount(0);
  await page.getByRole("button", { name: "Practicar", exact: true }).click();
  await expect(page.locator(".repeat-voice")).toHaveCount(0);
});
test("sin voz del navegador, el tutor reproduce audio local con señal", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const samples = this.buffer!.getChannelData(0);
      const energy = samples.reduce((n, v) => n + v * v, 0) / samples.length;
      if (
        this.context.state === "running" &&
        energy > 0.00001 &&
        this.buffer!.duration > 0.4
      )
        document.body.dataset.audio = "playing";
      return start.apply(this, args);
    };
  });
  await loadGame(page, ["e2e4"], false);
  await page.locator(".repeat-voice").click();
  await expect(page.locator("body")).toHaveAttribute("data-audio", "playing", {
    timeout: 10000,
  });
  await expect(page.locator(".voice-error")).toHaveCount(0);
});
test("sin ningún sistema de voz se conservan texto y flechas", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "AudioContext", { value: undefined }),
  );
  await loadGame(page, ["e2e4"], false);
  await page.locator(".repeat-voice").click();
  await expect(page.locator(".reading-now")).toHaveCount(0);
  await expect(page.getByText(/No pude reproducir la voz/)).toBeVisible();
  await expect(page.locator(".own")).toContainText("Ocupa el centro");
  await expect(page.locator(".arrow .guide-own")).toBeVisible();
});
test("la presentación y la pieza seleccionada se explican de a una flecha", async ({
  page,
}) => {
  await loadGame(page, []);
  await page.locator(".arrow-key button").click();
  await page.locator(".listen").click();
  await checkPhrase(page, /delante de tu rey/, "e2", "e4");
  await nextPhrase(page);
  await checkPhrase(page, /el de la dama/, "d2", "d4");
  await page.locator("[data-square=e2]").click();
  await checkPhrase(page, /mover tu peón acá/, "e2", "e4");
  await nextPhrase(page);
  await checkPhrase(page, /Ocupa el centro/, "e4", "d5");
});
test("la voz acompaña al ejemplo y se corta al volver", async ({ page }) => {
  await loadGame(page, []);
  await page.locator(".listen").click();
  await page.locator(".show-me").click();
  await expect(page.locator("[data-demo=focus]")).toBeVisible({
    timeout: 15000,
  });
  await expect
    .poll(async () => (await words(page)).at(-1))
    .toMatch(/Fijate en tu/);
  await nextPhrase(page);
  await expect(page.locator("[data-demo=move]")).toBeVisible();
  await expect
    .poll(async () => (await words(page)).at(-1))
    .toMatch(/Yo movería/);
  await expect(page.locator(".reading-now")).toHaveText(
    (await words(page)).at(-1)!,
  );
  const n = (await words(page)).length;
  await page.locator(".show-me").click();
  await nextPhrase(page);
  await expect(page.locator("[data-demo],.reading-now")).toHaveCount(0);
  expect(await words(page)).toHaveLength(n);
});
test("la ayuda habla desde el primer toque y respeta silenciar incluso al recargar", async ({
  page,
}) => {
  await loadGame(page, []);
  await page.locator(".show-me").click();
  await expect
    .poll(async () => (await words(page)).at(-1), { timeout: 15000 })
    .toMatch(/Fijate en tu/);
  await page.locator(".listen").click();
  await page.locator(".show-me").click();
  await page.reload();
  await page.locator(".show-me").click();
  await page.locator(".step-next").click({ timeout: 15000 });
  await expect(page.locator("[data-demo=move]")).toBeVisible({
    timeout: 15000,
  });
  expect(await words(page)).toHaveLength(0);
});
