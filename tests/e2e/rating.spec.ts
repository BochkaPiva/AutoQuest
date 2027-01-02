import { expect, test } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

test("рейтинг сохраняет сезон и город, выделяет экипаж и помещается на телефоне", async ({ page, context, baseURL }) => {
  const cookies: { name: string; value: string }[] = [];
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
  });
  const login = await auth.auth.signInWithPassword({ email: "rating@example.test", password: "local-rating-only" });
  if (login.error) throw login.error;
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL!, httpOnly: true })));
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/rating");
  const season = page.getByRole("button", { name: /^Выбрать сезон/ });
  const seasonOptions = page.getByRole("list", { name: "Сезоны" });
  await expect(season).toBeEnabled();
  await season.press("Enter");
  await expect(seasonOptions).toBeVisible();
  await season.press("Escape");
  await expect(seasonOptions).toBeHidden();
  await expect(season).toBeFocused();
  await season.click();
  await seasonOptions.getByRole("link", { name: "Зима 2025/26" }).click();
  await expect(page).toHaveURL(/\/rating\?season=2025-12-01/);

  const table = page.getByRole("table", { name: "Командный зачёт" });
  const own = table.getByRole("row", { name: /Северный патруль/ });
  await expect(own).toContainText("Твой экипаж");
  const tied = table.getByRole("row", { name: /Дежурный экипаж/ });
  await expect(own.getByRole("cell").first()).toHaveText("1");
  await expect(tied.getByRole("cell").first()).toHaveText("1");
  const pinned = page.getByRole("region", { name: "Позиция твоего экипажа" });
  await expect(pinned).toContainText("1 из 2");
  await pinned.getByRole("button", { name: "Перейти к своей позиции" }).click();
  await expect(own).toBeFocused();

  const city = page.getByRole("button", { name: /^Город рейтинга/ });
  await city.click();
  const cities = page.getByRole("dialog", { name: "Город рейтинга" });
  await expect(cities).toBeVisible();
  await cities.evaluate(element => Promise.allSettled(element.getAnimations().map(animation => animation.finished)));
  const grip = (await cities.locator("[data-sheet-grip]").boundingBox())!;
  const grab = { x: grip.x + grip.width / 2, y: grip.y + 10 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x, grab.y + 28, { steps: 4 });
  await expect(cities).toHaveAttribute("data-dragging", "");
  await page.mouse.up();
  await expect(cities).not.toHaveAttribute("data-sheet-settling", "");
  await expect(cities).toBeVisible();
  const search = cities.getByRole("searchbox", { name: "Найти город" });
  await search.fill("нет такого города");
  await expect(cities.getByRole("status")).toHaveText("Город не найден");
  await search.fill("новос");
  await cities.getByRole("link", { name: "Новосибирск" }).click();
  await expect(page).toHaveURL(/city=novosibirsk&season=2025-12-01/);
  await expect(cities).toBeHidden();
  await expect(page.getByRole("heading", { name: "Пока нет результатов" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/rating\?season=2025-12-01$/);
  await expect(own).toBeVisible();

  await page.getByRole("link", { name: "Игроки", exact: true }).click();
  await expect(page).toHaveURL(/season=2025-12-01&tab=players$/);
  const personal = page.getByRole("table", { name: "Личный зачёт" });
  const ownPlayer = personal.getByRole("row", { name: /rating_player_qa/ });
  await expect(ownPlayer.getByRole("cell").first()).toHaveText("1");
  await expect(personal.getByRole("row").last().getByRole("cell").first()).toHaveText("1");
  await expect(ownPlayer.getByRole("cell").last()).toHaveText("3");
  await expect(ownPlayer).toContainText("Коды 3");
  await expect(ownPlayer.locator('[data-player-preview="rating_player_qa"] [data-backdrop]')).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Твоя позиция" })).toContainText("1 из 2");
  await city.click();
  await cities.getByRole("link", { name: "Новосибирск" }).click();
  await expect(page).toHaveURL(/city=novosibirsk&season=2025-12-01&tab=players$/);
  await expect(page.getByRole("heading", { name: "Пока нет результатов" })).toBeVisible();
  await page.goBack();
  await ownPlayer.getByRole("link", { name: /rating_player_qa/ }).click();
  const level = page.getByRole("button", { name: "Уровень 1", exact: true });
  await level.click();
  const hero = page.getByRole("region", { name: "Игровая карточка" });
  await expect(hero.getByText("Всего 80 XP")).toBeVisible();
  await expect(hero.getByText("Ещё 70 XP до уровня 2")).toBeVisible();
  await level.click();
  await hero.getByRole("link", { name: "Награды" }).click();
  await page.getByRole("button", { name: /^Первый след/ }).click();
  await expect(page.locator("#reward-preview h2")).toHaveText("Первый след");
  await expect(page.locator("#reward-preview").getByRole("link", { name: /На витрин/ })).toBeVisible();
  await page.getByRole("link", { name: "Назад", exact: true }).click();
  await hero.getByRole("link", { name: "Награды" }).click();
  await expect(page.getByRole("button", { name: /^Первый след/ })).toBeVisible();
  // Registration order varies with the fixture set. Check the six gameplay medals separately.
  await expect(page.locator("main section").filter({ has: page.locator("ul") })
    .filter({ hasNot: page.getByRole("heading", { name: "Памятные", exact: true }) })
    .getByText("Получена", { exact: true })).toHaveCount(6);
  await page.getByRole("link", { name: "Титулы", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Новичок/ })).toBeVisible();
  await expect(page.getByText("Текущий", { exact: true })).toBeVisible();
  await page.goto("/rating?season=2025-12-01");

  const rules = page.getByRole("button", { name: "Правила зачёта" });
  const rulesDialog = page.getByRole("dialog", { name: "Правила зачёта" });
  for (const [width, theme] of [[320, "dark"], [390, "light"], [1440, "dark"]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await rules.click();
    await expect(rulesDialog).toBeVisible();
    await expect(rulesDialog).toHaveCSS("transition-property", "none");
    const box = (await rulesDialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await rulesDialog.getByRole("button", { name: "Закрыть" }).click();
    await expect(rules).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.getByRole("navigation", { name: "Навигация" }).getByRole("link", { name: "Игры" }).click();
  await expect(page).toHaveURL(/\/games/);

  const gameCity = page.getByRole("button", { name: /^Город игр/ });
  const gameCities = page.getByRole("dialog", { name: "Город игр" });
  await expect(gameCity).toHaveText("Омск");
  await expect(page.getByRole("button", { name: "Активные" })).toBeVisible();
  await page.getByRole("button", { name: "Активные" }).click();
  await expect(page).toHaveURL(/\/games\?status=live$/);
  await page.setViewportSize({ width: 320, height: 780 });
  await gameCity.tap();
  await expect(gameCities).toBeVisible();
  await expect(gameCities.getByRole("button", { name: /Омск/ })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(gameCities).toBeHidden();
  await expect(gameCity).toBeFocused();
  const initialDocument = await page.evaluate(() => performance.timeOrigin);
  await context.setOffline(true);
  try {
    await gameCity.tap();
    await gameCities.getByRole("searchbox", { name: "Найти город" }).fill("новос");
    await gameCities.getByRole("button", { name: "Новосибирск" }).tap();
    await expect(gameCity).toHaveText("Новосибирск");
    await expect(page).toHaveURL(/status=live&city=novosibirsk$/);
    await expect(page.getByRole("button", { name: "Активные" })).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await gameCity.tap();
    await gameCities.getByRole("button", { name: "Все города" }).tap();
    await expect(gameCity).toHaveText("Все города");
    await expect(page).toHaveURL(/status=live&city=$/);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(initialDocument);
  } finally { await context.setOffline(false); }
  await page.goBack();
  await expect(page).toHaveURL(/status=live&city=novosibirsk$/);
  await expect(gameCity).toHaveText("Новосибирск");
  await page.goBack();
  await expect(page).toHaveURL(/\/games\?status=live$/);
  await expect(gameCity).toHaveText("Омск");
});
