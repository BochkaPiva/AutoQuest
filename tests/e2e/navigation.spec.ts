import { expect, test, type Page } from "@playwright/test";
import { login, signInFixture } from "./fixture-session";

async function back(page: Page, destination: string) {
  const link = page.getByRole("link", { name: "Назад", exact: true });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", destination);
  await expect(link).toHaveCSS("border-top-width", "0px");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await link.click();
  await expect(page).toHaveURL(destination);
}

for (const width of [390, 1440]) {
  test(`профиль и настройки · возврат по разделам · ${width}`, async ({ page, context, baseURL }, info) => {
    await login(context, baseURL!, "player");
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto("/account");
    await page.getByRole("link", { name: "Настройки", exact: true }).click();
    await expect(page).toHaveURL("/account/settings");
    if (width === 1440) {
      await page.getByLabel("Тема оформления").click();
      await page.getByRole("button", { name: "Светлая" }).click();
    }
    const capture = async (name: string) => {
      await expect(page.locator(".loading-skeleton, .workspace-shift:not([hidden])")).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: info.outputPath(name + ".png"), scale: "css", animations: "disabled" });
    };
    const open = async (href: string) => {
      await page.locator(`main a[href="${href}"]`).first().click();
      await expect(page).toHaveURL(href);
    };
    await expect(page.getByRole("heading", { name: "Настройки", exact: true })).toBeVisible();
    await capture("settings");
    await open("/account/edit");
    await expect(page.locator("#edit-name")).toBeVisible();
    await capture("edit");
    await page.locator("#edit-name").fill("Черновик");
    const exit = page.getByRole("link", { name: "Назад", exact: true });
    await expect(exit).toHaveAttribute("href", "/account/settings");
    await exit.click();
    await page.getByText("Продолжить редактирование").click();
    await expect(page.locator("#edit-name")).toHaveValue("Черновик");
    await exit.click();
    await page.getByText("Выйти без сохранения").click();
    await expect(page).toHaveURL("/account/settings");
    await open("/account/security");
    await capture("security");
    await open("/account/password");
    await back(page, "/account/security");
    await page.getByRole("link", { name: /Двухфакторная защита/ }).click();
    await expect(page).toHaveURL(/security\?next=/);
    await back(page, "/account/security");
    await open("/account/delete");
    await open("/legal/privacy");
    await back(page, "/account/delete");
    await back(page, "/account/security");
    await back(page, "/account/settings");
    await open("/account/notifications");
    await capture("notifications");
    await open("/account/shum");
    await back(page, "/account/notifications");
    await back(page, "/account/settings");
    await back(page, "/account");
    await open("/account/edit");
    await back(page, "/account");
    await open("/account/arsenal");
    await back(page, "/account");
  });
}

test("афиша и справка · сохраняется фильтр, прямой вход имеет выход", async ({ page, context, baseURL }) => {
  await login(context, baseURL!, "player");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/games?status=finished");
  await expect(page.locator(".loading-skeleton")).toHaveCount(0);
  await page.getByRole("link", { name: "Как играть", exact: true }).click();
  await page.locator('main a[href^="/how-to-play/"]').first().click();
  await back(page, "/how-to-play");
  await back(page, "/games?status=finished");
  await page.goto("/games/demo");
  await page.locator('main a[href="/demo"]').click();
  await back(page, "/games/demo");
  await back(page, "/games");
  await page.goto("/account/edit");
  await back(page, "/account");
});

test("диспетчерская · возврат к поиску и выход в настройки", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "offline-room@example.test", "local-offline-room-only");
  await page.goto("/account/settings");
  await page.locator('main a[href="/operations"]').click();
  const search = page.getByPlaceholder("Найти игру");
  const game = page.locator(".dispatch-game").first();
  const title = await game.locator("h2").innerText();
  await search.fill("несуществующий запуск xyz");
  await page.getByRole("button", { name: "Сбросить поиск" }).click();
  await expect(search).toHaveValue("");
  await search.click();
  await expect(search).toBeFocused();
  await search.pressSequentially(title);
  await expect(search).toHaveValue(title);
  await game.click();
  await page.locator(".dispatch-game-back .dispatch-back").click();
  await expect(search).toHaveValue(title);
  await page.getByRole("link", { name: "На платформу" }).click();
  await expect(page).toHaveURL("/account/settings");
});

