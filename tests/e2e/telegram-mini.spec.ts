import { createHmac } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { expect, test, type Page } from "@playwright/test";

const active = "d1150000-0000-4000-8000-000000000804";
const upcoming = "d1150000-0000-4000-8000-000000000805";
const memberChat = 852000001;
const observerChat = 852000002;
const token = process.env.TELEGRAM_BOT_TOKEN;
test.skip(process.env.TELEGRAM_MINI_APP_ENABLED !== "true" || !token, "Enable the Mini App with a local synthetic bot token and fixtures.");

function signedLaunch(id: number, options?: { game?: string; age?: number }) {
  const data = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000) - (options?.age ?? 0)),
    user: JSON.stringify({ id, first_name: "Тест" }),
    signature: "test_signature",
  });
  if (options?.game) data.set("start_param", `game_${options.game}`);
  data.sort();
  const secret = createHmac("sha256", "WebAppData").update(token!).digest();
  const hash = createHmac("sha256", secret).update(Array.from(data, ([key, value]) => `${key}=${value}`).join("\n")).digest("hex");
  data.set("hash", hash);
  return data.toString();
}

async function openMini(page: Page, initData: string, colorScheme = "dark") {
  await page.route(/telegram\.org\/js\/telegram-web-app\.js/, route => route.fulfill({
    contentType: "application/javascript",
    headers: { "cache-control": "no-store" },
    body: `window.Telegram = { WebApp: { initData: ${JSON.stringify(initData)}, colorScheme: ${JSON.stringify(colorScheme)},
      ready() {}, expand() {}, setHeaderColor() {}, setBackgroundColor() {} } };`,
  }));
  await page.goto("/mini-app");
}

test("Telegram Mini App открывает общий зачёт и восстанавливает отправку без сети", async ({ page, context, browser, baseURL }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let releaseLaunch!: () => void;
  const launch = new Promise<void>(resolve => { releaseLaunch = resolve; });
  await page.route("**/api/telegram/mini-session", async route => {
    await launch;
    await route.continue();
  }, { times: 1 });
  try {
    await openMini(page, signedLaunch(memberChat));
    const splash = page.getByRole("main");
    await expect(splash.getByRole("status")).toHaveText("Загружаем игры MADZONE…");
    await expect(splash.getByRole("heading")).toHaveCount(0);
    await expect(splash.locator(".mini-splash-mark")).toBeVisible();
    await page.screenshot({ path: info.outputPath("mini-splash.png") });
  } finally { releaseLaunch(); }
  await expect(page).toHaveURL(/\/mini-app\/games$/, { timeout: 15_000 });
  await expect(page.locator(".mini-splash")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Игры", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Следующий выход" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Разделы MADZONE" })).toBeHidden();
  await page.screenshot({ path: info.outputPath("mini-catalog.png") });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("article").filter({ hasText: "Сигнал в тоннеле" }).getByRole("link", { name: "Открыть комнату" }).click();
  await expect(page.getByRole("heading", { name: "Найди код сигнала" })).toBeVisible();
  await expect(page.getByLabel("Коды этапа")).toContainText("0/3");
  await page.screenshot({ path: info.outputPath("mini-room.png") });
  await context.setOffline(true);
  await expect(page.getByText("Нет связи", { exact: true })).toBeVisible();
  await page.getByLabel("Код", { exact: true }).fill("TG001");
  await page.getByRole("button", { name: "Сохранить код" }).click();
  await expect(page.getByText("В очереди: 1. Зачёт подтвердит сервер.")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByLabel("Коды этапа")).toContainText("1/3", { timeout: 15_000 });

  const cookies: { name: string; value: string }[] = [];
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
  });
  const login = await auth.auth.signInWithPassword({ email: "mini-player@example.test", password: "local-mini-player-only" });
  if (login.error) throw login.error;
  const webContext = await browser.newContext({ baseURL });
  await webContext.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL!, httpOnly: true })));
  const web = await webContext.newPage();
  const hydrated = web.waitForResponse(response => response.url().endsWith(`/api/games/${active}/room`) && response.ok());
  await web.goto(`/games/${active}/room`);
  await hydrated;
  await expect(web.getByLabel("Коды этапа")).toContainText("1/3");
  await web.getByLabel("Код", { exact: true }).fill("TG001");
  await web.getByRole("button", { name: "Проверить код" }).click();
  await expect(web.getByText("Этот код уже зачтён.")).toBeVisible();
  await expect(web.getByLabel("Коды этапа")).toContainText("1/3");
  await webContext.close();

  await page.goto(`/mini-app/games/${upcoming}`);
  await expect(page.getByRole("heading", { name: "Комната пока недоступна" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Закрыто до старта" })).toHaveCount(0);
});

test("Telegram Mini App закрывает комнату постороннему и ограничивает сессию", async ({ page }, info) => {
  await openMini(page, signedLaunch(observerChat, { game: active }), "light");
  await expect(page.getByRole("heading", { name: "Комната пока недоступна" })).toBeVisible();
  expect((await page.request.get(`/api/games/${active}/room?mini=1`)).status()).toBe(403);
  expect((await page.request.get(`/api/games/${active}/room`)).status()).toBe(401);
  await page.getByRole("link", { name: "К афише" }).click();
  await expect(page.getByRole("heading", { name: "Пока нет активной игры" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Открыть комнату" })).toHaveCount(0);
  await expect(page.locator(".mini-app-surface")).toHaveCSS("color-scheme", "light");
  await page.screenshot({ path: info.outputPath("mini-observer-light.png") });
});

test("Telegram Mini App отклоняет просроченную подпись, чужой Origin и неподключённый профиль", async ({ page, context, baseURL }) => {
  await openMini(page, signedLaunch(memberChat, { age: 310 }));
  await expect(page.getByRole("heading", { name: "Открой заново" })).toBeVisible();
  const headers = { origin: baseURL!, "content-type": "text/plain" };
  expect((await page.request.post("/api/telegram/mini-session", {
    headers, data: signedLaunch(memberChat).replace("852000001", "852000002"),
  })).status()).toBe(401);
  expect((await page.request.post("/api/telegram/mini-session", {
    headers: { ...headers, origin: "https://example.test" }, data: signedLaunch(memberChat),
  })).status()).toBe(403);
  const unlinked = await context.newPage();
  await openMini(unlinked, signedLaunch(852000099));
  await expect(unlinked.getByRole("link", { name: "Подключить в профиле" })).toBeVisible();
  const browser = await context.newPage();
  await openMini(browser, "");
  await expect(browser.getByRole("link", { name: "Открыть ШУМа" })).toHaveAttribute("href", "https://t.me/MadzoneShumBot");
});
