import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { login, signInFixture } from "./fixture-session";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
test.use({ actionTimeout: 10_000 });

// As in game-lifecycle, the author and reviewer use the local Omsk fixtures.
test("приквел сохраняет свою связь после потери сети и отдельно проходит согласование", async ({ browser, page, context, baseURL }, info) => {
  test.setTimeout(150_000);
  const review = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const reviewer = await review.newPage();
  const id = randomUUID().slice(0, 6);
  const mainTitle = `Чёрный ящик ${id}`;
  const prequelTitle = `Сигнал ${id}`;
  const standaloneTitle = `Архив ${id}`;
  const prequel = page.getByRole("radio", { name: "Приквел" });
  const main = page.getByRole("radio", { name: "Основная игра" });
  const linked = page.getByRole("combobox", { name: "Связать с основной игрой" });

  async function publish(title: string, days: number, mode: "main" | "linked" | "standalone" | "reverse") {
    const asPrequel = mode === "linked";
    const prequelType = asPrequel || mode === "standalone";
    await page.goto("/operations/builder");
    await expect(main).toBeChecked();
    if (prequelType) await prequel.check();
    await button(page, "Создать черновик").click();
    await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
    const draft = page.url().split("/").pop();
    await expect(prequelType ? prequel : main).toBeChecked();
    await page.getByLabel("Название игры", { exact: true }).fill(title);
    if (mode === "reverse") {
      const chooser = page.getByRole("combobox", { name: "Связать с приквелом" });
      await chooser.click();
      await expect(page.getByRole("option", { name: new RegExp(prequelTitle) })).toHaveCount(0);
      await page.getByRole("option", { name: new RegExp(standaloneTitle) }).click();
      await prequel.check();
      await main.check();
      await expect(chooser).toContainText("Без привязки");
      await chooser.click();
      await page.getByRole("option", { name: new RegExp(standaloneTitle) }).click();
      await expect(page.locator(".builder-dock-status")).toContainText("Сохранено");
      await page.reload();
      await expect(chooser).toContainText(standaloneTitle);
      await button(page, "Карточка").click();
      await expect(page.locator("#builder-card-details")).toContainText(standaloneTitle);
    }
    if (asPrequel) {
      await linked.click();
      await page.getByRole("option", { name: new RegExp(mainTitle) }).click();
      await main.check();
      await expect(linked).toHaveCount(0);
      await prequel.check();
      await expect(linked).toContainText("Без привязки");
      await context.setOffline(true);
      await linked.click();
      await page.getByRole("option", { name: new RegExp(mainTitle) }).click();
      await expect(page.locator(".builder-dock-status")).toContainText("Нет связи");
      await context.setOffline(false);
      await expect(page.locator(".builder-dock-status")).toContainText("Сохранено");
      await page.reload();
      await expect(prequel).toBeChecked();
      await expect(linked).toContainText(mainTitle);
      await page.screenshot({ path: info.outputPath("prequel-editor.png"), animations: "disabled" });
    }
    await button(page, "Старт").click();
    const format = page.getByRole("combobox", { name: "Формат игры" });
    await expect(format).toContainText("Классика");
    if (asPrequel) {
      await format.click();
      await page.getByRole("option", { name: "Спринт" }).click();
      const duration = page.getByLabel("Длительность, мин");
      await duration.fill("91");
      await expect(page.getByText("Для спринта укажи от 30 до 90 минут.")).toBeVisible();
      await duration.fill("30");
      await button(page, "Карточка").click();
      await expect(page.locator("#builder-card-details")).toContainText("Спринт");
      await button(page, "Старт").click();
    }
    const start = new Date(Date.now() + (days * 24 + 6) * 3_600_000).toISOString().slice(0, 16);
    await page.getByLabel("Начало игры").fill(start);
    await page.getByLabel("Точка сбора", { exact: true }).fill("Парковка");
    await button(page, "Маршрут · 0").click();
    await button(page, "Добавить этап").click();
    await page.getByRole("dialog").getByRole("button", { name: /Короткая остановка/ }).click();
    await page.getByLabel("Условие для экипажа").fill("Три отметки у входа");
    if (asPrequel) {
      await page.getByRole("checkbox", { name: "Второй канал ШУМа" }).check();
      await page.getByText("Второй канал", { exact: true }).click();
      await page.getByLabel("Ответ ШУМу").fill("Север");
      await button(page, "Передать").click();
      await expect(page.getByText(/Сигнал не совпал/)).toBeVisible();
      await page.getByLabel("Ответ ШУМу").fill("маяк");
      await button(page, "Передать").click();
      await expect(page.locator("details[open] p").filter({ hasText: "Эфир заглушил" })).toBeVisible();
      await page.screenshot({ path: info.outputPath("channel-preview.png"), animations: "disabled" });
      await button(page, "Повторить пробу").click();
      await button(page, "Добавить предмет").click();
      const item = page.locator("details[data-story]").first();
      await item.getByLabel("Название предмета").fill("Кассета 17");
      await item.getByLabel("Что увидит экипаж").fill("На плёнке записан сигнал.");
      await item.getByLabel(/Что откроет кнопка/).fill("Передатчик у старого моста.");
      const code = await item.getByLabel("Секретный код").inputValue();
      await button(page, "Прогон этапа").click();
      const call = page.getByRole("dialog", { name: "ШУМ вызывает" });
      await expect(call).toContainText("Второй канал");
      await call.getByRole("button", { name: "Открыть канал" }).click();
      await expect(page.getByRole("textbox", { name: "Ответ ШУМу" })).toBeVisible();
      await page.getByText("Подставить секретный код", { exact: true }).click();
      await button(page, code).click();
      await button(page, "Проверить код").click();
      await page.getByRole("button", { name: /Досье экипажа/ }).click();
      const dossier = page.getByRole("dialog", { name: "Досье экипажа" });
      await dossier.getByText("Кассета 17").click();
      await expect(dossier).not.toContainText("Передатчик у старого моста.");
      await button(page, "Применить").click();
      await expect(dossier).toContainText("Передатчик у старого моста.");
      await dossier.getByRole("button", { name: "Закрыть" }).click();
      await button(page, "К редактору").first().click();
    }
    await button(page, "Точка и загадка").click();
    await page.getByLabel("Название или адрес точки").fill("Вокзал");
    if (asPrequel) {
      await button(page, "Коды").click();
      const codes = page.locator(".builder-code-summary");
      for (const index of [0, 1]) {
        await codes.nth(index).click();
        await page.getByRole("checkbox", { name: "Пасхалка ШУМа" }).check();
      }
      await expect(codes.filter({ hasText: "Пасхалка ШУМа" })).toHaveCount(1);
      await expect(codes.nth(1)).toContainText("Пасхалка ШУМа");
    }
    await button(page, "К этапам").first().click();
    await button(page, "На согласование").click();
    await button(page, "Отправить на согласование").click();
    await expect(page.getByText("На согласовании", { exact: true }).first()).toBeAttached();
    await reviewer.goto(`/operations/admin?section=game_review&city=omsk&item=${draft}`);
    await expect(reviewer.getByText(asPrequel ? "Спринт" : "Классика", { exact: true })).toBeVisible();
    if (mode === "reverse") {
      await expect(reviewer.getByRole("link", { name: new RegExp("Приквел.*" + standaloneTitle) })).toBeVisible();
    }
    if (asPrequel) {
      await expect(reviewer.getByRole("link", { name: /Пасхалка ШУМа/ })).toBeVisible();
      await expect(reviewer.getByRole("link", { name: new RegExp("Основная игра.*" + mainTitle) })).toBeVisible();
      await reviewer.screenshot({ path: info.outputPath("prequel-review.png"), animations: "disabled" });
    }
    await button(reviewer, "Одобрить и опубликовать").click();
    await button(reviewer, "Опубликовать").click();
    await expect(button(reviewer, "Одобрить и опубликовать")).toHaveCount(0);
    await page.reload();
    const announcement = page.getByRole("link", { name: "Открыть анонс" });
    await expect(announcement).toBeVisible();
    return (await announcement.getAttribute("href"))!;
  }

  try {
    await signInFixture(context, baseURL!, "offline-room@example.test", "local-offline-room-only");
    await login(review, baseURL!, "reviewer", true);
    const mainPath = await publish(mainTitle, 16, "main");
    const prequelPath = await publish(prequelTitle, 2, "linked");
    expect(mainPath).not.toBe(prequelPath);
    const launchPath = prequelPath.replace("/games/", "/operations/");
    await page.goto(launchPath);
    await expect(page.getByText(/Запуск доступен с/)).toBeVisible();
    await expect(button(page, "Старт")).toBeDisabled();
    await reviewer.goto(launchPath);
    await expect(reviewer.getByText("Можно запустить в любое время")).toBeVisible();
    await expect(reviewer.getByText("Нет утверждённых экипажей")).toBeVisible();
    await expect(button(reviewer, "Старт")).toBeDisabled();
    await page.goto(prequelPath);
    await page.locator(`a[href="${mainPath}"]`).first().click();
    await expect(page).toHaveURL(mainPath);
    await expect(page.locator(`a[href="${prequelPath}"]`).first()).toBeVisible();
    await page.goto("/games?city=omsk");
    const stack = page.locator(".game-stack").filter({ hasText: prequelTitle });
    await expect(stack.getByRole("heading")).toHaveText(prequelTitle);
    await expect(stack.getByText("Приквел", { exact: true })).toBeVisible();
    await expect(stack.getByRole("link", { name: new RegExp(mainTitle) })).toHaveAttribute("href", mainPath);
    await expect(page.locator(`a[href="${mainPath}"]`)).toHaveCount(1);
    for (const [width, theme] of [[320, "light"], [390, "dark"], [1440, "dark"]] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
      await stack.scrollIntoViewIfNeeded();
      await stack.locator("img").evaluateAll(images => Promise.all(images.map(image => (image as HTMLImageElement).decode())));
      await expect.poll(() => stack.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
      await stack.screenshot({ path: info.outputPath(`prequel-${width}.png`), animations: "disabled", scale: "css" });
    }
    await stack.locator(".linked-game").click();
    await expect(page).toHaveURL(mainPath);
    await page.getByRole("link", { name: "Назад", exact: true }).click();
    await expect(page).toHaveURL("/games?city=omsk");
    await page.setViewportSize({ width: 390, height: 844 });
    const standalone = await publish(standaloneTitle, 3, "standalone");
    const sequel = await publish(`Продолжение ${id}`, 17, "reverse");
    await page.goto(standalone);
    await page.locator(`a[href="${sequel}"]`).first().click();
    await expect(page).toHaveURL(sequel);
    await expect(page.locator(`a[href="${standalone}"]`).first()).toBeVisible();
  } finally {
    await review.close();
  }
});
