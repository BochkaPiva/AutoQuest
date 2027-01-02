import { expect, test } from "@playwright/test";
import { signInFixture } from "./fixture-session";

test.beforeEach(async ({ context, baseURL }) => {
  await signInFixture(context, baseURL!, "offline-room@example.test", "local-offline-room-only");
});

test("демо · меню, подсказка и повтор кода при восстановлении связи", async ({ context, page }) => {
  await page.goto("/demo");
  const menu = page.locator(".game-menu");
  const trigger = menu.locator("summary");
  const input = page.locator("#demo-code");
  await expect(input).toBeEditable();
  await trigger.click();
  await expect(menu.locator("button").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(menu.locator("button").first()).toBeHidden();
  await trigger.click();
  await input.click();
  await expect(menu.locator("button").first()).toBeHidden();
  const hint = page.locator(".hint-button");
  await hint.click();
  await expect(page.locator("#game-hint")).toBeVisible();
  await hint.click();
  await expect(page.locator("#game-hint")).toBeHidden();
  const send = page.getByRole("button", { name: "Проверить код" });
  await input.fill("081321");
  await context.setOffline(true);
  try {
    await send.click();
    await expect(page.locator("#code-feedback")).toContainText("Нет связи");
    await expect(input).toHaveValue("081321");
  } finally {
    await context.setOffline(false);
  }
  await send.click();
  await page.getByRole("button", { name: "Следующее задание" }).click();
  await expect(input).toHaveValue("");
  await page.goto("/games?status=live");
  await expect(page.getByRole("link", { name: "Продолжить демо" })).toBeVisible();
});

test("афиша · фильтры без движения, экономия трафика и нажатие по обложке", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", {
    value: { effectiveType: "3g", saveData: false }, configurable: true,
  }));
  await page.goto("/games");
  await expect(page.locator("html")).toHaveAttribute("data-economy", "");
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => Array.from(document.fonts).filter(face => face.status === "loaded")
    .map(face => face.family))).not.toContain("Inter Variable");
  const filters = page.locator(".game-filters");
  await filters.getByRole("button", { name: "Активные" }).click();
  await expect(page).toHaveURL(/status=live/);
  await filters.getByRole("button", { name: "Ближайшие" }).click();
  await expect(page).toHaveURL(/status=upcoming/);
  const selected = filters.locator('button[aria-pressed="true"] span');
  await expect(selected).toHaveCSS("transition-duration", "0s");
  await expect(selected).toHaveCSS("background-color", "rgb(217, 255, 67)");
  const poster = page.locator(".game-card").first();
  const href = await poster.locator("a").getAttribute("href");
  await poster.click({ position: { x: 42, y: 80 } });
  await expect(page).toHaveURL(href!);
});

test("уведомления · пояснение открывается с клавиатуры и не скрывает каналы", async ({ page }) => {
  await page.goto("/account/notifications");
  const details = page.locator("#notice-settings .mz-explainer");
  const summary = details.locator("summary");
  await expect(summary).toBeVisible();
  await summary.press("Enter");
  await expect(details).toHaveJSProperty("open", true);
  await summary.press("Space");
  await expect(details).toHaveJSProperty("open", false);
  await expect(page.locator("#notice-settings").getByRole("switch").first()).toBeVisible();
});

test("конструктор · поиск с клавиатуры, возврат к списку и фокусу", async ({ page }) => {
  await page.goto("/operations/builder");
  const rows = page.locator(".builder-index-list li");
  const trigger = page.getByRole("button", { name: "Поиск по играм" });
  await expect(trigger).toBeVisible();
  const total = await rows.count();
  const input = page.getByRole("searchbox", { name: "Найти игру" });
  await page.keyboard.press("/");
  await expect(input).toBeFocused();
  await input.fill("АбвгдНетТакогоНазвания");
  await expect(page.getByText(/Совпадений нет/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(rows).toHaveCount(total);
  await trigger.click();
  await expect(input).toHaveValue("");
  await input.fill("оМсК");
  await expect(rows.first()).toContainText("Омск");
  await page.getByRole("button", { name: "Закрыть поиск" }).click();
  await expect(rows).toHaveCount(total);
});

test("награды · повторный выбор меняет описание и сохраняется после перезагрузки", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account/arsenal?tab=medals&reward=first-trace");
  const podium = page.getByRole("button", { name: /^Подиум/ });
  const title = page.locator("#reward-preview h2");
  await podium.click();
  await expect(title).toHaveText("Подиум");
  await page.getByRole("button", { name: /^Первое место/ }).click();
  await podium.click();
  await expect(podium).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(title).toHaveText("Подиум");
  await expect(title).toBeInViewport();
});