test("капитан возвращается к команде из редактора и гостевой заявки", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "crew_ui_captain@example.test", "local-crew-editor-only");
  await page.goto("/team");
  const gear = page.getByRole("button", { name: "Настройки экипажа" });
  await gear.click();
  await page.getByRole("link", { name: "Редактировать карточку" }).click();
  await back(page, "/team");
  await gear.click();
  await page.getByRole("button", { name: "Пригласить гостя", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Гостевой маршрут/ }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Открыть состав" }).click();
  await expect(page).toHaveURL(/roster\?tab=guests$/);
  await page.setViewportSize({ width: 320, height: 552 });
  await page.getByRole("button", { name: /^Свои/ }).first().click();
  await page.getByRole("button", { name: "Пригласить гостя", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Пригласить гостя" });
  await expect(picker).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await back(page, "/team");
});

test("Командование · вложенные разделы ведут в меню", async ({ page, context, baseURL }) => {
  await login(context, baseURL!, "owner", true);
  const menu = "/operations/admin?section=menu";
  await page.goto(menu);
  for (const name of ["Игроки", "Экипажи", "Журнал", "Города и роли", "Уведомления"]) {
    await page.getByRole("navigation", { name: "Меню Командования" }).getByRole("link", { name, exact: true }).click();
    await back(page, menu);
  }
});

test("справка · возврат к прежнему месту в оглавлении", async ({ page, context, baseURL }) => {
  await login(context, baseURL!, "player");
  await page.setViewportSize({ width: 360, height: 480 });
  await page.goto("/how-to-play");
  const last = page.locator('main a[href^="/how-to-play/"]').last();
  await last.scrollIntoViewIfNeeded();
  const position = () => page.locator(".app-content").evaluate(el => el.scrollTop || window.scrollY);
  const top = await position();
  expect(top).toBeGreaterThan(0);
  await last.click();
  await back(page, "/how-to-play");
  await expect.poll(position).toBeCloseTo(top, 0);
});

test("рейтинг · своя и чужая карточки возвращают к личному зачёту сезона", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "rating@example.test", "local-rating-only");
  const ranking = "/rating?season=2025-12-01&tab=players";
  await page.goto(ranking);
  for (const selector of ['a[href="/account"]', 'a[href^="/players/"]']) {
    await page.getByRole("table", { name: "Личный зачёт" }).locator(selector).first().click();
    await back(page, ranking);
  }
});

test("комендант · журнал и рассылка возвращают к выбранному городу", async ({ page, context, baseURL }) => {
  await login(context, baseURL!, "commander", true);
  const city = "/operations/admin?city=notice-test";
  await page.goto(city);
  const actions = page.getByRole("navigation", { name: "Действия города" });
  await actions.getByRole("link", { name: "Журнал назначений" }).click();
  await expect(page).toHaveURL(city + "&view=history");
  await page.getByRole("link", { name: "Назад", exact: true }).click();
  await expect(page).toHaveURL(city);
  await actions.getByRole("link", { name: "Уведомления" }).click();
  await expect(page).toHaveURL("/operations/admin/notifications");
  await back(page, city);
});

test("вход · контраст шапки и возврат из документа на регистрацию", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem("madzone-theme", "light"));
  await page.goto("/");
  await expect(page.locator(".landing")).toHaveCSS("color", "rgb(244, 245, 247)");
  await page.goto("/sign-in?method=signup");
  await expect(page.locator(".entry-surface")).toHaveCSS("background-color", "rgb(12, 13, 15)");
  await page.locator('a[href="/legal/privacy?from=signup"]').click();
  await expect(page).toHaveURL("/legal/privacy?from=signup");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  expect(await heading.evaluate(item => item.scrollWidth - item.clientWidth)).toBeLessThanOrEqual(1);
  await page.reload();
  await back(page, "/sign-in?method=signup");
  await expect(page.getByRole("button", { name: "Зарегистрироваться" })).toBeVisible();
});
