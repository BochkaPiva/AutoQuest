import { expect, test, type Page } from "@playwright/test";
import { signInFixture } from "./fixture-session";

const captain = "crew_ui_captain@example.test";
const password = "local-crew-editor-only";

test("личная обложка · редактирование, ШУМ и Награды", async ({ page, context, baseURL }, info) => {
  await signInFixture(context, baseURL!, captain, password);
  await page.goto("/account");
  const hero = page.getByRole("region", { name: "Игровая карточка" });
  const edit = hero.getByRole("link", { name: "Изменить профиль" });
  const arsenal = hero.getByRole("link", { name: "Награды" });
  const shum = hero.getByRole("link", { name: /^ШУМ/ });
  await expect(edit.locator("svg.lucide-pencil")).toHaveCount(1);
  await expect(hero.getByRole("link", { name: "Оформление" })).toHaveCount(0);
  await expect(arsenal).toHaveCount(1);
  await expect(shum).toBeVisible();
  await expect(page.locator("#telegram")).toHaveCount(1);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await page.emulateMedia({ colorScheme: width === 320 ? "light" : "dark", reducedMotion: "reduce" });
    await page.evaluate(() => document.fonts.ready);
    await shum.locator("img").evaluate((image: HTMLImageElement) => image.decode());
    const identity = await hero.locator("h1").boundingBox();
    const frame = (await hero.boundingBox())!;
    const button = await arsenal.boundingBox();
    expect(button!.x + button!.width / 2).toBeCloseTo(frame.x + frame.width / 2, 0);
    expect(button!.y).toBeGreaterThan(identity!.y + identity!.height);
    for (const link of [edit, shum, arsenal]) {
      await link.click({ trial: true });
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: info.outputPath(`profile-${width}.png`), scale: "css" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const link of [edit, shum, arsenal]) {
    const href = await link.getAttribute("href");
    await link.click();
    await expect(page).toHaveURL(href!);
    await expect(page.locator(".profile-edit-shortcut, .profile-shum")).toHaveCount(0);
    await page.getByRole("link", { name: "Назад", exact: true }).click();
    await expect(page).toHaveURL("/account");
    await expect(arsenal).toBeVisible();
  }
});

test("ШУМ в обложке следует за переключателем уведомлений при подключённом Telegram", async ({ page, context, baseURL }, info) => {
  await signInFixture(context, baseURL!, "mini-player@example.test", "local-mini-player-only");
  await page.goto("/account");
  const shum = page.getByRole("link", { name: /^ШУМ/ });
  await expect(shum).toHaveAttribute("href", "/account/notifications#notice-settings");
  await shum.click();
  const option = page.getByRole("switch", { name: "ШУМ в Telegram" });
  await expect(option).toBeVisible();
  if (await option.isDisabled()) {
    await expect(page.getByText("Доставка в Telegram пока недоступна.")).toBeVisible();
    return;
  }
  const initial = await option.isChecked();
  for (const enabled of [!initial, initial]) {
    await option.click();
    await expect(page.getByText("Настройка сохранена.")).toBeVisible();
    await expect(option).toBeChecked({ checked: enabled });
    await page.getByRole("link", { name: "Назад", exact: true }).click();
    await expect(shum).toHaveAttribute("data-active", String(enabled));
    await expect(shum.locator("img")).toHaveAttribute("src", new RegExp(enabled ? "focused" : "waiting"));
    await page.screenshot({ path: info.outputPath(`shum-${enabled}.png`), scale: "css" });
    if (enabled !== initial) await shum.click();
  }
});

async function header(page: Page, profile: boolean) {
  const bar = page.locator(".site-header");
  await expect(bar).toBeVisible();
  const bell = page.getByRole("button", { name: "Уведомления", exact: true });
  const logo = bar.locator(".brand img");
  await expect(logo).toBeVisible();
  await expect(bell).toBeVisible();
  await expect(bar.getByRole("link", { name: "Настройки", exact: true })).toHaveCount(profile ? 1 : 0);
  return Promise.all([bar.boundingBox(), logo.boundingBox(), bell.boundingBox()]);
}

