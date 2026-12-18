import { expect, test } from "@playwright/test";
import { signInFixture } from "./fixture-session";

test("автор загружает JPG к вступлению и видит его после перезагрузки", async ({ page, context, baseURL }) => {
  test.skip(!baseURL?.startsWith("https:"), "Проверка с HTTPS и локальным Storage");
  await signInFixture(context, baseURL!, "offline-room@example.test", "local-offline-room-only");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/operations/builder");
  await button("Создать черновик").click();
  await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
  const draft = page.url().split("/").pop();
  const forged = await context.request.post(`/api/operations/builder/${draft}/media`, {
    headers: { Origin: "https://example.test" }, data: {},
  });
  expect(forged.status()).toBe(403);
  expect(await forged.json()).toMatchObject({ error: "invalid_origin" });
  await button("Вступление").click();
  await page.locator('input[aria-label="Вложение к вступлению"]').setInputFiles("public/images/shum-telegram-club.jpg");
  const file = page.locator("button.builder-file-open").filter({ hasText: "shum-telegram-club.jpg" });
  await expect(file).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".builder-dock-status")).toContainText("Сохранено");
  await page.reload();
  await button("Вступление").click();
  await expect(file).toBeVisible();
  await file.scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator("img.builder-file-thumb").evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});
