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

  await page.goto("/demo");
  const demo = page.getByLabel("Код", { exact: true });
  await demo.focus();
  await expect(demo).toHaveCSS("caret-color", "rgba(0, 0, 0, 0)");

  await page.goto(`/games/${game}/room`);
  await expect(page.getByRole("heading", { name: "Проверка сигнала" })).toBeVisible();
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
  await expect(page.getByText("Код сохранён. В очереди: 2.")).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Проверка сигнала" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel("Коды этапа")).toContainText("2/3");
  await expect(page.getByText(/В очереди:/)).toHaveCount(0);
  await page.getByLabel("Код", { exact: true }).fill("OF001");
  await page.getByRole("button", { name: "Проверить код" }).click();
  await expect(page.getByText("Этот код уже зачтён.")).toBeVisible();
  await expect(page.getByLabel("Коды этапа")).toContainText("2/3");
});
