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

test("капитан приглашает гостя из команды, гость видит приглашение и принимает его", async ({ page, context, browser, baseURL }) => {
  await signIn(context, baseURL!, "captain");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/team");
  await expect(page.getByRole("list", { name: "Участники" })).toContainText("0 XP");
  await page.getByRole("button", { name: "Пригласить гостя", exact: true }).click();
  const games = page.getByRole("dialog", { name: "Пригласить гостя" });
  await games.getByRole("link", { name: /Гостевой маршрут/ }).click();
  await expect(page).toHaveURL(/\/roster\?tab=guests$/);
  await expect(page.getByRole("button", { name: /^Гости/ }).first()).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Пригласить гостя", exact: true }).click();
  const guestPicker = page.getByRole("dialog", { name: "Пригласить гостя" });
  await guestPicker.getByLabel("@ник гостя").fill("crew_ui_signal2");
  await guestPicker.getByRole("button", { name: "Найти игрока" }).click();
  await guestPicker.getByRole("button", { name: "Отправить приглашение" }).click();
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
  const openerGeometry = page.locator("button[aria-haspopup='dialog']").filter({ hasText: "Пригласить игрока" });
  const dialog = page.getByRole("dialog", { name: "Пригласить игрока" });
  await opener.scrollIntoViewIfNeeded();
  const before = await openerGeometry.boundingBox();
  await opener.click();
  await expect(dialog).toBeVisible();
  expect(await openerGeometry.boundingBox()).toEqual(before);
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
  await expect(opener).toBeFocused();
  await expect(page.getByText("@crew_ui_signal", { exact: true })).toBeVisible();
  await opener.click();
  await input.fill("crew_ui_signal");
  await expect(rows.getByRole("button", { name: /@crew_ui_signal Приглашение отправлено/ })).toBeDisabled();
  await expect(send).toBeDisabled();
});

test("заместитель редактирует карточку на отдельной странице, участнику доступ закрыт", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!, "deputy");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/team");
  await expect(page.getByRole("button", { name: "Управление ролями" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Пригласить гостя" })).toBeVisible();
  await page.getByRole("link", { name: "Редактировать карточку" }).click();
  await expect(page).toHaveURL(/\/team\/edit$/);
  await expect(page.getByRole("heading", { name: "Карточка экипажа" })).toBeVisible();
  await page.getByLabel("Девиз").fill("Держим связь");
  const buffer = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#d9ff43" } }).png().toBuffer();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Выбрать файл" }).click();
  await (await chooser).setFiles({ name: "emblem.png", mimeType: "image/png", buffer });
  await expect(page.getByText("emblem.png", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Эмблема экипажа" })).toHaveAttribute("src", /^blob:/);
  await page.getByRole("button", { name: "Сохранить карточку" }).click();
  await expect(page).toHaveURL(/\/team\?card=saved$/, { timeout: 15_000 });
  await expect(page.getByRole("status").filter({ hasText: "Карточка сохранена" })).toBeVisible();
  const crest = page.locator(".crew-hero .crew-crest img");
  await expect(crest).toBeVisible();
  await expect(crest).toHaveAttribute("src", /\/api\/team-picture\//);
  await expect(page.locator(".crew-hero").getByText("Держим связь", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Редактировать карточку" }).click();
  await expect(page.getByLabel("Девиз")).toHaveValue("Держим связь");
  await page.getByRole("button", { name: "Убрать эмблему" }).click();
  await page.getByRole("button", { name: "Сохранить карточку" }).click();
  await expect(page).toHaveURL(/\/team\?card=saved$/, { timeout: 15_000 });
  await expect(crest).toHaveCount(0);

  await signIn(context, baseURL!, "member");
  await page.goto("/team/edit");
  await expect(page).toHaveURL(/\/team$/);
  await expect(page.getByRole("link", { name: "Редактировать карточку" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Пригласить игрока" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Пригласить гостя" })).toHaveCount(0);
  const search = await page.request.get("/api/team/invite-search?q=crew_ui_signal");
  expect(search.status()).toBe(403);
});
