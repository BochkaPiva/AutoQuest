import { expect, test, type BrowserContext } from "@playwright/test";
import sharp from "sharp";
import { signInFixture } from "./fixture-session";

const crew = (context: BrowserContext, url: string, role: "member" | "captain" | "deputy") =>
  signInFixture(context, url, `crew_ui_${role}@example.test`, "local-crew-editor-only");

test("Уровень · точные XP на месте имени, не сдвигают «Награды»", async ({ page, context, baseURL }) => {
  await crew(context, baseURL!, "captain");
  await page.goto("/account");
  const level = page.getByRole("button", { name: /^Уровень / });
  const hero = page.getByRole("region", { name: "Игровая карточка" });
  const details = hero.locator("[aria-hidden][id]").filter({ hasText: /Всего .* XP/ });
  const awards = hero.getByRole("link", { name: "Награды" });
  await expect(level).toHaveAttribute("aria-expanded", "false");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    const pos = await awards.boundingBox();
    await level.click();
    await expect(details).toHaveAttribute("aria-hidden", "false");
    await expect(details).toHaveCSS("opacity", "1");
    await expect(hero.getByRole("heading")).toHaveCount(0);
    expect(await awards.boundingBox()).toEqual(pos);
    await page.keyboard.press("Escape");
    await expect(level).toBeFocused();
    await expect(details).toHaveAttribute("aria-hidden", "true");
    await expect(hero.getByRole("heading")).toBeVisible();
    await level.click();
    await level.click();
    await expect(level).toHaveAttribute("aria-expanded", "false");
    await level.click();
    await hero.getByText("Игры", { exact: true }).click();
    await expect(level).toHaveAttribute("aria-expanded", "false");
  }
});

