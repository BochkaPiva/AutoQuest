import { expect, test } from "@playwright/test";
import type { BuilderPayload } from "../../src/lib/game-builder";
import type { LocationRecord } from "../../src/lib/locations";
import { signInFixture } from "./fixture-session";

test("карта в конструкторе · просмотр, добавление и восстановление точки без служебных данных", async ({ page, context, baseURL }) => {
  await signInFixture(context, baseURL!, "offline-room@example.test", "local-offline-room-only");
  await page.setViewportSize({ width: 390, height: 844 });
  const place: LocationRecord = {
    id: "c936ec77-6cff-44d7-b763-c1a7dafdf0e3", city: "omsk", region: "Омская область", title: "Старое депо",
    address: "Улица Примерная, 12", lat: 54.99, lng: 73.37, url: "https://2gis.ru/geo/73.37,54.99",
    size: "large", bunker: true, floors: 2, description: "Служебная заметка для разведки",
    revision: 1, updatedAt: new Date().toISOString(),
  };
  await page.route("https://tile.openstreetmap.org/**", route => route.abort());
  await page.route("**/regions.json", route => route.abort());
  await page.route("**/api/operations/locations*", route => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { cities: [{ slug: "omsk", name: "Омск", canManage: false }], locations: [place] } });
  });

  const dialog = page.getByRole("dialog", { name: "Карта локаций" });
  const add = dialog.getByRole("button", { name: "Добавить в игру" });
  const added = dialog.getByRole("button", { name: "В маршруте" });
  const close = dialog.getByRole("button", { name: "Закрыть карту" });
  async function inspect() {
    await page.getByRole("button", { name: "Карта локаций", exact: true }).click();
    await dialog.getByRole("button", { name: /Список/ }).click();
    await dialog.getByRole("button").filter({ hasText: place.title }).click();
    await expect(dialog.getByText(place.description)).toBeVisible();
  }

  await page.goto("/operations/builder");
  await inspect();
  await expect(add).toHaveCount(0);
  await close.click();
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await page.waitForURL(/\/operations\/builder\/[\da-f-]+$/);
  await page.getByRole("button", { name: "Маршрут · 0" }).click();
  await inspect();
  await expect(add).toBeEnabled();
  await context.setOffline(true);
  await expect(add).toBeDisabled();
  await context.setOffline(false);
  await add.click();
  await expect(added).toBeDisabled();
  await close.click();
  await expect(page.locator("#stages")).toContainText(place.title);
  await expect(page.locator(".builder-dock-status")).toContainText("Сохранено");

  const saved = await page.request.get(`/api${new URL(page.url()).pathname}`);
  expect(saved.ok()).toBe(true);
  const { payload }: { payload: BuilderPayload } = await saved.json();
  expect(payload.stages).toHaveLength(1);
  expect(payload.stages[0]).toMatchObject({
    title: "Этап 1", pointLabel: `${place.title} · ${place.address}`, latitude: place.lat, longitude: place.lng,
    gisUrl: place.url, task: "", codes: [],
  });
  expect(JSON.stringify(payload)).not.toContain(place.description);
  for (const key of ["description", "size", "floors", "bunker"]) expect(payload.stages[0]).not.toHaveProperty(key);

  await page.reload();
  await inspect();
  await expect(added).toBeDisabled();
  await close.click();
  await expect(page.locator("#stages > li")).toHaveCount(1);
});
