import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { login, testTotp } from "./fixture-session";

const composer = "/operations/admin/notifications";
const playerCard = "/operations/admin?section=players&item=e1200000-0000-4000-8000-000000000003";
test("главный администратор видит предстоящий запуск, но не чужой активный пульт", async ({ context, page, baseURL }) => {
  await login(context, baseURL!, "owner", true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/operations/builder");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await expect(page).toHaveURL(/\/operations\/builder\/[\da-f-]+$/);
  const link = page.getByRole("link", { name: "Диспетчерская", exact: true });

  await context.setOffline(true);
  await link.click();
  await expect(page.getByText("Нет связи. Повтори переход после подключения.")).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Закрыть сообщение" }).click();
  await link.click();
  await expect(page).toHaveURL(/\/operations$/);
  await expect(page.getByRole("heading", { name: "Диспетчерская" })).toBeVisible();
  const upcoming = page.getByRole("link").filter({ hasText: "Следующий выход" });
  await expect(upcoming).toContainText("Запуск игры");
  await upcoming.click();
  await expect(page.getByText("Можно запустить в любое время")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Разделы пульта" })).toHaveCount(0);

  const game = "d1150000-0000-4000-8000-000000000203";
  const gameAccess = await page.request.get(`/api/workspace-access?path=/operations/${game}`);
  expect(gameAccess.status()).toBe(403);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account/settings");
  await page.getByRole("link", { name: /^Диспетчерская/ }).click();
  await expect(page.getByRole("heading", { name: "Диспетчерская" })).toBeVisible();
});

test("обычному игроку диспетчерская недоступна", async ({ context, page, baseURL }) => {
  await login(context, baseURL!, "other");
  await page.goto("/account/settings");
  await expect(page.getByRole("heading", { name: "Настройки", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Диспетчерская/ })).toHaveCount(0);
  expect((await page.request.get("/api/workspace-access?path=/operations")).status()).toBe(403);
  await page.goto("/operations");
  await expect(page.getByRole("heading", { name: "Диспетчерская" })).toHaveCount(0);
});

test("комендант отправляет свою игру, получает уведомление, прогоняет заглушку и публикует", async ({ context, page, baseURL }) => {
  await login(context, baseURL!, "commander", true);
  await page.setViewportSize({ width: 390, height: 844 });
  const title = `Контроль часов ${randomUUID().slice(0, 6)}`;
  await page.goto("/operations/builder");
  await context.setOffline(true);
  await expect(page.getByRole("button", { name: "Создать черновик" })).toBeDisabled();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
  await page.getByLabel("Название игры", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Старт", exact: true }).click();
  await page.getByLabel("Начало игры").fill("2029-03-03T22:00");
  await page.getByLabel("Точка сбора", { exact: true }).fill("Парковка");
  await page.getByRole("button", { name: "Маршрут · 0" }).click();
  const templates = page.getByRole("dialog", { name: "Новый этап" });
  await page.getByRole("button", { name: "Добавить этап" }).click();
  await templates.getByRole("button", { name: /Заглушка · запуск/ }).click();
  await page.getByLabel("Код заглушки", { exact: true }).fill("007");
  await expect(page.getByRole("navigation", { name: "Шаги этапа" })).toHaveCount(0);
  await page.getByRole("button", { name: "К маршруту" }).click();
  await page.getByRole("button", { name: "Добавить этап" }).click();
  await templates.getByRole("button", { name: /Короткая остановка/ }).click();
  await page.getByLabel("Условие для экипажа").fill("Ищите отметку у входа");
  await page.getByRole("button", { name: "Коды", exact: true }).click();
  const generated = page.locator(".builder-code-summary strong");
  await expect(generated).toHaveCount(3);
  const codes = await generated.allTextContents();
  await page.getByRole("button", { name: "К этапам", exact: true }).first().click();
  await page.getByRole("button", { name: "На согласование", exact: true }).click();
  await page.getByRole("dialog", { name: "Отправить маршрут на согласование?" })
    .getByRole("button", { name: "Отправить на согласование" }).click();
  await expect(page.getByRole("link", { name: "Открыть согласование" })).toBeVisible();
  const review = await page.getByRole("link", { name: "Открыть согласование" }).getAttribute("href");
  expect(review).toContain("section=game_review&city=notice-test&item=");

  await page.goto("/account");
  await page.getByRole("button", { name: "Уведомления", exact: true }).click();
  await page.getByRole("dialog", { name: "Уведомления" }).getByRole("link", { name: new RegExp(title) }).click();
  await expect(page).toHaveURL(url => url.searchParams.get("item") === new URL(review!, baseURL).searchParams.get("item"));
  const inspector = page.getByRole("complementary", { name: "Маршрут" });
  await expect(inspector.getByText("Закрытие регистрации")).toBeVisible();
  await inspector.getByRole("link", { name: /02 · Остановка/ }).click();
  await expect(inspector.getByText("3 из 3", { exact: true })).toBeVisible();
  await inspector.getByRole("link", { name: /Обязательные/ }).click();
  await expect(inspector.getByText(codes[0], { exact: true })).toBeVisible();
  await inspector.getByRole("link", { name: "К этапу" }).click();
  await inspector.getByRole("button", { name: "Вернуть", exact: true }).click();
  const sendBack = page.getByRole("dialog", { name: "Вернуть маршрут" });
  await sendBack.getByLabel("Замечание").fill("Уточните, у какого входа искать отметку.");
  await sendBack.getByRole("button", { name: "Вернуть автору" }).click();
  await expect(inspector.getByText("Возвращена", { exact: true })).toBeVisible();
  await inspector.getByRole("link", { name: "Открыть редактор" }).click();
  const note = page.getByRole("complementary", { name: "Замечание проверяющего" });
  await expect(note).toContainText("Этап 2. Уточните");
  await note.getByRole("button", { name: "К этапу" }).click();
  await page.getByLabel("Условие для экипажа").fill("Ищите отметку у северного входа");
  await page.getByRole("button", { name: "К этапам", exact: true }).first().click();
  await page.getByRole("button", { name: "На согласование", exact: true }).click();
  await page.getByRole("dialog", { name: "Отправить маршрут на согласование?" })
    .getByRole("button", { name: "Отправить на согласование" }).click();
  await page.getByRole("link", { name: "Открыть согласование" }).click();
  await page.getByRole("link", { name: "Проверить игру" }).click();
  const room = page.getByRole("region", { name: "Тестовая игровая комната" });
  await expect(room.getByText("Ожидает запуска")).toBeVisible();
  const answer = room.getByRole("textbox", { name: "Код заглушки" });
  await answer.fill("008");
  await room.getByRole("button", { name: "Запустить часы" }).click();
  await expect(room.getByText("Код не подходит.")).toBeVisible();
  await room.getByText("Подставить код заглушки").click();
  await room.getByRole("button", { name: "007" }).click();
  await expect(answer).toHaveValue("007");
  await answer.fill("007");
  await room.getByRole("button", { name: "Запустить часы" }).click();
  await expect(room.getByText("Ищите отметку у северного входа")).toBeVisible();
  await expect(room.getByText("Идёт", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const code of codes) {
    await room.getByRole("textbox", { name: "Код", exact: true }).fill(code);
    await room.getByRole("button", { name: "Проверить код" }).click();
  }
  await room.getByRole("button", { name: "Сдать локацию" }).click();
  await room.getByRole("button", { name: "Завершить прогон" }).click();
  await expect(room.getByRole("heading", { name: "Прогон завершён" })).toBeVisible();
  await page.getByRole("button", { name: "Одобрить и опубликовать" }).click();
  await page.getByRole("dialog", { name: "Одобрить и опубликовать" }).getByRole("button", { name: "Опубликовать", exact: true }).click();
  await expect(page.getByRole("button", { name: "Одобрить и опубликовать" })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Маршрут" }).getByText("Одобрена", { exact: true })).toBeVisible();
  const launch = await inspector.getByRole("link", { name: "Пульт игры" }).getAttribute("href");
  expect(launch).toMatch(/^\/operations\/[\da-f-]+$/);
  await expect(inspector.getByRole("link", { name: "Открыть анонс" })).toHaveAttribute("href", launch!.replace("/operations/", "/games/"));
});

test("шестерёнка открывает настройки через Z-Sweep без вспышки профиля", async ({ context, page, baseURL }) => {
  await login(context, baseURL!, "player");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account");
  const gear = page.getByRole("link", { name: "Настройки", exact: true });
  const shift = page.locator(".workspace-shift");
  const profileHeading = page.getByRole("heading", { name: "@notices_player", exact: true });
  const settingsHeading = page.getByRole("heading", { name: "Настройки", exact: true });
  await expect(profileHeading).toBeVisible();
  await context.setOffline(true);
  await gear.click();
  await expect(page.getByText("Нет связи. Повтори переход после подключения.")).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Закрыть сообщение" }).click();

  let release!: () => void;
  const delayedPage = new Promise<void>(resolve => { release = resolve; });
  const settingsPage = (url: URL) => url.pathname === "/account/settings";
  await page.route(settingsPage, async route => { await delayedPage; await route.continue(); });
  try {
    await gear.click();
    await expect(shift).toBeVisible();
    await expect(shift).toBeHidden();
    await expect(profileHeading).toBeHidden();
    // The streamed settings menu may already display its title while its data is pending.
    await expect(page.locator(".dossier-hero")).toBeHidden();
    await expect(page.getByRole("link", { name: /Личные данные/ })).toBeHidden();
  } finally { release(); }
  await expect(page).toHaveURL(/\/account\/settings$/);
  await expect(settingsHeading).toBeFocused();
  await page.unroute(settingsPage);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("navigation", { name: "Навигация" }).getByRole("link", { name: "Профиль" }).click();
  await expect(shift).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);
  await expect(shift).toBeHidden();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gear.click();
  await expect(settingsHeading).toBeVisible();
  await expect(shift).toBeHidden();
});

test("Командование фиксирует фон шторки и сохраняет назначение из карточки игрока", async ({ context, page, baseURL }, info) => {
  await login(context, baseURL!, "owner", true);
  await page.setViewportSize({ width: 390, height: 560 });
  await page.goto(playerCard);
  const opener = page.getByRole("button", { name: "Назначить организатором", exact: true });
  await opener.scrollIntoViewIfNeeded();
  const start = await page.evaluate(() => window.scrollY);
  const background = page.locator(".control-inspector .control-entity-head");
  const before = (await background.boundingBox())!.y;
  await opener.click();
  const sheet = page.getByRole("dialog", { name: "Доступ организатора" });
  await expect(sheet).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-dialog-locked", "");
  await sheet.evaluate(element => Promise.allSettled(element.getAnimations().map(animation => animation.finished)));
  const head = await sheet.locator(".control-dialog-head").boundingBox();
  expect(head).not.toBeNull();
  const x = head!.x + 25;
  const y = head!.y + 22;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 24, { steps: 3 });
  await page.mouse.up();
  await expect(sheet).toBeVisible();
  await expect.poll(async () => (await sheet.locator(".control-dialog-head").boundingBox())!.y).toBeCloseTo(head!.y, 0);

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 100, { steps: 5 });
  await expect(sheet).toHaveAttribute("data-dragging", "");
  expect((await sheet.locator(".control-dialog-head").boundingBox())!.y).toBeGreaterThan(head!.y + 80);
  expect((await background.boundingBox())!.y).toBeCloseTo(before, 0);
  await page.mouse.up();
  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(start, 0);

  const permissions = page.locator(".control-detail-group").filter({ has: page.getByRole("heading", { name: "Полномочия" }) });
  const quota = (await permissions.textContent())?.includes("Допусков: 3") ? "4" : "3";
  await opener.click();
  await expect(sheet.getByRole("combobox", { name: "Город" })).toHaveText("Город оповещений");
  await sheet.getByLabel("Доступно игр").fill(quota);
  await sheet.getByRole("combobox", { name: "Срок действия" }).click();
  await page.getByRole("option", { name: "До даты" }).click();
  await sheet.getByLabel("Последний день").fill("2099-12-01");
  const date = (await sheet.getByLabel("Последний день").boundingBox())!;
  expect(date.x + date.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath("command-role-sheet.png"), style: "nextjs-portal { display: none; }" });
  const save = sheet.getByRole("button", { name: "Сохранить доступ" });
  await context.setOffline(true);
  await save.click();
  await expect(sheet.getByRole("alert")).toContainText("Ответ не получен");
  await context.setOffline(false);
  await expect(sheet.getByLabel("Доступно игр")).toHaveValue(quota);
  await save.click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });
  await expect(background).toBeVisible();
  await expect(permissions).toContainText(`Допусков: ${quota}`);
  await page.reload();
  await expect(permissions).toContainText(`Допусков: ${quota}`);

  await page.goto("/operations/admin?section=cities&city=notice-test");
  const commander = page.locator(".control-detail-group").filter({ has: page.getByRole("heading", { name: "Комендант", exact: true }) });
  await commander.getByRole("button", { name: "Отозвать права", exact: true }).click();
  const revoke = page.getByRole("dialog", { name: "Отозвать права коменданта" });
  await expect(revoke).toHaveAttribute("data-confirmation", "true");
  await expect(revoke).toContainText("@notices_commander");
  await expect(revoke.getByRole("button", { name: "Отозвать права", exact: true })).toBeDisabled();
  await revoke.getByLabel("Причина отзыва").fill("Тест перехода");
  await expect(revoke.getByRole("button", { name: "Отозвать права", exact: true })).toBeEnabled();
  await revoke.getByRole("button", { name: "Отмена" }).click();
  await expect(revoke).toBeHidden();
  await expect(commander).toContainText("@notices_commander");
});

