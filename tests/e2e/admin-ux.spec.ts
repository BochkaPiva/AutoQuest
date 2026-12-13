import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { login } from "./fixture-session";

const base = "/operations/admin";

async function checkLayout(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath(name + ".png"), scale: "css", animations: "disabled" });
}

for (const width of [320, 390, 1440]) {

  test(`Командование · разделы и форма назначения · ${width}`, async ({ page, context, baseURL }, info) => {
    await login(context, baseURL!, "owner", true);
    await page.setViewportSize({ width, height: width === 320 ? 640 : width === 390 ? 844 : 900 });
    await page.addInitScript(theme => localStorage.setItem("madzone-theme", theme), width === 390 ? "light" : "dark");
    for (const section of ["overview", "players", "menu", "cities", "game_review", "history", "requests", "games", "teams"]) {
      await page.goto(base + "?section=" + section);
      await expect(page.locator("main.control")).toBeVisible();
      await checkLayout(page, info, section);
    }
    await page.goto(base + "/notifications");
    await expect(page.getByLabel("Заголовок", { exact: true })).toBeVisible();
    await checkLayout(page, info, "notices");
    await page.goto(base + "?section=players&item=e1200000-0000-4000-8000-000000000003");
    await checkLayout(page, info, "player");
    const open = page.getByRole("button", { name: "Назначить организатором", exact: true });
    await open.click();
    const sheet = page.getByRole("dialog", { name: "Доступ организатора" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS("opacity", "1");
    await checkLayout(page, info, "modal");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(open).toBeFocused();
  });

  test(`Город · управление ролями, журнал и модерация · ${width}`, async ({ page, context, baseURL }, info) => {
    await login(context, baseURL!, "commander", true);
    await page.setViewportSize({ width, height: width === 320 ? 640 : width === 390 ? 844 : 900 });
    await page.addInitScript(theme => localStorage.setItem("madzone-theme", theme), width === 390 ? "light" : "dark");
    const city = base + "?city=notice-test";
    await page.goto(city);
    const actions = page.getByRole("navigation", { name: "Действия города" });
    const back = page.getByRole("link", { name: "Назад", exact: true });
    await expect(actions).toBeVisible();
    await checkLayout(page, info, "city");
    await actions.getByRole("link", { name: "Назначить игрока" }).click();
    await expect(page).toHaveURL(city + "&view=assign");
    await page.getByRole("combobox", { name: "Роль и действие" }).click();
    await page.getByRole("option", { name: "Назначить организатора" }).click();
    await expect(page.getByLabel("Игровой ник")).toBeVisible();
    await checkLayout(page, info, "assign");
    await back.click();
    await expect(page).toHaveURL(city);
    await actions.getByRole("link", { name: "Журнал назначений" }).click();
    await expect(page.getByRole("region", { name: "Журнал назначений" })).toBeVisible();
    await expect(actions).toBeHidden();
    await checkLayout(page, info, "history");
    await back.click();
    await expect(page).toHaveURL(city);
    await actions.getByRole("link", { name: "Модерация игр" }).click();
    await expect(page.getByRole("heading", { name: "Модерация игр" })).toBeVisible();
    await checkLayout(page, info, "review");
    await back.click();
    await expect(page).toHaveURL(city);
  });
}
