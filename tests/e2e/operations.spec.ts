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

test("рабочее пространство раскрывается после проверки доступа и возвращает фильтр афиши", async ({ page, context }) => {
  const access = "**/api/workspace-access?*";
  const shift = page.locator(".workspace-shift");
  await page.goto("/games");
  await page.getByRole("button", { name: "Завершённые" }).click();
  await expect(page).toHaveURL(/\/games\?status=finished$/);
  const builder = page.getByRole("link", { name: "Организовать игру" });

  let deny!: () => void;
  const pendingAccess = new Promise<void>(resolve => { deny = resolve; });
  await page.route(access, async route => {
    await pendingAccess;
    await route.fulfill({ status: 403 });
  });
  await builder.click();
  await expect(shift).toBeVisible();
  await expect(page.getByText("Проверяем доступ…")).toBeVisible();
  await expect(shift).toBeHidden();
  deny();
  await expect(page.getByText("У тебя нет доступа к этому пространству.")).toBeVisible();
  await expect(builder).toBeFocused();
  await expect(page).toHaveURL(/\/games\?status=finished$/);
  await page.unroute(access);

  const allowed = page.waitForResponse(response => response.url().includes("/api/workspace-access?") && response.status() === 204);
  await builder.click();
  await allowed;
  await expect(page.getByRole("heading", { name: "Конструктор игр" })).toBeVisible();
  await expect(shift).toBeHidden();
  await page.getByRole("link", { name: "На платформу" }).click();
  await expect(page).toHaveURL(/\/games\?status=finished$/);
  await expect(shift).toBeHidden();
  await expect(page.getByRole("button", { name: "Завершённые" })).toHaveAttribute("aria-pressed", "true");

  await context.setOffline(true);
  await builder.click();
  await expect(page.getByText("Нет связи. Повтори переход после подключения.")).toBeVisible();
  await expect(shift).toBeHidden();
  await context.setOffline(false);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    const cover = document.querySelector(".workspace-shift")!;
    const changes = new MutationObserver(() => document.body.setAttribute("data-shift-played", ""));
    changes.observe(cover, { attributeFilter: ["hidden"] });
  });
  await builder.click();
  await expect(page.getByRole("heading", { name: "Конструктор игр" })).toBeVisible();
  await expect(page.locator("body[data-shift-played]")).toHaveCount(0);
});

test("панель уведомлений остаётся поверх текущего экрана", async ({ page }) => {
  for (const width of [393, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/account");
    const opener = page.getByRole("button", { name: "Уведомления", exact: true });
    await opener.click();
    const panel = page.getByRole("dialog", { name: "Уведомления" });
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL(/\/account$/);
    await expect(panel.getByRole("status")).toHaveText("Новых уведомлений нет");
    const settings = panel.getByRole("link", { name: "Настройки уведомлений" });
    const close = panel.getByRole("button", { name: "Закрыть уведомления" });
    await page.keyboard.press("Tab");
    await expect(settings).toBeFocused();
    const settingsBox = (await settings.boundingBox())!;
    const closeBox = (await close.boundingBox())!;
    expect(settingsBox.x + settingsBox.width).toBeLessThan(closeBox.x);
    await expect(close).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    expect(await panel.evaluate(dialog => dialog.matches(":modal"))).toBe(width < 900);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();
  }
});

test("медленный переход раскрывает фон без предыдущего экрана", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/operations/builder?*", async route => {
    if (route.request().headers().rsc !== "1") return route.continue();
    await held;
    await route.continue();
  });
  await page.goto("/games");
  await page.getByRole("link", { name: "Организовать игру" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-mz-outgoing", "");
  await expect(page.locator(".workspace-shift")).toBeHidden();
  await expect(page.getByText("Пространство ещё загружается…")).toBeVisible();
  await expect(page.locator(".app-content")).toHaveCSS("visibility", "hidden");
  release();
  await expect(page.getByRole("heading", { name: "Конструктор игр" })).toBeVisible();
  await expect(page.locator("html[data-mz-outgoing]")).toHaveCount(0);
});

