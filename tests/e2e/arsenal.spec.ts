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
  await expect(rows).toHaveCount(77);
  const series = page.locator("section[data-series]");
  await expect(series).toHaveCount(12);
  await expect(preview).toContainText("Графит");
  await expect(preview.getByRole("heading")).toHaveText("Первый след");
  await expect(preview.locator("img")).toHaveAttribute("src", /first-trace-512.webp$/);
  for (const [width, theme] of [[320, "dark"], [390, "light"], [1440, "dark"]] as const) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    await page.evaluate(() => document.fonts.ready);
    await preview.locator("img").evaluate((image: HTMLImageElement) => image.decode());
    await expect.poll(() => page.locator("main").evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
    expect(await series.evaluateAll(groups => groups.every(group => {
      const row = Array.from(group.querySelectorAll("button"));
      return row.length === 5 && new Set(row.map(button => button.getBoundingClientRect().top)).size === 1;
    }))).toBe(true);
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

test("Осколок · закрытая награда, наклон, экономия трафика и примерка фона", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "crew_ui_member@example.test", "local-crew-editor-only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/account/arsenal?tab=medals&reward=clean-master");
  const opener = page.getByRole("button", { name: /Рассмотреть медаль «Чистая работа»/ });
  const modal = page.getByRole("dialog", { name: "Чистая работа" });
  await opener.click();
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("heading")).toBeFocused();
  await expect(modal.getByRole("link", { name: /На витрин/ })).toHaveCount(0);
  const surface = modal.locator("[data-tilt-surface]");
  const pose = surface.locator(":scope > div");
  await surface.hover({ position: { x: 25, y: 80 } });
  await expect.poll(() => pose.evaluate(el => el.style.transform)).toContain("rotateY");
  await page.evaluate(() => document.documentElement.setAttribute("data-economy", ""));
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(220, 290);
  await expect.poll(() => pose.evaluate(el => el.style.transform)).toBe("");
  await page.evaluate(() => document.documentElement.removeAttribute("data-economy"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => pose.evaluate(el => el.style.transform)).toBe("");
  await page.mouse.move(350, 370);
  await expect(pose).toHaveCSS("transform", "none");
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  // Desktop preview dimensions must not leak into either image in the full-size dialog.
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await opener.click();
  await expect.poll(() => surface.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const title = node.closest("dialog")!.querySelector("h2")!.getBoundingClientRect();
    return node.getAnimations().length === 0 && [...node.querySelectorAll("img")].length === 2 &&
      [...node.querySelectorAll("img")].every(img => {
        const box = img.getBoundingClientRect();
        return Math.abs(box.x + box.width / 2 - title.x - title.width / 2) < 1 &&
          Math.abs(box.y - rect.y) < 1 && Math.abs(box.width - rect.width) < 1;
      });
  })).toBe(true);
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await expect(opener).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Фон «Полюс»" }).click();
  await expect(page.getByRole("button", { name: "Полюс" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Нужна медаль «Чистая работа»")).toBeVisible();
  await expect(page.getByRole("button", { name: "Сохранить", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Грани", exact: true }).click();
  await expect(page.getByRole("button", { name: "Сохранить", exact: true })).toBeEnabled();
});
