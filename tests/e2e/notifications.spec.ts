import { createHmac, randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

const composer = "/operations/admin/notifications";
const password = "local-command-notices-only";

function testTotp() {
  // Base32 fixture JBSWY3DPEHPK3PXP decoded to bytes.
  const secret = Buffer.from("48656c6c6f21deadbeef", "hex");
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", secret).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function login(context: BrowserContext, origin: string, account: string, withTotp = false) {
  const cookies: { name: string; value: string }[] = [];
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
  });
  const login = await client.auth.signInWithPassword({ email: `notices-${account}@example.test`, password });
  if (login.error) throw login.error;
  if (withTotp) {
    const factors = await client.auth.mfa.listFactors();
    const factorId = factors.data?.totp[0]?.id;
    if (!factorId) throw new Error("Missing local notification test factor");
    const verification = await client.auth.mfa.challengeAndVerify({ factorId, code: testTotp() });
    if (verification.error) throw verification.error;
  }
  await context.addCookies(cookies.filter(cookie => cookie.value)
    .map(({ name, value }) => ({ name, value, url: origin, httpOnly: true })));
}

test("комендант проверяет свой город, отправляет один раз, а игрок управляет анонсами", async ({ context, page, browser, baseURL }) => {
  const title = `Ночной анонс ${randomUUID().slice(0, 8)}`;
  await login(context, baseURL!, "commander", true);
  await page.goto("/operations/admin");
  await page.getByRole("link", { name: "Уведомления" }).click();
  await expect(page.getByRole("heading", { name: "Уведомления", exact: true })).toBeVisible();
  const audience = page.getByRole("combobox", { name: "Аудитория" });
  await audience.click();
  await expect(page.getByRole("option", { name: "Все города" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Город", exact: true }).click();
  await expect(page.getByRole("option", { name: "Город оповещений", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "Другой город оповещений" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByLabel("Заголовок", { exact: true }).fill(title);
  await page.getByLabel("Текст", { exact: true }).fill("Городской маршрут скоро откроется.");
  await page.getByRole("button", { name: "Проверить получателей" }).click();
  await expect(page.getByRole("button", { name: "Отправить сообщение" })).toBeVisible();

  const playerContext = await browser.newContext();
  const otherContext = await browser.newContext();
  try {
    await login(playerContext, baseURL!, "player");
    await login(otherContext, baseURL!, "other");
    const player = await playerContext.newPage();
    const other = await otherContext.newPage();

    await expect.poll(async () => (await player.request.get(`${baseURL}/api/notifications`)).status()).toBe(200);
    const before = await (await player.request.get(`${baseURL}/api/notifications`)).json();
    expect(before.notices.some((notice: { title: string }) => notice.title === title)).toBe(false);
    await page.getByRole("button", { name: "Отправить сообщение" }).click();
    await expect(page.getByRole("heading", { name: "Сообщение опубликовано" })).toBeVisible();
    await expect(page.getByRole("region", { name: "История отправок" }).getByText(title)).toHaveCount(1);

    await player.goto(`${baseURL}/account/notifications`);
    await expect(player.getByRole("heading", { name: title, exact: true })).toBeVisible();
    const editorial = player.getByLabel("Анонсы города и платформы");
    await editorial.click();
    await expect(player.getByText("Настройка сохранена.")).toBeVisible();
    await expect(editorial).not.toBeChecked();
    await player.reload();
    await expect(player.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
    await editorial.click();
    await expect(player.getByText("Настройка сохранена.")).toBeVisible();
    await expect(editorial).toBeChecked();

    await other.goto(`${baseURL}/account/notifications`);
    await expect(other.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
    const forbidden = await other.goto(`${baseURL}${composer}`);
    expect(forbidden?.status()).toBe(404);
  } finally { await Promise.all([playerContext.close(), otherContext.close()]); }
});

test("владелец видит глобальную аудиторию, а для чтения нужен второй фактор", async ({ page, context, baseURL }) => {
  await login(context, baseURL!, "owner");
  await page.goto(composer);
  await expect(page.getByRole("link", { name: "Подтвердить второй фактор" })).toBeVisible();
  await login(context, baseURL!, "owner", true);
  await page.reload();
  await page.getByRole("combobox", { name: "Аудитория" }).click();
  await page.getByRole("option", { name: "Все города" }).click();
  await expect(page.getByRole("combobox", { name: "Город", exact: true })).toHaveCount(0);
});
