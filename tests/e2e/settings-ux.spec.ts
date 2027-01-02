import { expect, test } from "@playwright/test";
import { login } from "./fixture-session";

for (const width of [320, 390, 1440]) {
  test(`настройки · оформление, выход и редактирование · ${width}`, async ({ page, context, baseURL }) => {
    await login(context, baseURL!, "player");
    await page.setViewportSize({ width, height: width === 320 ? 568 : width === 390 ? 844 : 900 });
    await page.goto("/account/settings");

    const dialog = page.getByRole("dialog");
    const theme = page.getByRole("button", { name: "Тема оформления" });
    await theme.hover();
    await expect(theme).toHaveCSS("border-bottom-right-radius", "16px");
    await page.mouse.down();
    await expect(theme).toHaveCSS("scale", "1");
    await page.mouse.move(0, 0);
    await page.mouse.up();
    for (const [label, value] of [["Светлая", "light"], ["Как в системе", "system"], ["Тёмная", "dark"]]) {
      await theme.click({ position: { x: 10, y: 20 } });
      await expect(dialog).toBeInViewport({ ratio: 0.99 });
      const choice = dialog.getByRole("button", { name: label });
      await expect(choice).toBeInViewport({ ratio: 0.99 });
      await choice.click();
      await expect(dialog).toBeHidden();
      await expect(theme).toHaveAccessibleDescription(label);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", value);
    }
    const exit = page.getByRole("button", { name: "Выйти из аккаунта", exact: true });
    if (width < 880) expect((await exit.boundingBox())!.width).toBeGreaterThanOrEqual(width - 40);
    await exit.click();
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole("link", { name: /Личные данные/ }).click();
    for (const trigger of [page.getByRole("button", { name: "Изменить фото" }), page.locator("#edit-city")]) {
      await trigger.click();
      await expect(dialog).toBeInViewport({ ratio: 0.99 });
      await expect.poll(() => dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
    await page.getByRole("link", { name: "Назад", exact: true }).click();
    await expect(page).toHaveURL("/account/settings");
  });
}

test("пароль · поля показываются независимо, длинный пароль получает точное пояснение", async ({ page, context, baseURL }) => {
  await login(context, baseURL!, "player");
  await page.goto("/account/password");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  const first = page.getByLabel("Новый пароль", { exact: true });
  const second = page.getByLabel("Повтори пароль", { exact: true });
  await first.fill("я".repeat(37));
  await second.fill("я".repeat(37));
  await page.getByRole("button", { name: "Показать пароль", exact: true }).click();
  await expect(first).toHaveAttribute("type", "text");
  await expect(second).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Скрыть пароль", exact: true }).click();
  await expect(first).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Сохранить пароль" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("слишком длинный");
});

test("второй фактор · вставка, исправление цифры и уменьшенное движение", async ({ page, context, baseURL }, info) => {
  await login(context, baseURL!, "owner");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account/security?next=%2Faccount%2Fsecurity");
  const input = page.getByLabel("Код из приложения");
  const cells = page.locator(".authenticator-digit");
  await input.fill("123 4");
  await expect(input).toHaveValue("1234");
  await expect(cells).toHaveCount(6);
  await expect(page.getByRole("button", { name: "Подтвердить", exact: true })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("totp.png"), scale: "css", animations: "disabled" });
  await input.press("Backspace");
  await input.pressSequentially("456");
  await expect(input).toHaveValue("123456");
  const box = (await cells.nth(1).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.press("9");
  await expect(input).toHaveValue("193456");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await input.fill("987 654");
  await expect(cells.first().locator("span")).toHaveCSS("animation-name", "none");
  await expect(page.getByRole("button", { name: "Подтвердить", exact: true })).toBeEnabled();
});
