import { expect, test, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import sharp from "sharp";

async function signIn(context: BrowserContext, baseURL: string, role: "captain" | "deputy" | "member" | "signal2") {
  const cookies: { name: string; value: string }[] = [];
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
  });
  const login = await auth.auth.signInWithPassword({ email: `crew_ui_${role}@example.test`, password: "local-crew-editor-only" });
  if (login.error) throw login.error;
  await context.clearCookies();
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL, httpOnly: true })));
}

test("состав · корона рядом с ником, справа только опыт", async ({ page, context, baseURL }, info) => {
  await signIn(context, baseURL!, "captain");
  await page.goto("/team");
  const list = page.getByRole("list", { name: "Участники" });
  const captain = list.locator("li[data-captain]");
  const mark = captain.locator("strong .captain-mark");
  await expect(mark).toBeVisible();
  await expect(list.locator(".captain-mark")).toHaveCount(1);
  await expect(page.locator("#crew-roster")).toContainText("3 участника");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [390, 1440, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    // A viewport change swaps srcset candidates and may abort an in-flight decode.
    await expect(async () => {
      await page.locator(".crew-hero > img").evaluate(async element => {
        const image = element as HTMLImageElement;
        await image.decode();
        if (!image.complete || !image.naturalWidth) throw new Error("Обложка не загружена");
      });
    }).toPass({ timeout: 5000 });
    await page.screenshot({ path: info.outputPath("team-" + width + ".png"), scale: "css", animations: "disabled" });
    if (width === 320) {
      // Stress the layout without changing the saved player profile.
      await mark.evaluate(icon => { icon.parentElement!.firstChild!.textContent = "@abcdefghijklmnopqrstuvwx"; });
    }
    const rightEdges = await list.locator("li > span:last-child").evaluateAll(scores =>
      scores.map(score => score.getBoundingClientRect().right));
    expect(rightEdges.length).toBe(3);
    expect(Math.max(...rightEdges) - Math.min(...rightEdges)).toBeLessThan(1);
    const xp = captain.locator(":scope > span:last-child");
    await expect(xp).toHaveText(/^[\d\s]+XP$/);
    expect(await mark.evaluate(icon => icon.getBoundingClientRect().right)).toBeLessThan((await xp.boundingBox())!.x);
    expect(await list.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test("настройки экипажа · меню по кнопке, роли и возврат", async ({ page, context, baseURL }, info) => {
  await signIn(context, baseURL!, "captain");
  await page.goto("/team");
  const gear = page.getByRole("button", { name: "Настройки экипажа" });
  const menu = page.getByRole("group", { name: "Управление экипажем" });
  await expect(menu).toBeHidden();
  for (const width of [320, 1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await gear.click();
    await expect(menu).toBeInViewport({ ratio: .99 });
    await expect(menu.getByRole("link")).toBeVisible();
    await page.screenshot({ path: info.outputPath("menu-" + width + ".png"), animations: "disabled", scale: "css" });
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  }
  await gear.click();
  await page.locator("#crew-roster").click({ position: { x: 8, y: 8 } });
  await expect(menu).toBeHidden();
  await gear.click();
  await menu.getByRole("button", { name: "Управление ролями" }).click();
  const dialog = page.getByRole("dialog", { name: "Управление ролями" });
  await expect(dialog).toBeVisible();
  await expect(menu).toBeHidden();
  await expect(dialog.getByRole("combobox")).toHaveCount(0);
  await dialog.getByRole("button", { name: /@crew_ui_member/ }).click();
  await page.screenshot({ path: info.outputPath("roles.png"), animations: "disabled", scale: "css" });
  await dialog.getByRole("button", { name: "Передать капитанство" }).click();
  await expect(dialog.getByRole("button", { name: "Подтвердить передачу" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Передать капитанство" }).click();
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: /@crew_ui_deputy/ }).click();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Сделать участником" })).toBeVisible();
  await dialog.getByRole("button", { name: /@crew_ui_member/ }).click();
  await dialog.getByRole("button", { name: "Назначить заместителем" }).click();
  await expect(dialog.getByRole("status")).toContainText("Роль обновлена");
  await dialog.getByRole("button", { name: /@crew_ui_member.*Заместитель/ }).click();
  await dialog.getByRole("button", { name: "Сделать участником" }).click();
  await expect(dialog.getByRole("button", { name: /@crew_ui_member.*Участник/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(gear).toBeFocused();
});

test("капитан приглашает гостя из команды, гость видит приглашение и принимает его", async ({ page, context, browser, baseURL }, info) => {
  await signIn(context, baseURL!, "captain");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/team");
  await expect(page.getByRole("list", { name: "Участники" })).toContainText("0 XP");
  const gear = page.getByRole("button", { name: "Настройки экипажа" });
  await gear.click();
  await page.getByRole("button", { name: "Пригласить гостя", exact: true }).click();
  const games = page.getByRole("dialog", { name: "Пригласить гостя" });
  await games.getByRole("button", { name: /Гостевой маршрут/ }).click();
  await games.getByRole("button", { name: "Назад" }).click();
  await games.getByRole("button", { name: /Гостевой маршрут/ }).click();
  const guestPicker = games;
  await guestPicker.getByLabel("@ник гостя").fill("crew_ui_signal2");
  await guestPicker.getByRole("button", { name: "Найти игрока" }).click();
  await expect(guestPicker.getByRole("button", { name: "Отправить приглашение" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("invite.png"), animations: "disabled", scale: "css" });
  await guestPicker.getByRole("button", { name: "Отправить приглашение" }).click();
  await expect(guestPicker.getByRole("status")).toContainText("Приглашение отправлено");
  await guestPicker.getByRole("link", { name: "Открыть состав" }).click();
  await expect(guestPicker).toBeHidden();
  await expect(page.getByText("Ждём ответа", { exact: true })).toBeVisible();

  const guest = await browser.newContext({ baseURL });
  try {
    await signIn(guest, baseURL!, "signal2");
    const inbox = await guest.newPage();
    await inbox.goto("/team");
    await inbox.getByRole("region", { name: "Гостевые приглашения" }).getByRole("link", { name: /Гостевой маршрут/ }).click();
    await inbox.getByRole("button", { name: "Принять", exact: true }).click();
    await expect(inbox.getByText("Вы подтвердили участие")).toBeVisible();
  } finally { await guest.close(); }
  await page.reload();
  await expect(page.getByText("Гость подтвердил участие", { exact: true })).toBeVisible();
});

test("капитан ищет игрока в шторке и повторяет запрос после сбоя", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!, "captain");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/team");
  const opener = page.getByRole("button", { name: "Пригласить игрока" });
  const gear = page.getByRole("button", { name: "Настройки экипажа" });
  await gear.click();
  const dialog = page.getByRole("dialog", { name: "Пригласить игрока" });
  const before = await gear.boundingBox();
  await opener.click();
  await expect(dialog).toBeVisible();
  expect(await gear.boundingBox()).toEqual(before);
  await expect(dialog).toHaveCSS("transform", "none");
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.width).toBe(390);
  expect(box.y + box.height).toBeCloseTo(844, 0);

  const route = "**/api/team/invite-search?*";
  await page.route(route, request => request.abort("internetdisconnected"), { times: 1 });
  const input = dialog.getByRole("searchbox", { name: "Поиск по нику" });
  await input.fill("@Crew_UI_Signal");
  await expect(dialog.getByRole("alert")).toContainText("Связь прервалась");
  await dialog.getByRole("button", { name: "Повторить поиск" }).click();
  const rows = dialog.getByRole("list", { name: "Найденные игроки" });
  for (const [index, nickname] of ["@crew_ui_signal", "@crew_ui_signal2", "@other_crew_ui_signal"].entries()) {
    await expect(rows.getByRole("button").nth(index)).toHaveAccessibleName(nickname);
  }
  await rows.getByRole("button", { name: "@crew_ui_signal", exact: true }).click();

  const request = async (route: import("@playwright/test").Route) => {
    if (route.request().headers()["next-action"]) await route.abort("internetdisconnected");
    else await route.fallback();
  };
  await page.route("**/team", request);
  const send = dialog.getByRole("button", { name: "Отправить приглашение" });
  await send.click();
  await expect(dialog.getByRole("alert")).toContainText("Связь прервалась");
  await expect(input).toHaveValue("@Crew_UI_Signal");
  await page.unroute("**/team", request);
  await send.click();
  await expect(dialog.getByRole("status")).toHaveText("Приглашение отправлено.");
  await expect(rows.getByRole("button", { name: /@crew_ui_signal Приглашение отправлено/ })).toBeDisabled();
  await dialog.getByRole("button", { name: "Закрыть" }).press("Escape");
  await expect(dialog).toBeHidden();
  await expect(gear).toBeFocused();
  await expect(page.getByText("@crew_ui_signal", { exact: true })).toBeVisible();
  await gear.click();
  await opener.click();
  await input.fill("crew_ui_signal");
  await expect(rows.getByRole("button", { name: /@crew_ui_signal Приглашение отправлено/ })).toBeDisabled();
  await expect(send).toBeDisabled();
});

test("заместитель редактирует карточку на отдельной странице, участнику доступ закрыт", async ({ page, context, baseURL }, info) => {
  await signIn(context, baseURL!, "deputy");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/team");
  const gear = page.getByRole("button", { name: "Настройки экипажа" });
  await gear.click();
  await expect(page.getByRole("button", { name: "Управление ролями" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Пригласить гостя" })).toBeVisible();
  await page.getByRole("link", { name: "Редактировать карточку" }).click();
  await expect(page).toHaveURL(/\/team\/edit$/);
  await expect(page.getByRole("heading", { name: "Карточка экипажа" })).toBeVisible();
  await page.getByLabel("Девиз").fill("Держим связь");
  const title = page.getByRole("combobox", { name: "Титул" });
  const earned = await title.isVisible();
  if (earned) {
    await title.click();
    await page.getByRole("option", { name: "Экипаж на связи" }).click();
  }
  await page.getByRole("radio", { name: "Завод №7" }).check();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await expect(page.getByRole("button", { name: "Сохранить карточку" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath("edit-" + width + ".png"), animations: "disabled", scale: "css" });
  }
  const buffer = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#d9ff43" } }).png().toBuffer();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Выбрать файл" }).click();
  await (await chooser).setFiles({ name: "emblem.png", mimeType: "image/png", buffer });
  await expect(page.getByText("emblem.png", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Эмблема экипажа" })).toHaveAttribute("src", /^blob:/);
  await page.getByRole("button", { name: "Сохранить карточку" }).click();
  await expect(page).toHaveURL(/\/team$/, { timeout: 15_000 });
  await expect(page.getByRole("status").filter({ hasText: "Карточка сохранена" })).toBeVisible();
  const crest = page.locator(".crew-hero .crew-crest img");
  await expect(crest).toBeVisible();
  await expect(crest).toHaveAttribute("src", /\/api\/team-picture\//);
  await expect(page.locator(".crew-hero").getByText("Держим связь", { exact: true })).toBeVisible();
  if (earned) await expect(page.locator(".crew-hero")).toContainText("Экипаж на связи");
  await expect(page.locator(".crew-hero > img")).toHaveAttribute("src", /factory-7/);
  await gear.click();
  await page.getByRole("link", { name: "Редактировать карточку" }).click();
  await expect(page.getByRole("radio", { name: "Завод №7" })).toBeChecked();
  if (earned) {
    await expect(title).toContainText("Экипаж на связи");
    await title.click();
    await page.getByRole("option", { name: "Без титула" }).click();
  }
  await page.getByRole("radio", { name: "Ночной город" }).check();
  await expect(page.getByLabel("Девиз")).toHaveValue("Держим связь");
  await page.getByRole("button", { name: "Убрать эмблему" }).click();
  await page.getByRole("button", { name: "Сохранить карточку" }).click();
  await expect(page).toHaveURL(/\/team$/, { timeout: 15_000 });
  await expect(crest).toHaveCount(0);

  await signIn(context, baseURL!, "member");
  await page.goto("/team/edit");
  await expect(page).toHaveURL(/\/team$/);
  await expect(gear).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Пригласить игрока" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Пригласить гостя" })).toHaveCount(0);
  const search = await page.request.get("/api/team/invite-search?q=crew_ui_signal");
  expect(search.status()).toBe(403);
});
