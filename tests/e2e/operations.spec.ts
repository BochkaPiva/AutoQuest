import { expect, test } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { readFile } from "node:fs/promises";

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
  await page.goto("/operations");
  await expect(page.getByRole("link", { name: /Контроль связи/ })).toBeVisible();
  expect((await page.request.get(`/api/workspace-access?path=/operations/${game}`)).status()).toBe(204);
  await page.goto("/games");
  expect((await page.request.get("/api/workspace-access?path=%2Foperations%2Fbuilder")).status()).toBe(204);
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
  await page.getByRole("button", { name: "Закрыть сообщение" }).click();

  const allowed = page.waitForResponse(response => response.url().includes("/api/workspace-access?") && response.status() === 204,
    { timeout: 12_000 });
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
  await page.getByRole("button", { name: "Закрыть сообщение" }).click();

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
    await expect(panel.locator(".notification-empty, .notification-items > ul")).toBeVisible();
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
  const loading = page.getByRole("status").filter({ hasText: "Пространство ещё загружается…" });
  await expect(loading).toBeVisible();
  await expect(loading.locator("img")).toHaveAttribute("src", "/brand/monogram.webp");
  await expect(loading.locator(".workspace-loading-track")).toBeVisible();
  await expect(page.locator(".app-content")).toHaveCSS("visibility", "hidden");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await loading.locator(".workspace-loading-track").evaluate(element =>
    getComputedStyle(element, "::before").animationName)).toBe("none");
  release();
  await expect(page.getByRole("heading", { name: "Конструктор игр" })).toBeVisible();
  await expect(page.locator("html[data-mz-outgoing]")).toHaveCount(0);
  await expect(loading).toHaveCount(0);
});

