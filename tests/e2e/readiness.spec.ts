import { expect, test } from "@playwright/test";

test("проверка готовности подтверждает доступ к базе, Auth и Storage", async ({ request }) => {
  const response = await request.get("/api/ready");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(await response.json()).toEqual({ ok: true, database: true, auth: true, storage: true });
});
