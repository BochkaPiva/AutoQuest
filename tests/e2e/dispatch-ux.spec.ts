import { expect, test } from "@playwright/test";
import { signInFixture } from "./fixture-session";

test.beforeEach(async ({ context, baseURL }) => {
  await signInFixture(context, baseURL!, "offline-room@example.test", "local-offline-room-only");
});

test("рабочие шапки · компактная ссылка на платформу с широкой зоной нажатия", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("madzone-theme", location.pathname === "/operations" ? "light" : "dark"));
  for (const url of ["/operations", "/operations/builder"]) {
    await page.goto(url);
    const exit = page.getByRole("link", { name: "На платформу", exact: true });
    await expect(exit).toHaveCount(1);
    await expect(exit).toHaveAttribute("href", "/games");
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(exit).toBeInViewport({ ratio: 1 });
      await expect(exit.locator("svg")).toBeVisible();
      await expect(exit.getByText("На платформу")).toBeVisible();
      const { hit, visible, clipped } = await exit.evaluate(link => ({
        hit: link.clientHeight,
        visible: link.firstElementChild!.clientHeight,
        clipped: link.parentElement!.scrollWidth > link.parentElement!.clientWidth,
      }));
      expect(hit).toBeGreaterThanOrEqual(44);
      expect(visible).toBe(width >= 900 ? 34 : 32);
      expect(clipped).toBe(false);
    }
  }
});

test("конструктор · все шаги этапа и боковая навигация помещаются целиком", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/operations/builder");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await page.getByRole("button", { name: "Маршрут · 0" }).click();
  await page.getByRole("button", { name: "Добавить этап" }).click();
  await page.getByRole("dialog", { name: "Новый этап" }).getByRole("button", { name: /Локация с загадкой/ }).click();
  const steps = page.locator(".builder-flow-steps:visible");
  await expect(steps.getByRole("button", { name: "Точка и загадка" })).toBeVisible();
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await expect.poll(() => steps.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath("stage-" + width + ".png"), scale: "css", animations: "disabled" });
  }
  await steps.getByRole("button", { name: "Подсказка", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Когда помочь экипажу" })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  const dispatcher = page.locator(".builder-rail").getByRole("link", { name: "Диспетчерская" });
  await expect(dispatcher).toBeVisible();
  await expect.poll(() => dispatcher.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("пульт · сообщения и общие действия маршрута возвращают к исходному экипажу", async ({ page }, info) => {
  const game = "/operations/e1200000-0000-4000-8000-000000000040";
  const detail = game + "?view=team&team=e1200000-0000-4000-8000-000000000041";
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(detail);
  for (const name of ["Сообщение", "Подсказка", "Для всего маршрута"]) {
    await page.getByRole("link", { name, exact: true }).click();
    if (name === "Для всего маршрута") {
      // The crew may already be on a single-code stage. The first fixture location has three.
      await page.getByRole("combobox", { name: "Локация" }).click();
      await page.getByRole("option", { name: /Депо разметки/ }).click();
      await page.getByRole("button", { name: "Снизить порог" }).click();
      const dialog = page.getByRole("dialog", { name: "Снизить порог" });
      await expect(dialog.getByText(/Весь маршрут/)).toBeVisible();
      await dialog.getByRole("button", { name: "Отмена" }).click();
    } else await expect(page.getByRole("heading", { name: "Новое сообщение" })).toBeVisible();
    await page.locator(".dispatch-game-back").getByRole("link", { name: "Назад" }).click();
    await expect(page).toHaveURL(detail);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(game + "?view=journal");
  const search = page.getByPlaceholder("Команда, этап или код");
  await expect(search).toBeVisible();
  expect((await search.boundingBox())!.width).toBeGreaterThan(200);
  await page.screenshot({ path: info.outputPath("journal.png"), scale: "css", animations: "disabled" });
});