test("конструктор сохраняет очередь правок и разрешает конфликт без перезагрузки", async ({ page, context }, info) => {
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
  await page.locator(".builder-scroll").evaluate(element => element.scrollTo({ top: element.scrollHeight, behavior: "instant" }));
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
  const card = page.locator(".builder-card-review .game-card");
  await expect(card.locator("img")).toHaveAttribute("src", /night-/);
  await card.screenshot({ path: info.outputPath("builder-card.png"), animations: "disabled" });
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
  const generatedStop = (await saved.json()).payload.stages[0];
  expect(generatedStop.title).toBe("Площадка у радиовышки");
  expect(generatedStop.codes).toHaveLength(3);
  for (const { value } of generatedStop.codes) expect(value).toMatch(/^[0-9]{5}$/);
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
  await page.getByRole("textbox", { name: "Код 4", exact: true }).fill("001");
  await page.getByRole("combobox", { name: "Класс кода 4" }).click();
  await expect(page.getByRole("option")).toHaveText(["A", "B", "G", "E", "N", "ABG"]);
  await page.getByRole("option", { name: "ABG", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^${generatedStop.codes[0].value} Класс A`) }).click();
  await page.getByRole("combobox", { name: "Класс кода 1" }).click();
  await page.getByRole("option", { name: "N", exact: true }).click();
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
  await expect(preview.locator(".route-steps [data-step=current]")).toHaveText("1");
  await page.locator(".builder-run-screen").screenshot({ path: info.outputPath("point.png"), animations: "disabled" });
  await preview.getByRole("button", { name: "К поиску кодов" }).click();
  await expect(preview.getByRole("button", { name: /Подсказка 1/ })).toHaveCount(0);
  await preview.getByRole("button", { name: /Подсказка 2/ }).click();
  await expect(preview.getByText("Посмотри на стойку")).toBeVisible();
  await expect(preview.getByRole("button", { name: "Сдать локацию" })).toBeDisabled();
  await preview.getByRole("textbox", { name: "Код" }).fill("001");
  await preview.getByRole("button", { name: "Проверить код" }).click();
  const skip = preview.getByRole("button", { name: "Слить один код" });
  const check = preview.getByRole("button", { name: "Проверить код" });
  const complete = preview.getByRole("button", { name: "Сдать локацию" });
  const checkBox = (await check.boundingBox())!;
  const skipBox = (await skip.boundingBox())!;
  expect(skipBox.y - checkBox.y - checkBox.height).toBeGreaterThan(32);
  expect((await complete.boundingBox())!.y).toBeGreaterThan(skipBox.y + skipBox.height);
  await skip.click();
  const confirmSkip = preview.getByRole("dialog", { name: "Слить один код" });
  await expect(confirmSkip).toContainText("Штраф +3 мин");
  await confirmSkip.getByRole("button", { name: "Отмена" }).click();
  await expect(complete).toBeDisabled();
  await expect(preview.getByText(/Сливов использовано/)).toHaveCount(0);
  await skip.click();
  await confirmSkip.getByRole("button", { name: "Подтвердить" }).click();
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
  expect(copy.codes.map((code: { difficulty: string }) => code.difficulty)).toEqual(["N", "A", "A", "ABG"]);
  expect(original.codes[0].value).toBe(generatedStop.codes[0].value);
  expect(copy.codes[0].value).toMatch(/^[0-9]{5}$/);
  for (const { value } of copy.codes.slice(1)) expect(value).toMatch(/^[0-9]{3,7}$/);
  expect(new Set([...original.codes, ...copy.codes].map((code: { value: string }) => code.value)).size).toBe(8);
  expect(copy.reviewSolution).toBe("Приватное доказательство решения");
  await page.getByRole("button", { name: "Прогон этапа", exact: true }).click();
  await page.getByRole("button", { name: "Начать прогон с начала" }).click();
  await preview.getByRole("textbox", { name: "Ответ" }).fill("Вокзал");
  await preview.getByRole("button", { name: "Проверить ответ" }).click();
  await page.locator(".builder-run-screen").screenshot({ path: info.outputPath("route.png"), animations: "disabled" });
  await preview.getByRole("button", { name: "К поиску кодов" }).click();
  await preview.getByRole("textbox", { name: "Код" }).fill("001");
  await preview.getByRole("button", { name: "Проверить код" }).click();
  await skip.click();
  await confirmSkip.getByRole("button", { name: "Подтвердить" }).click();
  await preview.getByRole("button", { name: "Сдать локацию" }).click();
  await preview.getByRole("button", { name: "Следующий этап" }).click();
  await expect(preview.getByRole("heading", { name: "Площадка у радиовышки · копия" })).toBeVisible();
  await expect(preview.getByRole("textbox", { name: "Ответ" })).toHaveValue("");
});

test("шторка нового этапа движется за пальцем и удерживает маршрут на месте", async ({ page, context, browserName }, info) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto("/operations/builder");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
  await page.getByRole("button", { name: "Маршрут · 0" }).click();
  const opener = page.getByRole("button", { name: "Добавить этап" });
  const background = page.locator(".builder-top");
  const scroller = page.locator(".builder-scroll");
  await page.addStyleTag({ content: ".builder-workspace { min-height: 135vh }" });
  await opener.scrollIntoViewIfNeeded();
  await scroller.evaluate(element => element.scrollTo({ top: 66, behavior: "instant" }));
  const scrollTop = await scroller.evaluate(element => element.scrollTop);
  expect(scrollTop).toBeGreaterThan(0);
  const before = (await background.boundingBox())!.y;
  await opener.click();
  const sheet = page.getByRole("dialog", { name: "Новый этап" });
  await expect(sheet).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-dialog-locked", "");
  await sheet.evaluate(element => Promise.allSettled(element.getAnimations().map(animation => animation.finished)));
  const settledY = (await sheet.boundingBox())!.y;
  expect((await background.boundingBox())!.y).toBeCloseTo(before, 0);
  const grip = (await sheet.locator("[data-sheet-grip]").boundingBox())!;
  const x = Math.round(grip.x + grip.width / 2);
  const y = Math.round(grip.y + 12);
  const touch = browserName === "chromium" ? await context.newCDPSession(page) : null;

  async function drag(distance: number, title = false) {
    const header = title && touch ? await sheet.getByRole("heading").boundingBox() : null;
    const startX = header ? Math.round(header.x + 24) : x;
    const startY = header ? Math.round(header.y + 10) : y;
    if (touch) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: startX, y: startY }] });
      for (let step = 1; step <= 4; step++) {
        await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: startX, y: startY + distance * step / 4 }] });
      }
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + distance, { steps: 4 });
    }
    await expect(sheet).toHaveAttribute("data-dragging", "");
    expect((await sheet.boundingBox())!.y).toBeCloseTo(settledY + distance, 0);
    expect((await background.boundingBox())!.y).toBeCloseTo(before, 0);
    if (title) await page.screenshot({ path: info.outputPath("builder-drag.png") });
    if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else await page.mouse.up();
  }

  if (touch) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: 120 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: 180 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect((await background.boundingBox())!.y).toBeCloseTo(before, 0);
  }
  await drag(28, true);
  await expect(sheet).toBeVisible();
  await expect.poll(async () => (await sheet.boundingBox())!.y).toBeCloseTo(settledY, 0);
  await drag(125);
  await expect(sheet).toBeHidden();
  await expect(page.locator("html")).not.toHaveAttribute("data-dialog-locked", "");
  await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBeCloseTo(scrollTop, 0);
  await expect(opener).toBeFocused();
  await opener.click();
  await sheet.getByRole("button", { name: /Короткая остановка/ }).click();
  await expect(page.getByLabel("Название этапа")).toBeVisible();
});

test("панель действий остаётся у края экрана при прокрутке списка кодов", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.goto("/operations/builder");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
  await page.getByRole("button", { name: "Маршрут · 0" }).click();
  await page.getByRole("button", { name: "Добавить этап" }).click();
  await page.getByRole("button", { name: /Локация с загадкой/ }).click();
  await page.getByRole("button", { name: "Коды", exact: true }).click();
  const plan = page.getByRole("spinbutton", { name: "План класса B", exact: true });
  await plan.fill("24");
  await page.getByRole("button", { name: "Догенерировать · 24" }).click();
  await expect(page.getByRole("status").getByText("Сохранено", { exact: true })).toBeVisible();

  const scroller = page.locator(".builder-scroll");
  const bottomOf = async (item: ReturnType<typeof page.locator>) => {
    const box = (await item.boundingBox())!;
    return box.y + box.height;
  };
  const dock = page.locator(".builder-dock");
  const bottom = () => bottomOf(dock);
  const setViewport = (height: number, offset: number) => page.evaluate(({ height, offset }) => {
    const viewport = window.visualViewport!;
    Object.defineProperties(viewport, {
      height: { configurable: true, get: () => height },
      offsetTop: { configurable: true, get: () => offset },
    });
    viewport.dispatchEvent(new Event("scroll"));
    viewport.dispatchEvent(new Event("resize"));
  }, { height, offset });

  for (const [top, height, offset] of [[420, 678, 11], [950, 704, 0], [240, 665, 21]]) {
    await scroller.evaluate((element, position) => element.scrollTo({ top: position, behavior: "instant" }), top);
    expect(await scroller.evaluate(element => element.scrollTop)).toBe(top);
    await setViewport(height, offset);
    await expect.poll(bottom).toBeCloseTo(740, 0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }

  await plan.focus();
  await setViewport(448, 35);
  await expect.poll(bottom).toBeCloseTo(448, 0);
  await plan.blur();
  await expect.poll(bottom).toBeCloseTo(740, 0);
  await page.getByRole("button", { name: "Список кодов" }).click();
  const sheet = page.getByRole("dialog", { name: "Список кодов" });
  await expect(sheet).toBeVisible();
  await expect.poll(() => bottomOf(sheet)).toBeCloseTo(740, 0);
  const savedTop = await scroller.evaluate(element => element.scrollTop);
  await sheet.getByRole("button", { name: "Закрыть список кодов" }).click();
  await expect(sheet).toBeHidden();
  expect(await scroller.evaluate(element => element.scrollTop)).toBe(savedTop);
  await expect.poll(bottom).toBeCloseTo(740, 0);
});

test("план кодов сохраняет выпущенное и выгружает печатную ведомость", async ({ page, context, browserName }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/operations/builder");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
  const endpoint = `/api${new URL(page.url()).pathname}`;
  const readStages = async () => (await (await page.request.get(endpoint)).json()).payload.stages;
  const saved = page.getByRole("status").getByText("Сохранено", { exact: true });
  await page.getByLabel("Название игры", { exact: true }).fill("Печатный маршрут");
  await page.getByRole("button", { name: "Старт", exact: true }).click();
  const start = page.getByLabel("Начало игры");
  await start.fill("2029-03-03T22:00");
  await page.getByLabel("Закрыть заявки до старта").check();
  const cutoff = page.getByLabel("Когда закрыть заявки");
  await cutoff.fill("2029-03-03T20:00");
  for (const field of [start, cutoff]) {
    const box = (await field.boundingBox())!;
    expect(box.x + box.width).toBeLessThan(320);
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.getByRole("button", { name: "Маршрут · 0" }).click();
  await page.getByRole("button", { name: "Добавить этап" }).click();
  await page.getByRole("dialog", { name: "Новый этап" }).getByRole("button", { name: /Локация с загадкой/ }).click();
  await page.getByLabel("Название этапа").fill("Депо");
  const preview = (await page.getByRole("button", { name: "Прогон этапа" }).boundingBox())!;
  const caption = (await page.locator(".builder-stage-copy > p.builder-mobile-state").boundingBox())!;
  expect(preview.x).toBeGreaterThanOrEqual(caption.x + caption.width);
  await page.getByRole("button", { name: "Коды", exact: true }).click();
  await page.getByRole("button", { name: "Добавить код", exact: true }).click();
  await page.getByRole("textbox", { name: "Код 1", exact: true }).fill("A001");
  await expect(page.getByText("Нужно от 3 до 7 цифр.")).toBeVisible();
  await page.getByRole("textbox", { name: "Код 1", exact: true }).fill("0001234");
  await page.getByRole("combobox", { name: "Длина новых кодов" }).click();
  await page.getByRole("option", { name: "Новые коды · 6 цифр" }).click();
  await page.getByRole("spinbutton", { name: "План класса A", exact: true }).fill("4");
  await page.getByRole("spinbutton", { name: "План класса N", exact: true }).fill("2");
  await page.getByRole("button", { name: "Догенерировать · 5" }).click();
  await expect(saved).toBeVisible({ timeout: 15_000 });
  const [first] = await readStages();
  expect(first.codes).toHaveLength(6);
  expect(first.codes[0].value).toBe("0001234");
  for (const { value } of first.codes.slice(1, 4)) expect(value).toMatch(/^[0-9]{6}$/);
  for (const { value, difficulty } of first.codes.slice(4)) {
    expect(difficulty).toBe("N");
    expect(value).toMatch(/^[0-9]{6}$/);
  }

  await page.locator(".builder-mobile-top").getByRole("button", { name: "К этапам" }).click();
  await page.getByRole("button", { name: "Добавить этап" }).click();
  await page.getByRole("dialog", { name: "Новый этап" }).getByRole("button", { name: /Локация с загадкой/ }).click();
  await page.getByLabel("Название этапа").fill("Водонапорная башня");
  await page.getByRole("button", { name: "Коды", exact: true }).click();
  await page.getByRole("spinbutton", { name: "План класса B", exact: true }).fill("7");
  await page.getByRole("spinbutton", { name: "План класса G", exact: true }).fill("2");
  await page.getByRole("spinbutton", { name: "План класса N", exact: true }).fill("3");
  const dock = page.locator(".builder-dock");
  const bottom = async () => {
    const box = (await dock.boundingBox())!;
    return box.y + box.height;
  };
  const before = await bottom();
  await page.locator(".builder-scroll").evaluate(element => element.scrollTo({ top: element.scrollHeight, behavior: "instant" }));
  await expect.poll(bottom).toBeCloseTo(before, 0);
  await page.locator(".builder-mobile-top").getByRole("button", { name: "К этапам" }).click();
  await page.getByRole("button", { name: "Догенерировать по маршруту · 12" }).click();
  await expect(page.getByRole("button", { name: "Догенерировать по маршруту" })).toHaveCount(0);
  await expect(saved).toBeVisible({ timeout: 15_000 });
  const [unchanged, second] = await readStages();
  expect(unchanged.codes).toEqual(first.codes);
  expect(second.codePlan).toEqual({ B: 7, G: 2, N: 3 });
  expect(second.codes.map((code: { difficulty: string }) => code.difficulty).sort()).toEqual([...Array(7).fill("B"), "G", "G", "N", "N", "N"]);
  for (const { value } of second.codes) expect(value).toMatch(/^[0-9]{5}$/);
  expect(new Set([...unchanged.codes, ...second.codes].map((code: { value: string }) => code.value)).size).toBe(18);

  await page.reload();
  await page.getByRole("button", { name: "Коды маршрута" }).click();
  const sheet = page.getByRole("dialog", { name: "Список кодов" });
  await expect(sheet.getByText("1. Депо")).toBeVisible();
  await sheet.getByText("1. Депо").click();
  await expect(sheet.getByText("0001234", { exact: true })).toBeVisible();
  if (browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await sheet.getByRole("button", { name: "Скопировать" }).click();
    await expect(sheet.getByRole("status")).toHaveText("Список скопирован");
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain("Депо");
    expect(clipboard).toContain("0001234");
    expect(clipboard).toContain("Водонапорная башня");
  }
  const download = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Скачать PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Коды · Печатный маршрут.pdf");
  const path = testInfo.outputPath("codes.pdf");
  await file.saveAs(path);
  expect((await readFile(path)).subarray(0, 5).toString()).toBe("%PDF-");
  await sheet.getByRole("combobox", { name: "Локации в списке" }).click();
  await sheet.getByRole("option", { name: "2. Водонапорная башня" }).click();
  await expect(sheet.getByText("0001234", { exact: true })).toHaveCount(0);
  await expect(sheet.getByText("Класс G", { exact: true })).toBeVisible();
});

test("замечания ведут к полям, сверка уменьшает план, а порог ограничивает сливы", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/operations/builder");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
  const issues = page.getByRole("button", { name: "Замечания к игре" });
  const issueList = page.getByRole("dialog", { name: /Замечания к игре/ });
  await issues.click();
  await issueList.getByRole("button", { name: /Укажи название игры/ }).click();
  const title = page.getByLabel("Название игры", { exact: true });
  await expect(title).toBeFocused();
  await title.fill("Сверка маршрута");
  await page.getByRole("button", { name: "Старт", exact: true }).click();
  await page.getByLabel("Начало игры").fill("2029-03-03T22:00");
  await page.getByLabel("Точка сбора", { exact: true }).fill("Парковка");
  const duration = page.getByRole("spinbutton", { name: "Длительность, мин" });
  await duration.press("End");
  for (let index = 0; index < 4; index += 1) await duration.press("Backspace");
  await expect(duration).toHaveValue("");
  await duration.pressSequentially("200");
  await expect(duration).toHaveValue("200");

  await page.getByRole("button", { name: "Маршрут · 0" }).click();
  await expect(issues).toBeVisible();
  await page.getByRole("button", { name: "Добавить этап" }).click();
  await page.getByRole("dialog", { name: "Новый этап" }).getByRole("button", { name: /Короткая остановка/ }).click();
  await page.getByLabel("Условие для экипажа").fill("Ищите у входа");
  await page.getByRole("button", { name: "Точка и загадка", exact: true }).click();
  await page.getByLabel("Название или адрес точки").fill("Депо");
  await page.getByLabel("Ссылка на 2ГИС", { exact: true }).fill("https://2gis.ru/omsk");
  const latitude = page.getByRole("spinbutton", { name: /Широта/ });
  await latitude.fill("54.99");
  await issues.click();
  await issueList.getByRole("button", { name: /обе координаты/ }).click();
  await expect(latitude).toBeFocused();
  await latitude.fill("");
  await issues.click();
  await expect(issueList.getByText(/В черновике нет замечаний/)).toBeVisible();
  await issueList.getByRole("button", { name: "Закрыть" }).click();

  await page.getByRole("button", { name: "Коды", exact: true }).click();
  const plan = page.getByRole("spinbutton", { name: "План класса A", exact: true });
  await plan.fill("20");
  await page.getByRole("button", { name: "Догенерировать · 17" }).click();
  await page.getByRole("button", { name: "Добавить код", exact: true }).click();
  await page.getByRole("textbox", { name: "Код 21", exact: true }).fill("0123");
  await page.getByRole("checkbox", { name: "Бонусный, код 21", exact: true }).check();
  await expect(page.locator(".builder-code-summary")).toHaveCount(21);

  await page.getByRole("button", { name: "Сдача", exact: true }).click();
  const confirmStage = page.getByRole("checkbox", { name: "Экипаж подтверждает сдачу" });
  await confirmStage.focus();
  await expect(confirmStage).toBeChecked();
  await confirmStage.press("Space");
  await expect(confirmStage).not.toBeChecked();
  await confirmStage.press("Space");
  await expect(confirmStage).toBeChecked();
  await expect(confirmStage).toHaveCSS("appearance", "none");
  const skips = page.getByRole("spinbutton", { name: /Доступно сливов/ });
  await expect(skips).toHaveAttribute("max", "0");
  await skips.press("End");
  await skips.press("Backspace");
  await expect(skips).toHaveValue("");
  await skips.pressSequentially("200");
  await expect(skips).toHaveValue("200");
  await expect(skips).toHaveAttribute("aria-invalid", "true");
  await issues.click();
  await issueList.getByRole("button", { name: /доступно до 0 сливов/ }).click();
  await expect(skips).toBeFocused();
  const threshold = page.getByRole("spinbutton", { name: /Порог основных кодов/ });
  await threshold.fill("17");
  await expect(skips).toHaveAttribute("max", "3");
  await skips.fill("3");
  await page.getByRole("spinbutton", { name: /Штраф за слив, мин/ }).fill("4");
  await expect(page.getByText("Штраф за все сливы: 12 мин.")).toBeVisible();
  await page.getByRole("spinbutton", { name: /Можно сдаться через, мин/ }).fill("60");
  await expect(page.getByText(/При сдаче примерно \+00:03:32 за каждый код до порога/)).toBeVisible();

  await page.getByRole("button", { name: "Коды", exact: true }).click();
  await plan.fill("18");
  await page.getByRole("button", { name: "Сверить с планом" }).click();
  const reconcile = page.getByRole("dialog", { name: "Обновить список кодов?" });
  const surplus = ((await reconcile.getByText(/Класс A ·/).textContent()) ?? "").split(" · ")[1].split(", ");
  expect(surplus).toHaveLength(2);
  await reconcile.getByRole("button", { name: "Отмена" }).click();
  await expect(page.locator(".builder-code-summary")).toHaveCount(21);
  await page.getByRole("button", { name: "Сверить с планом" }).click();
  await reconcile.getByRole("button", { name: "Обновить коды" }).click();
  await expect(page.locator(".builder-code-summary")).toHaveCount(19);
  await expect(page.getByText("0123", { exact: true })).toBeVisible();
  for (const code of surplus) await expect(page.getByText(code, { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Прогон этапа" }).click();
  await expect(issues).toHaveCount(0);
  await page.locator(".builder-dock").getByRole("button", { name: "К редактору" }).click();
  await expect(issues).toBeVisible();

  await context.setOffline(true);
  await issues.click();
  await issueList.getByRole("button", { name: /доступно до 1 сливов/ }).click();
  await expect(skips).toBeFocused();
  await skips.fill("1");
  await context.setOffline(false);
  await page.locator(".builder-mobile-top").getByRole("button", { name: "К этапам" }).click();
  await page.getByRole("button", { name: "Проверить", exact: true }).click();
  await expect(page.getByText(/Маршрут прошёл проверку/)).toBeVisible();
  await page.getByRole("button", { name: "На согласование", exact: true }).click();
  const confirmReview = page.getByRole("dialog", { name: "Отправить маршрут на согласование?" });
  await expect(confirmReview.getByText(/^Версия \d+$/)).toBeVisible();
  await confirmReview.getByRole("button", { name: "Отправить на согласование" }).click();
  await expect(page.getByText("Маршрут отправлен на согласование.")).toBeVisible();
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

test("диспетчер раскрывает прогресс, меняет порог, добавляет зачёт и снимает будущую локацию", async ({ page, browser, baseURL }) => {
  const gameId = "e1200000-0000-4000-8000-000000000040";
  const teamId = "e1200000-0000-4000-8000-000000000041";
  const detail = `/operations/${gameId}?view=team&team=${teamId}`;
  const success = page.getByRole("dialog", { name: "Решение записано в журнал" });
  const progress = page.getByRole("region", { name: "Прогресс по локациям" });
  const depot = progress.getByRole("button", { name: /Депо разметки/ });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/operations/${gameId}`);
  await page.getByRole("link", { name: /Разметка QA/ }).click();
  await expect(page).toHaveURL(url => url.searchParams.get("team") === teamId);
  await expect(depot).toHaveAttribute("aria-expanded", "true");
  await progress.getByText(/^Коды · /).click();
  await expect(progress.getByRole("list", { name: "Коды локации" }).getByText("TT003")).toBeVisible();
  await expect(progress.getByText("Не найден")).toHaveCount(3);

  await progress.getByRole("link", { name: "Для экипажа" }).click();
  await page.getByRole("button", { name: "Добавить зачёт в порог" }).click();
  const credit = page.getByRole("dialog", { name: "Добавить зачёт в порог" });
  await credit.getByLabel("Сколько кодов зачесть").fill("1");
  await credit.getByLabel(/Причина/).fill("Отметка повреждена");
  await credit.getByRole("button", { name: "Добавить зачёт в порог" }).click();
  await expect(success.getByRole("status")).toHaveText("Операция подтверждена сервером.");
  await success.getByRole("button", { name: "Готово" }).click();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(detail);
  await expect(depot).toHaveAttribute("aria-expanded", "true");
  await expect(progress.getByRole("term").filter({ hasText: "Служебный зачёт" })).toBeVisible();
  await expect(progress.locator(".dispatch-stage-history").getByText("Служебный зачёт", { exact: true })).toBeVisible();
  await progress.getByRole("link", { name: "Для всего маршрута" }).click();
  await page.getByRole("button", { name: "Снизить порог" }).click();
  const threshold = page.getByRole("dialog", { name: "Снизить порог" });
  await threshold.getByLabel("Новый порог", { exact: true }).fill("2");
  await threshold.getByLabel(/Причина/).fill("Часть участка недоступна");
  await threshold.getByRole("button", { name: "Снизить порог" }).click();
  await expect(success).toBeVisible();

  await page.goto(`/operations/${gameId}?view=incident&stage=2`);
  await page.getByRole("button", { name: "Снять этап" }).click();
  const remove = page.getByRole("dialog", { name: "Снять этап" });
  await expect(remove.getByText(/Весь маршрут · Экипажей/)).toBeVisible();
  await expect(remove.getByText(/Дальняя точка/)).toBeVisible();
  await remove.getByLabel(/Причина/).fill("Точка закрыта");
  await remove.getByRole("button", { name: "Снять этап" }).click();
  await expect(success).toBeVisible();

  const playerContext = await browser.newContext({ baseURL });
  try {
    const cookies: { name: string; value: string }[] = [];
    const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
    });
    const login = await auth.auth.signInWithPassword({ email: "notices-player@example.test", password: "local-command-notices-only" });
    if (login.error) throw login.error;
    await playerContext.addCookies(cookies.filter(cookie => cookie.value)
      .map(({ name, value }) => ({ name, value, url: baseURL!, httpOnly: true })));
    const player = await playerContext.newPage();
    expect((await player.request.get(`/api/operations/${gameId}?team=${teamId}&stage=1`)).status()).toBe(403);
    await player.goto(`/games/${gameId}/room`);
    const completion = player.getByRole("region", { name: "Сдача локации" });
    await expect(completion).toContainText("3 → 2");
    await expect(completion).toContainText("1 / 2");
    await player.getByLabel("Код", { exact: true }).fill("TT001");
    await player.getByRole("button", { name: "Проверить код" }).click();
    await completion.getByRole("button", { name: "Сдать локацию" }).click();
    await completion.getByRole("dialog").getByRole("button", { name: "Подтвердить" }).click();
    await expect(player.getByRole("heading", { name: "Контрольный финиш" })).toBeVisible();
  } finally { await playerContext.close(); }
});
