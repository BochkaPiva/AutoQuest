import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { login, signInFixture } from "./fixture-session";

test("Кадрирование · выбор, масштаб, смещение и отмена повторной обрезки", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "crew_ui_member@example.test", "local-crew-editor-only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account/edit");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const image = page.getByAltText("Предпросмотр фото");
  const before = await image.getAttribute("src");
  const sheet = page.getByRole("dialog", { name: "Фото профиля" });
  const mask = page.getByRole("group", { name: "Область фото" });
  const upload = page.locator("input[type=file]");
  const buffer = await sharp({ create: { width: 900, height: 450, channels: 3, background: "#39569f" } }).png().toBuffer();
  const file = { name: "photo.png", mimeType: "image/png", buffer };
  await button("Изменить фото").click();
  await button("Выбрать фото").waitFor();
  await upload.setInputFiles(file);
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(image).toHaveAttribute("src", before!);
  await button("Изменить фото").click();
  await upload.setInputFiles(file);
  await expect(mask).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await button("Увеличить").click();
  await expect(sheet.locator("output")).toHaveText("120%");
  await mask.press("ArrowRight");
  await mask.hover();
  // Mobile WebKit has no physical mouse wheel in Playwright.
  await mask.dispatchEvent("wheel", { deltaY: -110, clientX: 160, clientY: 330 });
  await expect(sheet.locator("output")).not.toHaveText("120%");
  await button("Сбросить кадр").click();
  const box = (await mask.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2,y);
  await page.mouse.down();
  await page.mouse.move(0,y);
  await page.mouse.up();
  await button("Готово").click();
  await expect(image).toHaveAttribute("src", /^blob:/);
  expect(await image.evaluate(el => el.style.left)).toBe("-100%");
  await button("Изменить фото").click();
  await button("Изменить кадр").click();
  await button("Сбросить кадр").click();
  await button("Отменить кадрирование").click();
  expect(await image.evaluate(el => el.style.left)).toBe("-100%");
  await expect(button("Сохранить изменения")).toBeEnabled();
});

test("Администратор · цвета и фоны с исходными условиями, общий центр портрета", async ({ page, context, baseURL }) => {
  await login(context, baseURL!, "owner", true);
  await page.goto("/account/arsenal?tab=backgrounds");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Вишня").click();
  await expect(page.getByText("За первый финиш", { exact: true })).toBeVisible();
  await expect(button("Сохранить")).toBeEnabled();
  await button("Фон").click();
  await expect(page.locator("button[data-backdrop]")).toHaveCount(15);
  await expect(page.locator("button[data-backdrop] svg.lucide-lock-keyhole")).toHaveCount(0);
  await button("Полюс").click();
  await expect(page.getByText("За медаль «Чистая работа»")).toBeVisible();
  await expect(button("Сохранить")).toBeEnabled();
  for (const width of [320,390,1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of ["Радар","Эфир","Орбиты","Затмение"]) {
      await button(name).click();
      const bounds = await page.locator("[data-portrait-scene]").evaluate(scene => {
        const a = scene.getBoundingClientRect();
        const b = scene.nextElementSibling!.querySelector("svg")!.getBoundingClientRect();
        return [a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2];
      });
      expect(bounds.map(x => Math.abs(x))).toEqual([expect.closeTo(0,1), expect.closeTo(0,1)]);
    }
  }
});

test("Одноразовое подтверждение · исчезает и сохраняет остальные параметры", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "crew_ui_member@example.test", "local-crew-editor-only");
  await page.goto("/account?saved=1&tab=me#top");
  const toast = page.getByText("Профиль сохранён", { exact: true });
  await expect(toast).toBeVisible();
  await expect(page).toHaveURL(/\/account\?tab=me#top$/);
  await expect(toast).toBeHidden({ timeout: 5000 });
  await page.reload();
  await expect(page.getByRole("region", { name: "Игровая карточка" })).toBeVisible();
  await expect(toast).toHaveCount(0);
});
