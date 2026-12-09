import { expect, test } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

const game = "d1150000-0000-4000-8000-000000000203";

test.beforeEach(async ({ context, baseURL }) => {
  const cookies: { name: string; value: string }[] = [];
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
  });
  const login = await auth.auth.signInWithPassword({ email: "offline-room@example.test", password: "local-offline-room-only" });
  if (login.error) throw login.error;
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL!, httpOnly: true })));
});

test("конструктор сохраняет очередь правок и разрешает конфликт без перезагрузки", async ({ page, context }) => {
  await page.goto("/operations/builder");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
  const draftUrl = page.url();
  const endpoint = `/api${new URL(draftUrl).pathname}`;
  const title = page.getByLabel("Название игры", { exact: true });
  await expect(title).toBeEnabled();
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);

  // The server commits the first write, but the reply never reaches the browser.
  let releaseReply!: () => void;
  const holdReply = new Promise<void>(resolve => { releaseReply = resolve; });
  let firstVersion: number | undefined;
  const writes: number[] = [];
  await page.route(endpoint, async route => {
    if (route.request().method() !== "PATCH") return route.continue();
    writes.push(route.request().postDataJSON().version);
    if (writes.length !== 1) return route.continue();
    const response = await route.fetch();
    firstVersion = (await response.json()).version ?? -response.status();
    await holdReply;
    await route.abort();
  });
  await title.fill("Ночной маршрут");
  await expect.poll(() => firstVersion).toBe(2);
  await title.fill("Ночной маршрут на набережной");
  await expect(title).toBeFocused();
  expect(writes).toEqual([1]);
  releaseReply();
  await expect(page.getByRole("status").getByText("Сохранено", { exact: true })).toBeVisible({ timeout: 12_000 });
  expect(writes).toEqual([1, 1, 2]);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);

  await context.setOffline(true);
  await title.fill("Маршрут без связи");
  await expect(page.getByRole("status").getByText(/правки сохранены на устройстве/i)).toBeVisible();
  await page.unroute(endpoint);
  await page.route(endpoint, route => route.request().method() === "PATCH"
    ? route.fulfill({ status: 503, json: { error: "unavailable" } }) : route.continue());
  await context.setOffline(false);
  await page.reload();
  await expect(title).toBeEnabled();
  await expect(title).toHaveValue("Маршрут без связи");
  await page.unroute(endpoint);
  await expect(page.getByRole("status").getByText("Сохранено", { exact: true })).toBeVisible({ timeout: 12_000 });

  const second = await context.newPage();
  await second.goto(draftUrl);
  await second.getByLabel("Название игры", { exact: true }).fill("Версия другой вкладки");
  await expect(second.getByRole("status").getByText("Сохранено", { exact: true })).toBeVisible();
  const restoredTimeOrigin = await page.evaluate(() => performance.timeOrigin);
  await title.fill("Правки первой вкладки");
  await expect(page.getByRole("status").getByText("Изменилась версия на сервере")).toBeVisible();
  await expect(title).toHaveValue("Правки первой вкладки");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Открыть версию с сервера" }).click();
  await expect(title).toHaveValue("Версия другой вкладки");
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(restoredTimeOrigin);

  await page.getByRole("button", { name: "Маршрут · 0" }).click();
  await page.getByRole("button", { name: "Добавить этап" }).click();
  await page.getByRole("button", { name: /Короткая остановка/ }).click();
  const stage = page.getByLabel("Название этапа", { exact: true });
  await stage.fill("Площадка у радиовышки");
  await expect(page.getByRole("status").getByText("Сохранено", { exact: true })).toBeVisible();
  await expect(stage).toBeFocused();
  const saved = await page.request.get(endpoint);
  expect(saved.ok()).toBe(true);
  expect((await saved.json()).payload.stages[0].title).toBe("Площадка у радиовышки");
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(restoredTimeOrigin);
});

test("пульт обновляет данные в фоне и сохраняет ввод при потере связи", async ({ page, context }) => {
  const endpoint = `/api/operations/${game}`;
  const received = page.waitForResponse(response => response.url().endsWith(endpoint) && response.ok());
  await page.goto(`/operations/${game}?view=send`);
  const message = page.getByPlaceholder("Текст сообщения");
  await message.fill("Текст диспетчера");
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const response = await received;
  expect((await response.json()).workspace.snapshotAt).toBeGreaterThan(0);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  await expect(message).toBeFocused();
  await expect(message).toHaveValue("Текст диспетчера");

  await context.setOffline(true);
  await expect(page.getByText("Нет связи", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Отправить", exact: true })).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByText("Связь", { exact: true })).toBeVisible();
  await expect(message).toHaveValue("Текст диспетчера");
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
});