test.describe("общая навигация игрока", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
  for (const theme of ["dark", "light"]) {
    test(`шапка и фон при смене разделов · ${theme}`, async ({ page, context, baseURL }, info) => {
      await signInFixture(context, baseURL!, captain, password);
      await page.addInitScript(value => localStorage.setItem("madzone-theme", value), theme);
      await page.goto("/games");
      const bar = page.locator(".site-header");
      const reference = new Map<number, unknown>();
      for (const path of ["games", "team", "account", "rating", "how-to-play"]) {
        if (path !== "games") await bar.locator(`a[href="/${path}"]`).click();
        await expect(page).toHaveURL("/" + path);
        await expect(bar.locator(`a[href="/${path}"][aria-current=page]`)).toBeVisible();
        await expect(page.locator(".loading-skeleton")).toHaveCount(0);
        await bar.locator(".brand img").evaluate(image => (image as HTMLImageElement).decode());
        await page.evaluate(() => document.fonts.ready);
        for (const width of [320, 390, 701, 821, 900, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          const layout = await bar.evaluate(element => {
            const root = document.documentElement;
            const items = element.querySelectorAll(".brand img, .nav-guide, button[aria-label=Уведомления], .header-profile");
            return {
              theme: root.dataset.theme,
              gutter: getComputedStyle(root).scrollbarGutter,
              page: getComputedStyle(document.body).backgroundColor,
              bar: getComputedStyle(element).backgroundColor,
              overflow: element.scrollWidth - element.clientWidth,
              rects: [element, ...items].map(item => item.getBoundingClientRect().toJSON()),
            };
          });
          expect(layout.theme).toBe(theme);
          expect(layout.page).toBe(layout.bar);
          expect(layout.overflow).toBeLessThanOrEqual(1);
          // Headless Chromium uses overlay scrollbars even on systems with classic scrollbars.
          if (width >= 900) expect(layout.gutter).toBe("stable");
          if (path === "games") reference.set(width, layout);
          else expect(layout, `${path}, ${width}px`).toEqual(reference.get(width));
        }
        await page.screenshot({path: info.outputPath(`${theme}-${path}.png`), animations: "disabled"});
      }
    });
  }
});

test("шапка не сдвигается при переключении разделов и открытии настроек", async ({ page, context, baseURL }, info) => {
  await signInFixture(context, baseURL!, captain, password);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account");
  await expect(page.locator(".player-profile-own:not(.loading-skeleton *)")).toBeVisible();
  const reference = await header(page, true);
  const tabs = page.getByRole("navigation", { name: "Разделы MADZONE" });
  for (const [tab, path] of [["Команда", "/team"], ["Рейтинг", "/rating"], ["Игры", "/games"], ["Профиль", "/account"]]) {
    await tabs.getByRole("link", { name: tab }).click();
    await expect(page).toHaveURL(path);
    await expect(page.locator(".loading-skeleton")).toHaveCount(0);
    expect(await header(page, path === "/account")).toEqual(reference);
    if (path === "/team") {
      await expect(page.getByRole("region", { name: "Ваш экипаж" }).getByRole("button", { name: "Настройки экипажа" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Ваш экипаж" }).getByRole("button", { name: "Уведомления" })).toHaveCount(0);
    }
    await page.screenshot({ path: info.outputPath(path.slice(1) + "-ready.png"), scale: "css", animations: "disabled" });
  }
  await page.locator(".site-header").getByRole("link", { name: "Настройки" }).click();
  await expect(page).toHaveURL("/account/settings");
  expect(await header(page, false)).toEqual(reference);
  await page.getByRole("button", { name: "Уведомления", exact: true }).click();
  await expect(page.locator(".notification-panel[open]")).toHaveCount(1);
});

test("афиша организатора · кнопка во всю ширину и неподвижная шапка", async ({ page, context, baseURL }, info) => {
  await signInFixture(context, baseURL!, "offline-room@example.test", "local-offline-room-only");
  await page.setViewportSize({ width: 390, height: 568 });
  await page.goto("/games");
  const builder = page.getByRole("link", { name: "Организовать игру" });
  await expect(builder).toBeVisible();
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 568 });
    await expect(builder).toHaveText("Организовать игру");
    const button = (await builder.boundingBox())!;
    const toolbar = (await page.locator(".games-toolbar").boundingBox())!;
    expect([button.x, button.width]).toEqual([toolbar.x, toolbar.width]);
    expect(button.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: info.outputPath("organizer-" + width + ".png"), animations: "disabled" });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const cards = page.locator(".game-card");
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(1);
  await expect(page.locator(".game-card:not(:has(> img))")).toHaveCount(0);
  await cards.first().locator("img").evaluate(async image => (image as HTMLImageElement).decode());
  await page.screenshot({ path: info.outputPath("catalog-wide.png"), animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 640 });
  const scroller = page.locator(".app-content");
  const reference = await header(page, false);
  await expect(page.locator(".site-header")).toHaveCSS("position", "fixed");
  expect((await scroller.boundingBox())!.y).toBe(reference[0]!.height);
  await scroller.evaluate(el => el.scrollTo(0, el.scrollHeight));
  await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await header(page, false)).toEqual(reference);
  await scroller.evaluate(el => el.scrollTo(0, -500));
  await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBe(0);
  expect(await header(page, false)).toEqual(reference);
});