test("Примерка · замок, отмена, обрыв при сохранении, повтор и просмотр со второго аккаунта", async ({ page, context, baseURL }) => {
  await crew(context, baseURL!, "member");
  await page.setViewportSize({ width: 320, height: 568 });
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const edit = "/account/arsenal?tab=backgrounds";
  const hero = page.getByRole("region", { name: "Игровая карточка" });
  await page.goto("/account");
  const initial = await hero.getAttribute("data-backdrop");
  const next = initial === "city" ? "plain" : "city";
  await hero.getByRole("link", { name: "Изменить профиль" }).click();
  await page.getByRole("navigation", { name: "Настройки профиля" }).getByRole("link", { name: "Оформление" }).click();
  await btn("Ирис").click();
  await expect(btn("Сохранить")).toBeDisabled();
  await expect(page.getByText("Откроется после первого финиша")).toBeVisible();
  await btn("Отменить изменения").click();
  await btn("Фон").click();
  const scene = (id: string) => btn(id === "city" ? "Ночной город" : "Сияние");
  await scene(next).click();
  await context.setOffline(true);
  try {
    await btn("Сохранить").click();
    await expect(page.getByText(/Нет связи|Проверь связь/)).toBeVisible();
    await expect(scene(next)).toHaveAttribute("aria-pressed", "true");
  } finally { await context.setOffline(false); }
  try {
    await btn("Сохранить").click();
    await expect(hero).toHaveAttribute("data-backdrop", next);
    await page.reload();
    await expect(hero).toHaveAttribute("data-backdrop", next);
    await context.clearCookies();
    await crew(context, baseURL!, "captain");
    await page.goto("/team");
    const listed = page.locator('[data-player-preview="crew_ui_member"]');
    await expect(listed.locator("[data-backdrop]")).toHaveAttribute("data-backdrop", next);
    await listed.click();
    await expect(page).toHaveURL("/players/crew_ui_member");
    await expect(hero).toHaveAttribute("data-backdrop", next);
    await expect(hero).not.toContainText("XP");
    await expect(hero.getByRole("button", { name: /^Уровень/ })).toHaveCount(0);
    await expect(hero.getByRole("link", { name: "Оформление" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await context.clearCookies();
    await crew(context, baseURL!, "member");
    await page.goto(edit);
    await btn("Фон").click();
    await scene(initial!).click();
    await btn("Сохранить").click();
    await expect(hero).toHaveAttribute("data-backdrop", initial!);
  }
});

test("Экипаж · приглашение в одно нажатие, цвет заместителю, участнику только просмотр", async ({ page, context, baseURL }) => {
  await crew(context, baseURL!, "deputy");
  await page.goto("/team");
  const invite = page.getByRole("button", { name: "Пригласить", exact: true });
  const gear = page.getByRole("button", { name: "Настройки экипажа" });
  await invite.click();
  await expect(page.getByRole("dialog", { name: "Пригласить игрока" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(invite).toBeFocused();
  await gear.click();
  const menu = page.getByRole("group", { name: "Управление экипажем" });
  await expect(menu).toBeVisible();
  await expect(menu).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await menu.getByRole("button", { name: "Цвет экипажа" }).click();
  const sheet = page.getByRole("dialog", { name: "Цвет экипажа" });
  await expect(sheet.locator("button[aria-pressed]")).toHaveCount(11);
  await sheet.getByRole("button", { name: "Сакура" }).click();
  await page.keyboard.press("Escape");
  await expect(gear).toBeFocused();
  await context.clearCookies();
  await crew(context, baseURL!, "member");
  await page.goto("/team");
  await expect(page.getByRole("heading", { name: /Состав/ })).toBeVisible();
  await expect(gear).toHaveCount(0);
  await expect(invite).toHaveCount(0);
});

test("Оформление требует входа", async ({ page }) => {
  await page.goto("/account/arsenal?tab=backgrounds");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount%2Farsenal/);
  await expect(page.getByRole("button", { name: "Сохранить" })).toHaveCount(0);
});

test("ПК · шапка по центру над лентой, фон затухает до верхней границы", async ({ page, context, baseURL }) => {
  await crew(context, baseURL!, "captain");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [url, portrait, feed] of [
    ["/account", "[data-profile-hero]", ".player-profile-history"],
    ["/team", ".crew-hero", ".crew-section"],
  ]) {
    await page.goto(url);
    await expect(page.locator(".loading-skeleton")).toHaveCount(0);
    const top = page.locator(portrait);
    await expect(top.locator("h1")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const head = (await top.boundingBox())!;
    const content = (await page.locator(feed).boundingBox())!;
    expect(content.y).toBeGreaterThan(head.y + head.height);
    expect(head.width).toBeGreaterThan(content.width);
    expect(head.x + head.width / 2).toBeCloseTo(content.x + content.width / 2, 0);
    const title = (await top.locator("h1").boundingBox())!;
    expect(Math.abs(title.x + title.width / 2 - head.x - head.width / 2)).toBeLessThan(12);
    for (const theme of ["dark", "light"]) {
      await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
      const { data, info } = await sharp(await top.screenshot({ scale: "css", animations: "disabled" }))
        .removeAlpha().raw().toBuffer({ resolveWithObject: true });
      // Sample across the top edge, including the brightest part of the halo.
      for (let x = 1; x < info.width; x += 8) {
        for (let ch = 0; ch < 3; ch++) {
          expect(Math.abs(data[x * info.channels + ch] - data[ch])).toBeLessThanOrEqual(3);
        }
      }
    }
  }
});

test("Витрина · просмотр медали, возврат к кнопке и переход к выбранному месту", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "rating@example.test", "local-rating-only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account/arsenal?tab=medals&reward=first-trace");
  const link = page.locator("#reward-preview a");
  const pinned = (await link.innerText()).includes("На витрине");
  await link.click();
  const save = page.getByRole("button", { name: "Сохранить", exact: true });
  await save.click();
  const badge = page.getByRole("region", { name: "Игровая карточка" })
    .getByRole("button", { name: "Первый след", exact: true });
  await badge.click();
  const medal = page.getByRole("dialog", { name: "Первый след" });
  await expect(medal).toBeVisible();
  await expect(medal).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(medal.getByText("Графит")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(badge).toBeFocused();
  await expect(badge).toHaveCSS("outline-style", "none");
  await badge.click();
  await medal.getByRole("link", { name: "Изменить витрину" }).click();
  await expect(page).toHaveURL(/panel=medals&pin=first-trace$/);
  if (!pinned) {
    await page.getByRole("button", { name: "Снять", exact: true }).click();
    await save.click();
    await expect(page.getByRole("region", { name: "Игровая карточка" })).toBeVisible();
    await expect(badge).toHaveCount(0);
  }
});

test("Фото без рамки · закрытие касанием и Escape, фокус возвращается к аватару", async ({ page, context, baseURL }) => {
  await crew(context, baseURL!, "member");
  await page.goto("/account");
  const opener = page.getByRole("button", { name: "Аватар игрока" });
  const photo = page.getByRole("dialog", { name: /Аватар игрока/ });
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    await opener.click();
    await expect(photo).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(photo.getByRole("button", { name: "Закрыть" })).toBeInViewport();
    await expect(photo.locator("img")).toBeInViewport({ ratio: .99 });
    if (width === 320) await photo.locator("img").click({ force: true });
    else await page.keyboard.press("Escape");
    await expect(photo).toBeHidden();
    await expect(opener).toBeFocused();
  }
  await page.goto("/account/arsenal?tab=backgrounds");
  await page.getByRole("button", { name: "Фон", exact: true }).click();
  await expect(page.getByRole("button", { name: "Радар" })).toHaveCount(0);
  await page.getByRole("button", { name: "Пульс" }).click();
  await expect(page.getByRole("button", { name: "Пульс" })).toHaveAttribute("aria-pressed", "true");
});
