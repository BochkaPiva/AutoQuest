import { expect, test } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

test("комната сохраняет коды без сети и подтверждает их после восстановления связи", async ({ page, context, baseURL }) => {
  const game = "d1150000-0000-4000-8000-000000000203";
  const cookies: { name: string; value: string }[] = [];
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
  });
  const login = await auth.auth.signInWithPassword({ email: "offline-room@example.test", password: "local-offline-room-only" });
  if (login.error) throw login.error;
  // The test server runs on HTTP loopback. WebKit requires HTTPS for the production Secure cookie.
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL!, httpOnly: true })));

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
  await expect(demo).toHaveCSS("caret-color", "rgba(0, 0, 0, 0)");

  await page.goto(`/games/${game}/room`);
  await expect(page.getByRole("heading", { name: "Проверка сигнала" })).toBeVisible();
  await page.getByText("Открытые задания", { exact: true }).click();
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
});
