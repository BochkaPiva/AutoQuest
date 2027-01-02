import { expect, test } from "@playwright/test";
import { signInFixture } from "./fixture-session";

test("Карта сюжета · новый этап, ветка, инвентарь, перестановка и возврат в список", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "offline-room@example.test", "local-offline-room-only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/operations/builder");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Создать черновик").click();
  await button("Карта сюжета").click();
  const map = page.getByRole("region", { name: "Карта сюжета", exact: true });
  await expect(map).toBeVisible();
  for (const [label, name] of [["Локация с загадкой", "Депо"], ["Короткая остановка", "Парк"]]) {
    await button("Добавить этап").click();
    const row = page.getByRole("dialog").getByRole("button", { name: new RegExp(label) });
    expect(await row.evaluate(node => node.querySelector("svg")!.getBoundingClientRect().left - node.getBoundingClientRect().left)).toBeGreaterThanOrEqual(10);
    await row.click();
    await page.getByLabel("Название этапа", { exact: true }).fill(name);
    await page.getByLabel("Условие для экипажа", { exact: true }).fill("Найди коды");
    if (name === "Депо") await page.getByRole("checkbox", { name: /Второй канал/ }).check();
    await page.locator(".builder-top").getByRole("button", { name: "К этапам" }).click();
    await expect(map).toBeVisible();
  }
  await button("Развернуть карту").click();
  await button("Уменьшить").click();
  await expect(button("Масштаб 100%")).toHaveText("80%");
  const expanded = map.locator('[data-expanded="true"]');
  await expanded.getByRole("button", { name: "Выше" }).click();
  await button("Свернуть карту").click();
  const branch = map.getByRole("button", { name: /Второй канал.*По желанию/ });
  await expect(branch).toHaveCount(1);
  await button("Только маршрут").click();
  await expect(branch).toHaveCount(0);
  await button("Только маршрут").click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await map.getByRole("button", { name: /Локация 02.*Депо/ }).click();
  await expanded.getByRole("button", { name: "Инвентарь" }).click();
  await expect(page.getByRole("heading", { name: "Инвентарь экипажа" })).toBeFocused();
  await page.locator(".builder-top").getByRole("button", { name: "К этапам" }).click();
  await branch.click();
  await expect(page.locator('[id$="-stage-channel"]:visible')).toBeFocused();
  await page.locator(".builder-top").getByRole("button", { name: "К этапам" }).click();
  await button("Маршрут · 2").click();
  const names = page.locator(".builder-stage-list:visible strong");
  await expect(names).toHaveText(["Парк", "Депо"]);
  await expect(page.getByText("Сохранено", { exact: true })).toBeVisible();
  await page.reload();
  await expect(names).toHaveText(["Парк", "Депо"]);
});

test("Настройки профиля · фото и оформление защищают правки при смене раздела", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "crew_ui_captain@example.test", "local-crew-editor-only");
  await page.goto("/account");
  await page.getByRole("link", { name: "Изменить профиль" }).click();
  const tabs = page.getByRole("navigation", { name: "Настройки профиля" });
  await page.locator("#edit-name").fill("Черновик");
  await tabs.getByText("Оформление").click();
  await page.getByRole("button", { name: "Выйти без сохранения" }).click();
  await page.getByRole("button", { name: "Фон", exact: true }).click();
  const next = page.getByRole("button", { name: /Ночной город|Сияние/, pressed: false }).first();
  const label = await next.innerText();
  await next.click();
  await tabs.getByText("Данные и фото").click();
  await page.getByRole("button", { name: "Продолжить редактирование" }).click();
  await expect(page.getByRole("button", { name: label.trim(), exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Отменить изменения" }).click();
  await tabs.getByText("Данные и фото").click();
  await expect(page.getByRole("button", { name: "Изменить фото" })).toBeVisible();
});

test("Управление · меню следует за правым краем шестерёнки", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "crew_ui_captain@example.test", "local-crew-editor-only");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/team");
  const gear = page.getByRole("button", { name: "Настройки экипажа" });
  const menu = page.getByRole("group", { name: "Управление экипажем" });
  await gear.click();
  await expect(menu).toBeVisible();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(async () => {
      const [m, g] = await Promise.all([menu.boundingBox(), gear.boundingBox()]);
      return Math.abs(m!.x + m!.width - g!.x - g!.width);
    }).toBeLessThanOrEqual(1);
  }
});
