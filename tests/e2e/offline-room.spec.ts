import { expect, test, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

const game = "d1150000-0000-4000-8000-000000000203";

async function signIn(context: BrowserContext, url: string, email: string, password: string) {
  const cookies: { name: string; value: string }[] = [];
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
  });
  const login = await auth.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  // The test server runs on HTTP loopback. WebKit requires HTTPS for the production Secure cookie.
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url, httpOnly: true })));
  return login.data.user.id;
}

test("комната сохраняет коды без сети и подтверждает их после восстановления связи", async ({ page, context, baseURL }) => {
  const player = await signIn(context, baseURL!, "offline-room@example.test", "local-offline-room-only");

  const viewport = page.viewportSize()!;
  await page.setViewportSize({ ...viewport, height: 520 });
  await page.goto("/account");
  const nav = page.getByRole("navigation", { name: "Разделы MADZONE" });
  await expect(nav.getByRole("link", { name: "Профиль" })).toHaveAttribute("aria-current", "page");
  const labels = await nav.locator("a > span:first-of-type").evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
  expect(new Set(labels).size).toBe(1);
  const top = (await nav.boundingBox())!.y;
  expect(await page.locator(".app-content").evaluate(elem => elem.scrollHeight)).toBeGreaterThan(top);
  await page.locator(".app-content").evaluate(elem => { elem.scrollTop = elem.scrollHeight; });
  await expect.poll(async () => (await nav.boundingBox())!.y).toBe(top);
  await expect.poll(() => page.locator(".app-content").evaluate(elem => elem.scrollTop)).toBeGreaterThan(0);

  await page.setViewportSize(viewport);
  await page.goto("/demo");
  const demo = page.getByLabel("Код", { exact: true });
  await demo.focus();
  await expect(demo).toHaveAttribute("inputmode", "numeric");
  await expect(demo).not.toHaveCSS("caret-color", "rgba(0, 0, 0, 0)");

  await page.goto(`/games/${game}`);
  const poll = page.waitForRequest(request => request.url().endsWith(`/api/games/${game}/room`));
  await page.getByRole("link", { name: "Игровая комната" }).click();
  await expect(page.getByRole("heading", { name: "Проверка сигнала" })).toBeVisible();
  expect((await poll).headers()["x-madzone-player"]).toBe(player);
  const call = page.getByRole("dialog", { name: "ШУМ вызывает" });
  await expect(call).toContainText("Проверьте эфир");
  await call.getByRole("button", { name: "Позже" }).click();
  await expect(call).not.toBeVisible();
  await expect(page.locator("summary").getByText("Второй канал", { exact: true })).toBeVisible();
  const standingsRequest = page.waitForRequest(request => request.url().endsWith(`/api/games/${game}/room?standings=1`));
  await page.getByRole("button", { name: "Рейтинг игры" }).click();
  expect((await standingsRequest).headers()["x-madzone-player"]).toBe(player);
  const dialog = page.getByRole("dialog", { name: "Рейтинг игры" });
  await expect(dialog).toContainText("Связь · приёмка");
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  const historyRequest = page.waitForRequest(request => request.url().endsWith(`/api/games/${game}/room?history=1`));
  await page.getByText("Открытые задания", { exact: true }).click();
  expect((await historyRequest).headers()["x-madzone-player"]).toBe(player);
  const history = page.locator(".room-played-history");
  await history.getByText("1. Проверка сигнала", { exact: true }).click();
  await expect(history.getByText("Найдите контрольные коды.", { exact: true })).toBeVisible();
  await history.getByText("Открытые задания", { exact: true }).click();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.getByLabel("Код", { exact: true }).fill("OF001");
  await page.getByRole("button", { name: "Сохранить код" }).click();
  await expect(page.getByText("В очереди: 1. Зачёт подтвердит сервер.")).toBeVisible();
  await expect(page.getByLabel("Коды этапа")).toContainText("0/3");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Нет связи" })).toBeVisible();
  await page.getByLabel("Код этапа 1").fill("OF002");
  await page.getByRole("button", { name: "Сохранить код" }).click();
  await expect(page.getByText("Ждут проверки: 2. Проверим, когда вернётся связь.")).toBeVisible();
  await page.getByLabel("Код этапа 1").fill("OF00B");
  await page.getByRole("button", { name: "Сохранить код" }).click();

  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Проверка сигнала" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel("Коды этапа")).toContainText("2/3");
  await expect(call).not.toBeVisible();
  await expect(page.getByText(/В очереди:/)).toHaveCount(0);
  await expect(page.getByText(/OF001 · Код зачтён/)).toBeVisible();
  await expect(page.getByText(/OF002 · Код зачтён/)).toBeVisible();
  await expect(page.getByText(/OF00B · Код не подошёл/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/OF001 · Код зачтён/)).toBeVisible();
  await expect(page.getByText(/OF00B · Код не подошёл/)).toBeVisible();
  await page.getByLabel("Код", { exact: true }).fill("OF001");
  await page.getByRole("button", { name: "Проверить код" }).click();
  await expect(page.getByText("Этот код уже зачтён.")).toBeVisible();
  await expect(page.getByLabel("Коды этапа")).toContainText("2/3");
  await page.getByLabel("Код", { exact: true }).fill("OF003");
  await page.getByRole("button", { name: "Проверить код" }).click();
  await expect(page.getByRole("heading", { name: "Маршрут пройден" })).toBeVisible();
  await expect(page.getByLabel("Вклад игроков")).toContainText("Коды 3");
  await page.getByRole("link", { name: "Итоги игры" }).click();
  await expect(page.getByText("Игра ещё продолжается.")).toBeVisible();
  // The participant sees the provisional standings before the game ends.
  await expect(page.getByRole("table", { name: "Места экипажей" })).toContainText("Связь · приёмка");
  await page.getByRole("link", { name: "Назад", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Маршрут пройден" })).toBeVisible();
  await context.clearCookies();
  await expect(page.getByRole("heading", { name: "Доступ к комнате закрыт" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel("Вклад игроков")).toHaveCount(0);
  await expect(page.getByText(/OF001/)).toHaveCount(0);
});

test("зрителю активной игры анонс не предлагает закрытую комнату", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!, "rating@example.test", "local-rating-only");
  await page.goto(`/games/${game}`);
  await expect(page.getByText("Комната открыта участникам утверждённого состава.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Игровая комната" })).toHaveCount(0);
  expect((await page.request.get(`/api/games/${game}/room`)).status()).toBe(403);
  expect((await page.request.get(`/api/games/${game}/room?history=1`)).status()).toBe(403);
  await page.getByRole("link", { name: "К афише" }).click();
  await expect(page).toHaveURL(/\/games$/);
});
