import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

test("игрок входит по коду, создаёт профиль и открывает рейтинг", async ({ page, request }) => {
  const mailpit = process.env.TEST_MAILPIT_URL;
  if (!mailpit || !["localhost", "127.0.0.1"].includes(new URL(mailpit).hostname)) {
    throw new Error("Set TEST_MAILPIT_URL to the Mailpit URL from local Supabase.");
  }
  const alias = `qa_${randomUUID().slice(0, 8)}`;
  const email = `${alias}@example.com`;
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (created.error) throw created.error;
  await page.goto("/how-to-play/codes");
  expect(new URL(page.url()).searchParams.get("next")).toBe("/how-to-play/codes");
  await page.goto("/");
  await page.getByRole("link", { name: "Войти", exact: true }).click();
  await page.getByRole("link", { name: "По e-mail" }).click();
  await page.getByLabel("Электронная почта").fill(email);
  await page.getByRole("button", { name: "Получить код" }).click();
  await expect(page.getByRole("heading", { name: "Проверь почту" })).toBeVisible();

  let code: string | undefined;
  await expect.poll(async () => {
    const inbox = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    const message = (await inbox.json()).messages?.[0];
    if (!message) return false;
    const detail = await request.get(`${mailpit}/api/v1/message/${message.ID}`);
    const { HTML } = await detail.json();
    code = HTML?.match(/<strong>(\d{6,10})<\/strong>/)?.[1];
    return Boolean(code);
  }).toBe(true);
  await page.getByLabel("Код из письма").fill(code!);
  await page.getByRole("button", { name: "Подтвердить код" }).click();

  await page.getByLabel("Никнейм").fill(alias);
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Выбрать город" }).click();
  await page.getByRole("button", { name: "Омск", exact: true }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByLabel("Принимаю правила сообщества").check();
  await page.getByLabel("Даю согласие на обработку персональных данных").check();
  await page.evaluate(() => {
    new MutationObserver(records => {
      if (records.some(({ target }) => (target as HTMLElement).dataset.phase === "covered")) {
        sessionStorage.setItem("arrival-tested", "true");
      }
    }).observe(document.body, { subtree: true, attributeFilter: ["data-phase"] });
  });
  await page.getByRole("button", { name: "Создать профиль" }).click();
  await expect(page).toHaveURL(/\/games$/);
  expect(await page.evaluate(() => sessionStorage.getItem("arrival-tested"))).toBe("true");
  await page.goto("/");
  await expect(page).toHaveURL(/\/games$/);

  await expect(page.getByRole("link", { name: "Настройки", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Тема оформления")).toHaveCount(0);
  await page.getByRole("link", { name: "Профиль", exact: true }).click();
  await page.getByRole("link", { name: "Настройки", exact: true }).click();
  await page.getByLabel("Тема оформления").tap();
  await page.getByRole("button", { name: "Светлая" }).tap();
  await page.getByRole("link", { name: "Рейтинг" }).click();
  await expect(page.getByRole("heading", { name: "Рейтинг", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Зачёт" }).getByRole("link", { name: "Экипажи" }))
    .toHaveAttribute("aria-current", "page");
  await page.getByLabel(/^Выбрать сезон/).click();
  await expect(page.getByRole("list", { name: "Сезоны" })).toBeVisible();
  await page.getByRole("list", { name: "Сезоны" }).getByRole("link").first().click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.goto("/games");
  await expect(page.getByRole("link", { name: "Организовать игру" })).toHaveCount(0);
  const builderAccess = await page.request.get("/api/workspace-access?path=%2Foperations%2Fbuilder");
  expect(builderAccess.status()).toBe(403);
  const city = page.getByRole("button", { name: /^Город игр/ });
  const cityPicker = page.getByRole("dialog", { name: "Город игр" });
  await city.tap();
  await cityPicker.getByRole("button", { name: "Новосибирск" }).tap();
  await expect(city).toHaveText("Новосибирск");
  await city.tap();
  await cityPicker.getByRole("button", { name: "Все города" }).tap();
  await expect(city).toHaveText("Все города");

  await page.goto("/how-to-play");
  await page.getByRole("link", { name: /Локации и коды/ }).click();
  await expect(page.getByRole("heading", { name: "Локации и коды" })).toBeVisible();
  await expect(page.getByRole("table").getByRole("rowheader")).toHaveText(["A", "B", "G", "E", "N", "ABG"]);
  await page.getByRole("link", { name: /Следующая глава/ }).click();
  await expect(page.getByRole("heading", { name: "Типы заданий" })).toBeVisible();

  await page.setViewportSize({ width: 1440, height: 900 });
  const header = page.getByRole("navigation", { name: "Навигация" });
  await header.getByRole("link", { name: "Профиль" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(header.getByRole("link", { name: "Профиль" })).toHaveAttribute("aria-current", "page");
  await expect(header.getByRole("link", { name: "Команда" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Разделы MADZONE" })).toBeHidden();
  await header.getByRole("link", { name: "Настройки" }).click();
  await expect(page.getByRole("heading", { name: "Настройки" })).toBeVisible();
  await page.setViewportSize({ width: 760, height: 900 });
  expect(await header.evaluate(nav => nav.getBoundingClientRect().right)).toBeLessThanOrEqual(760);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(header).toBeVisible();
  await expect(header.getByRole("button", { name: "Уведомления" })).toBeVisible();
  await expect(header.getByRole("link", { name: "Профиль" })).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Разделы MADZONE" })).toBeVisible();

  await page.goto("/operations/admin");
  await expect(page.getByText("У аккаунта нет действующего городского назначения.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Добавить город" })).toHaveCount(0);
});