test("комендант проверяет свой город, отправляет один раз, а игрок управляет анонсами", async ({ context, page, browser, baseURL }) => {
  const title = `Ночной анонс ${randomUUID().slice(0, 8)}`;
  await login(context, baseURL!, "commander", true);
  await page.goto("/operations/admin");
  await page.getByRole("link", { name: "Уведомления" }).click();
  await expect(page.getByRole("heading", { name: "Уведомления", exact: true })).toBeVisible();
  const audience = page.getByRole("combobox", { name: "Аудитория" });
  await audience.click();
  await expect(page.getByRole("option", { name: "Все города" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Город", exact: true }).click();
  await expect(page.getByRole("option", { name: "Город оповещений", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "Другой город оповещений" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByLabel("Заголовок", { exact: true }).fill(title);
  await page.getByLabel("Текст", { exact: true }).fill("Городской маршрут скоро откроется.");
  await page.getByRole("button", { name: "Проверить получателей" }).click();
  await expect(page.getByRole("button", { name: "Отправить сообщение" })).toBeVisible();

  const playerContext = await browser.newContext();
  const otherContext = await browser.newContext();
  try {
    await login(playerContext, baseURL!, "player");
    await login(otherContext, baseURL!, "other");
    const player = await playerContext.newPage();
    const other = await otherContext.newPage();

    await expect.poll(async () => (await player.request.get(`${baseURL}/api/notifications`)).status()).toBe(200);
    const before = await (await player.request.get(`${baseURL}/api/notifications`)).json();
    expect(before.notices.some((notice: { title: string }) => notice.title === title)).toBe(false);
    await page.getByRole("button", { name: "Отправить сообщение" }).click();
    await expect(page.getByRole("heading", { name: "Сообщение опубликовано" })).toBeVisible();
    await expect(page.getByText("Сообщение опубликовано только в приложении.")).toBeVisible();
    await expect(page.getByText("Внешние уведомления поставлены в очередь.")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "История отправок" }).getByText(title)).toHaveCount(1);

    await player.setViewportSize({ width: 390, height: 844 });
    await player.goto(`${baseURL}/account`);
    await player.getByRole("button", { name: "Уведомления", exact: true }).click();
    const bell = player.getByRole("dialog", { name: "Уведомления" });
    await bell.getByRole("link", { name: new RegExp(title) }).click();
    await expect(player).toHaveURL(/\/account\/notifications#notice-[\da-f-]+$/);
    await expect(player.getByRole("heading", { name: title, exact: true })).toBeVisible();
    const settings = player.getByRole("region", { name: "Настройки уведомлений" });
    const inbox = player.getByRole("region", { name: "Сообщения" });
    for (const width of [390, 1440]) {
      await player.setViewportSize({ width, height: 900 });
      await expect(settings.getByRole("switch", { name: "Push на этом устройстве" })).toBeVisible();
      await expect(settings.getByRole("switch", { name: "ШУМ в Telegram" })).toBeVisible();
      await expect(settings.getByRole("link", { name: /Подключить ШУМа|Управлять подключением ШУМа|ШУМ и Telegram/ })).toHaveAttribute("href", "/account/shum");
      const settingsBox = (await settings.boundingBox())!;
      const inboxBox = (await inbox.boundingBox())!;
      expect(settingsBox.y + settingsBox.height).toBeLessThan(inboxBox.y);
    }
    await player.getByRole("link", { name: "Назад", exact: true }).click();
    await expect(player).toHaveURL(/\/account$/);
    await player.getByRole("link", { name: "Настройки", exact: true }).click();
    await expect(player).toHaveURL(/\/account\/settings$/);
    await player.getByRole("link", { name: /Уведомления/ }).click();
    await expect(player).toHaveURL(/\/account\/notifications$/);
    const editorial = player.getByLabel("Анонсы города и платформы");
    await editorial.click();
    await expect(player.getByText("Настройка сохранена.")).toBeVisible();
    await expect(editorial).not.toBeChecked();
    await player.reload();
    await expect(player.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
    await editorial.click();
    await expect(player.getByText("Настройка сохранена.")).toBeVisible();
    await expect(editorial).toBeChecked();

    await expect(inbox.getByRole("heading", { name: title, exact: true })).toBeVisible();
    const snapshot = (await (await player.request.get(`${baseURL}/api/notifications`)).json()).snapshot;
    const clearApi = (playerId: string, receiptIds: string[]) => player.request.post(`${baseURL}/api/notifications`, {
      headers: { "Sec-Fetch-Site": "same-origin" },
      data: { action: "clear", ...snapshot, player: playerId, receiptIds },
    });
    expect((await clearApi(randomUUID(), snapshot.receiptIds)).status()).toBe(403);
    expect((await clearApi(snapshot.player, ["не идентификатор"])).status()).toBe(422);
    const clearButton = { name: "Очистить уведомления", exact: true };
    const confirmButton = { name: "Очистить", exact: true };
    await inbox.getByRole("button", clearButton).click();
    await inbox.getByRole("button", { name: "Отмена" }).click();
    await expect(inbox.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await player.setViewportSize({ width: 390, height: 844 });
    await player.getByRole("button", { name: "Уведомления", exact: true }).click();
    await bell.getByRole("button", clearButton).click();
    await expect(bell.getByText(/Приглашения останутся/)).toBeVisible();
    await playerContext.setOffline(true);
    await bell.getByRole("button", confirmButton).click();
    await expect(bell.getByRole("alert")).toContainText("Проверь связь");
    await expect(bell.getByRole("link", { name: new RegExp(title) })).toBeVisible();
    await playerContext.setOffline(false);
    await bell.getByRole("button", confirmButton).click();
    await expect(bell.getByRole("status")).toHaveText("Новых уведомлений нет");
    await bell.getByRole("button", { name: "Закрыть уведомления" }).click();
    await expect(inbox.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
    await player.reload();
    await expect(inbox.getByRole("button", clearButton)).toHaveCount(0);
    await expect(inbox.getByRole("status")).toContainText("Новых уведомлений пока нет");
    await expect(editorial).toBeChecked();

    await page.goto("/account/notifications");
    const commanderInbox = page.getByRole("region", { name: "Сообщения" });
    await expect(commanderInbox.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await commanderInbox.getByRole("button", clearButton).click();
    await commanderInbox.getByRole("button", confirmButton).click();
    await expect(commanderInbox.getByRole("status")).toContainText("Новых уведомлений пока нет");

    await other.goto(`${baseURL}/account/notifications`);
    await expect(other.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
    const forbidden = await other.goto(`${baseURL}${composer}`);
    expect(forbidden?.status()).toBe(404);
  } finally { await Promise.all([playerContext.close(), otherContext.close()]); }
});

test("владелец видит глобальную аудиторию, а для чтения нужен второй фактор", async ({ page, context, baseURL }) => {
  await login(context, baseURL!, "owner");
  await page.goto(composer);
  await page.getByRole("button", { name: "Подтвердить второй фактор" }).click();
  const factor = page.getByRole("dialog", { name: "Подтверди второй фактор" });
  const code = factor.getByLabel("Код из приложения");
  await expect(factor).toBeVisible();
  await code.fill(testTotp() === "000000" ? "999999" : "000000");
  await factor.getByRole("button", { name: "Подтвердить", exact: true }).click();
  await expect(factor.getByRole("alert")).toContainText("Код не подошёл");
  await expect(page).toHaveURL(new RegExp(`${composer}$`));
  await code.fill(testTotp());
  await factor.getByRole("button", { name: "Подтвердить", exact: true }).click();
  await expect(factor).not.toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${composer}$`));
  await page.getByRole("combobox", { name: "Аудитория" }).click();
  await page.getByRole("option", { name: "Все города" }).click();
  await expect(page.getByRole("combobox", { name: "Город", exact: true })).toHaveCount(0);
});
