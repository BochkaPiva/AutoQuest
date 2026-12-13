import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { login, signInFixture } from "./fixture-session";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
test.use({ actionTimeout: 10_000 });

// Uses onboarding, notification and team-ui fixtures. No seeded game or clock override.
test("от пустого маршрута через независимую приёмку и состав до финиша и протокола", async ({ browser, page, context, baseURL }, info) => {
  test.setTimeout(180_000);
  const review = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const crew = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const reviewer = await review.newPage();
  const player = await crew.newPage();
  const title = `Проверка маршрута ${randomUUID().slice(0, 6)}`;
  const errors: string[] = [];
  for (const tab of [page, reviewer, player]) tab.on("pageerror", error => errors.push(error.message));
  try {
    await signInFixture(context, baseURL!, "offline-room@example.test", "local-offline-room-only");
    await login(review, baseURL!, "reviewer", true);
    await signInFixture(crew, baseURL!, "crew_ui_captain@example.test", "local-crew-editor-only");
    await page.goto("/operations/builder");
    await button(page, "Создать черновик").click();
    await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
    const draft = page.url().split("/").pop();
    await page.getByLabel("Название игры", { exact: true }).fill(title);
    await button(page, "Старт").click();
    // Omsk fixture, UTC+6. Leave between 60 and 120 seconds for real registration.
    const start = new Date(Date.now() + (6 * 60 + 2) * 60_000).toISOString().slice(0, 16);
    await page.getByLabel("Начало игры").fill(start);
    await page.getByLabel("Точка сбора", { exact: true }).fill("Парковка");
    await button(page, "Маршрут · 0").click();
    const templates = page.getByRole("dialog", { name: "Новый этап" });
    await button(page, "Добавить этап").click();
    await templates.getByRole("button", { name: /Заглушка · запуск/ }).click();
    await page.getByLabel("Код заглушки", { exact: true }).fill("Сигнал 7");
    await button(page, "К маршруту").click();
    await button(page, "Добавить этап").click();
    await templates.getByRole("button", { name: /Короткая остановка/ }).click();
    await page.getByLabel("Условие для экипажа").fill("Три отметки у входа");
    await button(page, "Точка и загадка").click();
    await page.getByLabel("Название или адрес точки").fill("Вокзал");
    await page.getByLabel("Ссылка на 2ГИС").fill("https://2gis.ru/omsk");
    await page.getByLabel("Открыть после загадки").check();
    await page.getByLabel("Загадка", { exact: true }).fill("Где встречают поезда?");
    await page.getByLabel(/Разбор для коменданта/).fill("Приватное доказательство решения");
    await page.getByRole("textbox", { name: "Вариант 1" }).fill("Вокзал");
    await page.screenshot({ path: info.outputPath("author.png") });
    await button(page, "Коды").click();
    const generated = page.locator(".builder-code-summary strong");
    await expect(generated).toHaveCount(3);
    const codes = await generated.allTextContents();
    await button(page, "К этапам").first().click();
    await button(page, "На согласование").click();
    await button(page, "Отправить на согласование").click();
    await expect(page.getByText("На согласовании", { exact: true }).first()).toBeAttached();
    await reviewer.goto(`/operations/admin?section=game_review&city=omsk&item=${draft}`);
    await reviewer.getByRole("link", { name: "Проверить игру" }).click();
    const room = reviewer.getByRole("region", { name: "Тестовая игровая комната" });
    await room.getByLabel("Код заглушки").fill("Сигнал 7");
    await room.getByRole("button", { name: "Запустить часы" }).click();
    await room.getByRole("textbox", { name: "Ответ", exact: true }).fill("Вокзал");
    await reviewer.screenshot({ path: info.outputPath("review.png") });
    await room.getByRole("button", { name: "Проверить ответ" }).click();
    await room.getByRole("button", { name: "К поиску кодов" }).click();
    await expect(room.getByText("Три отметки у входа")).toBeVisible();
    for (const code of codes) {
      await room.getByLabel("Код", { exact: true }).fill(code);
      await room.getByRole("button", { name: "Проверить код" }).click();
    }
    await room.getByRole("button", { name: "Сдать локацию" }).click();
    await room.getByRole("button", { name: "Завершить прогон" }).click();
    await button(reviewer, "Одобрить и опубликовать").click();
    await button(reviewer, "Опубликовать").click();
    await expect(button(reviewer, "Одобрить и опубликовать")).toHaveCount(0);
    await page.reload();
    const announce = page.getByRole("link", { name: "Открыть анонс" });
    await expect(announce).toBeVisible();
    const path = (await announce.getAttribute("href"))!;
    await player.goto(path);
    await player.getByRole("link", { name: "Подать заявку" }).click();
    for (const member of ["crew_ui_captain", "crew_ui_deputy"]) {
      await player.getByRole("checkbox", { name: new RegExp(member) }).check();
    }
    await button(player, "Подтвердить состав").click();
    await expect(player.getByText("Состав подтверждён")).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("link", { name: "Пульт игры" }).click();
    await expect(page.getByText("Регистрация ещё открыта")).toBeVisible();
    await expect(button(page, "Старт")).toBeDisabled();
    await expect(page.getByText("Утверждённые экипажи · 1")).toBeVisible();
    await expect(button(page, "Старт")).toBeEnabled({ timeout: 130_000 });
    await button(page, "Старт").click();
    await expect(button(page, "Пауза")).toBeVisible();
    await player.goto(path);
    await player.locator(`a[href="${path}/room"]`).click();
    await player.getByLabel("Код заглушки").fill("Сигнал 7");
    await button(player, "Запустить часы").click();
    await expect(player.getByText("Где встречают поезда?").first()).toBeVisible();
    await expect(player.getByText("Приватное доказательство решения")).toHaveCount(0);
    await player.getByLabel("Ответ", { exact: true }).fill("Парк");
    await button(player, "Проверить ответ").click();
    await expect(player.getByText("Ответ не подошёл.").first()).toBeVisible();
    await expect(button(player, "Открыть карту")).toHaveCount(0);
    await page.getByRole("link", { name: "Подсказка", exact: true }).click();
    const telegram = page.getByRole("switch", { name: /Дублировать/ });
    if (await telegram.count()) await telegram.uncheck();
    const hint = page.getByRole("textbox", { name: /Текст сообщения/ });
    await hint.fill("Посмотрите на расписание поездов");
    await button(page, "Отправить").click();
    await expect(hint).toHaveValue("");
    await expect(player.getByText("Посмотрите на расписание поездов").first()).toBeVisible({ timeout: 12_000 });
    await page.getByRole("link", { name: "Команды", exact: true }).click();
    await player.getByLabel("Ответ", { exact: true }).fill("Вокзал");
    await button(player, "Проверить ответ").click();
    await button(player, "К поиску кодов").click();
    await expect(player.getByText("Три отметки у входа").first()).toBeVisible();
    for (const [index, code] of codes.entries()) {
      await player.getByLabel("Код", { exact: true }).fill(code);
      await button(player, "Проверить код").click();
      await expect(player.getByLabel("Коды этапа")).toContainText(`${index + 1}/3`);
    }
    await player.screenshot({ path: info.outputPath("room.png"), fullPage: true });
    await button(player, "Сдать локацию").click();
    await button(player, "Подтвердить").click();
    await expect(page.locator(".ops-monitor-list").getByText("Финиш", { exact: true })).toBeVisible({ timeout: 12_000 });
    await button(page, "Завершить игру").click();
    await button(page, "Завершить").click();
    await expect(button(page, "Пауза")).toHaveCount(0);
    await player.goto(path);
    await player.locator(`a[href="${path}/results"]`).click();
    await expect(player.getByText("Ожидаем утверждения итогов.")).toBeVisible();
    await expect(player.getByRole("table")).toHaveCount(0);
    await expect(button(player, "Личный вклад")).toHaveCount(0);
    await page.getByRole("link", { name: "Действия с командой" }).click();
    await button(page, "Скорректировать время").click();
    const adjustment = page.getByRole("dialog", { name: "Скорректировать время" });
    await adjustment.getByRole("spinbutton").fill("2");
    await adjustment.getByLabel(/Причина/).fill("Контрольное решение по времени");
    await adjustment.getByRole("button", { name: "Скорректировать время" }).click();
    await button(page, "Готово").click();
    await page.getByRole("link", { name: /Назад/ }).click();
    await page.getByRole("link", { name: "Итоги", exact: true }).click();
    const result = page.locator("tbody tr");
    await expect(result).toHaveCount(1);
    await expect(result).toContainText("Контур");
    await expect(result).toContainText("Поправка · +00:02:00");
    const time = await result.locator("td").last().innerText();
    await button(page, "Утвердить итоги").click();
    await button(page, "Подтвердить").click();
    await expect(page.getByText("Результаты утверждены")).toBeVisible();
    await button(player, "Обновить итоги").click();
    await expect(player.locator("tbody tr")).toContainText(time);
    await expect(player.locator("tbody tr")).toContainText("+00:02:00");
    await button(player, "Личный вклад").click();
    const contribution = player.getByRole("region", { name: "Личный вклад" });
    const finds = contribution.getByRole("list").first().getByRole("listitem").filter({ hasText: "crew_ui_captain" });
    await expect(finds.locator(":scope > strong")).toHaveText("3");
    await expect(contribution.getByRole("listitem").filter({ hasText: "Этап 2" })).toContainText("@crew_ui_captain");
    await expect(player.getByText("Контрольное решение по времени")).toBeVisible();
    await player.screenshot({ path: info.outputPath("player-results.png"), fullPage: true });
    await page.screenshot({ path: info.outputPath("operator-results.png") });
    expect(errors).toEqual([]);
  } catch (error) {
    for (const [name, tab] of [["author", page], ["review", reviewer], ["player", player]] as const) {
      await info.attach(name, { body: await tab.locator("body").innerText(), contentType: "text/plain" });
    }
    throw error;
  } finally {
    await review.close();
    await crew.close();
  }
});
