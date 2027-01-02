import { expect, test } from "@playwright/test";
import { signInFixture } from "./fixture-session";

test("Награды требуют входа и не показывают личные показатели гостю", async ({ page }) => {
  await page.goto("/account/arsenal?tab=medals");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount%2Farsenal/);
  await expect(page.getByRole("button", { name: /^Первый след/ })).toHaveCount(0);
});

test("Награды · коллекция, двойной порог E, титулы и оформление", async ({ page, context, baseURL }, info) => {
  await signInFixture(context, baseURL!, "rating@example.test", "local-rating-only");
  await page.goto("/account/arsenal?tab=medals&reward=first-trace");
  const preview = page.locator("#reward-preview");
  await expect(page.getByRole("heading", { name: "Награды", exact: true })).toBeVisible();
  const rows = page.locator("main li button[aria-pressed]");
  await expect(rows).toHaveCount(47);
  await expect(preview.getByRole("heading")).toHaveText("Первый след");
  await expect(preview.locator("img")).toHaveAttribute("src", /first-trace-512.webp$/);
  for (const [width, theme] of [[320, "dark"], [390, "light"], [1440, "dark"]] as const) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    await page.evaluate(() => document.fonts.ready);
    await preview.locator("img").evaluate((image: HTMLImageElement) => image.decode());
    await expect.poll(() => page.locator("main").evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
    await page.screenshot({ path: info.outputPath(`arsenal-${width}.png`), scale: "css" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const rare = page.getByRole("button", { name: /^Редкая находка/ });
  await expect(rare).toContainText(/Коды .*\/ 3\s*Игры .*\/ 2/);
  await rare.click();
  await expect(rare).toHaveAttribute("aria-pressed", "true");
  await expect(preview).toContainText("3 кода E минимум в 2 играх");
  await expect(page).toHaveURL(/reward=rare-find$/);
  await context.setOffline(true);
  try {
    await page.getByRole("button", { name: /^Спектр/ }).click();
    await expect(preview.getByRole("heading")).toHaveText("Спектр");
    await expect(preview).toBeInViewport();
  } finally {
    await context.setOffline(false);
  }
  await page.reload();
  await expect(preview.getByRole("heading")).toHaveText("Спектр");
  await page.getByRole("link", { name: "Титулы", exact: true }).click();
  await expect(rows).toHaveCount(13);
  await expect(preview.getByRole("heading")).toHaveText("Новичок");
  await page.getByRole("button", { name: /^Чемпион города/ }).click();
  await expect(preview).toContainText("3 зачётных финиша");
  await expect(preview.locator("img")).toHaveAttribute("src", /crew-city-champion-256.webp$/);
  await page.getByRole("link", { name: "Оформление", exact: true }).click();
  await page.getByRole("button", { name: "Фон", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Коллекция фонов" })).toBeVisible();
  await page.getByRole("link", { name: "Назад", exact: true }).click();
  await expect(page).toHaveURL("/account");
});