test("конструктор сохраняет очередь правок и разрешает конфликт без перезагрузки", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/games");
  const builder = page.getByRole("link", { name: "Организовать игру" });
  await expect(builder).toBeVisible();
  const mobileLink = (await builder.boundingBox())!;
  expect(mobileLink.x + mobileLink.width).toBeLessThanOrEqual(320);
  expect(mobileLink.height).toBeGreaterThanOrEqual(44);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(builder).toBeVisible();
  await page.setViewportSize({ width: 393, height: 851 });
  await builder.click();
  await expect(page.getByRole("heading", { name: "Конструктор игр" })).toBeVisible();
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
  await second.close();
  await page.bringToFront();
  const restoredTimeOrigin = await page.evaluate(() => performance.timeOrigin);
  await title.fill("Правки первой вкладки");
  await expect(page.getByRole("status").getByText("Изменилась версия на сервере")).toBeVisible();
  await expect(title).toHaveValue("Правки первой вкладки");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Открыть версию с сервера" }).click();
  await expect(title).toHaveValue("Версия другой вкладки");
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(restoredTimeOrigin);
  await page.getByLabel("Территория игры").fill("Центр Омска");
  await page.getByLabel("Что взять с собой").fill("Фонарь\nЗапас батареек");
  const dock = page.locator(".builder-dock");
  const initialDockBottom = (await dock.boundingBox())!.y + (await dock.boundingBox())!.height;
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(async () => {
    const box = (await dock.boundingBox())!;
    return box.y + box.height;
  }).toBeCloseTo(initialDockBottom, 0);
  await dock.getByRole("button", { name: "Далее" }).click();
  await expect(page.getByRole("heading", { name: "Назначь старт и сбор" })).toBeFocused();
  await page.getByLabel("Начало игры").fill("2029-03-03T22:00");
  await page.getByLabel("Длительность, мин").fill("300");
  await page.getByLabel("Точка сбора", { exact: true }).fill("Парковка у вокзала");
  await page.getByText("Что писать в точке сбора?", { exact: true }).click();
  await expect(page.getByText("Этот текст появится в анонсе.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Когда закрыть заявки")).toHaveCount(0);
  await page.getByLabel("Закрыть заявки до старта").check();
  await page.getByLabel("Когда закрыть заявки").fill("2029-03-03T21:15");
  await page.getByLabel("Начало игры").fill("2029-03-03T23:00");
  await expect(page.getByLabel("Когда закрыть заявки")).toHaveValue("2029-03-03T21:15");
  await page.getByLabel("Закрыть заявки до старта").uncheck();
  await expect(page.getByRole("status").getByText("Сохранено", { exact: true })).toBeVisible();
  expect((await (await page.request.get(endpoint)).json()).payload.registrationClosesAt).toBe("2029-03-03T23:00");
  await dock.getByRole("button", { name: "Далее" }).click();
  await page.getByLabel("Принимать бонусы с пройденных этапов до конца игры").check();
  await page.getByRole("button", { name: "Карточка", exact: true }).click();
  await expect(page.getByRole("region", { name: "Подготовка к игре" })).toContainText("Центр Омска");
  await expect(page.getByRole("region", { name: "Предпросмотр афиши" })).toContainText("300 мин");
  await page.goBack();
  await expect(page.getByLabel("Принимать бонусы с пройденных этапов до конца игры")).toBeChecked();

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

  await page.getByRole("button", { name: "Точка и загадка", exact: true }).click();
  await page.getByLabel("Название или адрес точки").fill("Вокзал");
  await page.getByLabel("Ссылка на 2ГИС").fill("https://2gis.ru/omsk");
  await page.getByLabel("Открыть после загадки").check();
  await page.getByLabel("Загадка", { exact: true }).fill("Куда ехать?");
  await page.getByLabel(/Разбор для коменданта/).fill("Приватное доказательство решения");
  await page.getByRole("textbox", { name: "Вариант 1" }).fill("Вокзал");
  await page.getByRole("button", { name: "Добавить вариант" }).click();
  const variant = page.getByRole("textbox", { name: "Вариант 2" });
  await expect(variant).toBeFocused();
  await variant.fill(" ЖД  вокзал ");
  await page.getByRole("button", { name: "Добавить вариант" }).click();
  await page.getByRole("button", { name: "Удалить вариант 3" }).click();
  await expect(variant).toBeFocused();
  await expect(page.getByRole("status").getByText("Сохранено", { exact: true })).toBeVisible();
  const persisted = await page.request.get(endpoint);
  expect((await persisted.json()).payload.stages[0].answers).toEqual(["Вокзал", " ЖД  вокзал "]);

  await page.getByRole("button", { name: "Коды", exact: true }).click();
  await page.getByRole("button", { name: "Добавить код", exact: true }).click();
  await page.getByRole("textbox", { name: "Код 4", exact: true }).fill("TEST1");
  await page.getByRole("combobox", { name: "Класс кода 4" }).click();
  await expect(page.getByRole("option")).toHaveText(["A", "B", "G", "E", "N", "ABG"]);
  await page.getByRole("option", { name: "ABG", exact: true }).click();
  await page.getByRole("button", { name: "Сдача", exact: true }).click();
  await page.getByLabel(/^Порог основных кодов/).fill("2");
  await page.getByLabel("Доступно сливов").fill("1");
  await page.getByLabel("Штраф за слив, мин").fill("3");
  await page.getByRole("button", { name: "Подсказка", exact: true }).click();
  await page.getByRole("button", { name: "Добавить подсказку" }).click();
  await page.getByLabel("Задержка, сек").first().fill("0");
  await page.getByLabel("Текст подсказки").first().fill("Посмотри на расписание");
  await page.getByRole("button", { name: "Добавить подсказку" }).click();
  await page.getByRole("combobox", { name: "Отсчёт от открытия" }).nth(1).click();
  await page.getByRole("option", { name: "Поиска кодов" }).click();
  await page.getByLabel("Задержка, сек").nth(1).fill("0");
  await page.getByLabel("Текст подсказки").nth(1).fill("Посмотри на стойку");
  await expect(page.getByRole("status").getByText("Сохранено", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Прогон этапа", exact: true }).click();
  const preview = page.getByRole("region", { name: "Что видит игрок" });
  await expect(preview.getByText("Приватное доказательство решения")).toHaveCount(0);
  await expect(preview.getByRole("link", { name: "2ГИС" })).toHaveCount(0);
  await preview.getByRole("button", { name: /Подсказка 1/ }).click();
  await expect(preview.getByText("Посмотри на расписание")).toBeVisible();
  await expect(preview.getByRole("button", { name: /Подсказка 2/ })).toHaveCount(0);
  await preview.getByRole("textbox", { name: "Ответ" }).fill("ЖД вокзал");
  await preview.getByRole("button", { name: "Проверить ответ" }).click();
  await expect(preview.getByText("Ответ не подходит.")).toBeVisible();
  await preview.getByRole("textbox", { name: "Ответ" }).fill(" жд  ВОКЗАЛ ");
  await preview.getByRole("button", { name: "Проверить ответ" }).click();
  await expect(preview.getByRole("link", { name: "2ГИС" })).toHaveAttribute("href", "https://2gis.ru/omsk");
  await expect(preview.getByRole("link", { name: "Яндекс Карты" })).toHaveCount(0);
  await preview.getByRole("button", { name: "К поиску кодов" }).click();
  await expect(preview.getByRole("button", { name: /Подсказка 1/ })).toHaveCount(0);
  await preview.getByRole("button", { name: /Подсказка 2/ }).click();
  await expect(preview.getByText("Посмотри на стойку")).toBeVisible();
  await expect(preview.getByRole("button", { name: "Сдать локацию" })).toBeDisabled();
  await preview.getByRole("textbox", { name: "Код" }).fill("TEST1");
  await preview.getByRole("button", { name: "Проверить код" }).click();
  await preview.getByRole("button", { name: "Слить один код" }).click();
  await expect(preview.getByText("Сливов использовано: 1. Штраф +3 мин.")).toBeVisible();
  await preview.getByRole("button", { name: "Сдать локацию" }).click();
  await expect(preview.getByText("Этап пройден")).toBeVisible();
  await preview.getByRole("button", { name: "Завершить прогон" }).click();
  await expect(page.getByRole("heading", { name: "Прогон завершён" })).toBeVisible();
  await page.getByLabel("К редактору", { exact: true }).click();
  await page.getByRole("button", { name: "Действия с этапом" }).click();
  await page.getByRole("button", { name: "Дублировать этап" }).click();
  await expect(page.getByLabel("Название этапа")).toHaveValue("Площадка у радиовышки · копия");
  await expect(page.getByRole("status").getByText("Сохранено", { exact: true })).toBeVisible();
  const duplicate = await page.request.get(endpoint);
  const [original, copy] = (await duplicate.json()).payload.stages;
  expect(copy.codes.map((code: { difficulty: string }) => code.difficulty)).toEqual(["A", "A", "A", "ABG"]);
  expect(new Set([...original.codes, ...copy.codes].map((code: { value: string }) => code.value)).size).toBe(8);
  expect(copy.reviewSolution).toBe("Приватное доказательство решения");
  await page.getByRole("button", { name: "Прогон этапа", exact: true }).click();
  await page.getByRole("button", { name: "Начать прогон с начала" }).click();
  await preview.getByRole("textbox", { name: "Ответ" }).fill("Вокзал");
  await preview.getByRole("button", { name: "Проверить ответ" }).click();
  await preview.getByRole("button", { name: "К поиску кодов" }).click();
  await preview.getByRole("textbox", { name: "Код" }).fill("TEST1");
  await preview.getByRole("button", { name: "Проверить код" }).click();
  await preview.getByRole("button", { name: "Слить один код" }).click();
  await preview.getByRole("button", { name: "Сдать локацию" }).click();
  await preview.getByRole("button", { name: "Следующий этап" }).click();
  await expect(preview.getByRole("heading", { name: "Площадка у радиовышки · копия" })).toBeVisible();
  await expect(preview.getByRole("textbox", { name: "Ответ" })).toHaveValue("");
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