test("загрузка разделов · размеры до и после показа данных", async ({ browser, page, context, baseURL }, info) => {
  test.setTimeout(120000);
  await signInFixture(context, baseURL!, captain, password);
  // Keep the initial streamed HTML visible before React swaps in the resolved content.
  const loading = await browser.newPage({ baseURL, javaScriptEnabled: false, storageState: await context.storageState() });
  try {
    for (const [path, selectors] of Object.entries({
      team: [".crew-hero", ".crew-identity", ".crew-roster li:first-child"],
      account: ["[data-profile-hero]", ".player-profile-stats", "[data-profile-rewards]"],
      "account/settings": ["main h1", ".account-menu .player-section", ".account-menu .player-row"],
      rating: ["main h1"],
      games: [".games-toolbar"],
    })) {
      await Promise.all([page.goto("/" + path), loading.goto("/" + path)]);
      // With JS disabled, streamed nested boundaries may also retain a hidden fallback.
      await expect(loading.locator(".loading-skeleton:visible")).toHaveCount(1);
      await expect(page.locator(".loading-skeleton")).toHaveCount(0);
      if (path === "account/settings") await expect(loading.locator(".dossier-hero")).toHaveCount(0);
      if (path === "team") await expect(loading.getByRole("heading", { name: "Команда" })).toHaveCount(0);
      for (const width of [390, 320, 1440]) {
        const size = { width, height: width === 1440 ? 900 : 844 };
        for (const view of [page, loading]) {
          await view.setViewportSize(size);
          await view.evaluate(() => document.fonts.ready);
          await view.screenshot({ path: info.outputPath(path.replace("/", "-") + "-" + width + (view === page ? "-end.png" : "-start.png")), scale: "css", animations: "disabled" });
        }
        for (const selector of [".site-header", ".site-header .brand img", ".site-header .header-utility[aria-label=Уведомления]", ...selectors]) {
          if (width === 1440 && selector === ".crew-identity") continue;
          const start = await loading.locator(selector + ":visible").first().boundingBox();
          const end = await page.locator(selector).first().boundingBox();
          expect(start).not.toBeNull();
          expect(end).not.toBeNull();
          for (const edge of ["x", "y", "width", "height"] as const) {
            expect(Math.abs(start![edge] - end![edge]), [path, width, selector, edge].join(" ")).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  } finally { await loading.close(); }
});
