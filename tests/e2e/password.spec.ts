import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, "0")).join("");
  const bytes = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", bytes).update(counter).digest();
  return String((digest.readUInt32BE(digest.at(-1)! & 15) & 0x7fff_ffff) % 1_000_000).padStart(6, "0");
}

test("аккаунт по нику восстанавливается с сохранением TOTP", async ({ page, context }) => {
  const nickname = `qa_${randomUUID().slice(0, 8)}`;
  const password = "local-test-password";
  await page.goto("/sign-in?method=signup");
  await page.getByLabel("Никнейм").fill(nickname);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Зарегистрироваться" }).click();
  await expect(page).toHaveURL(/\/account\/setup/);
  await expect(page.getByLabel("Никнейм")).toHaveValue(nickname);
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Выбрать город" }).click();
  await page.getByRole("button", { name: "Омск", exact: true }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByLabel("Принимаю правила сообщества").check();
  await page.getByLabel("Даю согласие на обработку персональных данных").check();
  await page.getByRole("button", { name: "Создать профиль" }).click();
  await expect(page).toHaveURL(/\/games$/);

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const target = await admin.rpc("password_login_target", { p_nickname: nickname });
  if (target.error || !target.data) throw new Error("Missing test account.");
  const firstRecovery = await admin.auth.admin.generateLink({ type: "recovery", email: target.data });
  if (firstRecovery.error) throw firstRecovery.error;
  const recoveryPath = `/auth/recover#${firstRecovery.data.properties.hashed_token}`;
  await context.clearCookies();
  await page.goto(recoveryPath);
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(page).toHaveURL(/\/account\/password$/);
  const newPassword = "recovered-local-password";
  await page.getByLabel("Новый пароль").fill(newPassword);
  await page.getByLabel("Повтори пароль").fill(newPassword);
  await page.getByRole("button", { name: "Сохранить пароль" }).click();
  await expect(page.getByText("Пароль сохранён.")).toBeVisible();
  await page.goto(recoveryPath);
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(page.getByText("Ссылка недействительна или уже использована. Запроси новую.")).toBeVisible();

  await page.goto("/account/security");
  await page.getByRole("button", { name: "Настроить аутентификатор" }).click();
  await page.getByRole("button", { name: "Показать ключ" }).click();
  const secret = (await page.locator(".security-key").innerText()).trim();
  await page.getByLabel("Код из приложения").fill(totp(secret));
  await page.getByRole("button", { name: "Подтвердить", exact: true }).click();
  await expect(page).toHaveURL(/\/account\/settings$/);

  const recovery = await admin.auth.admin.generateLink({ type: "recovery", email: target.data });
  if (recovery.error) throw recovery.error;
  await context.clearCookies();
  await page.goto(`/auth/recover#${recovery.data.properties.hashed_token}`);
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(page).toHaveURL(/\/account\/security\?next=/);
  await expect(page.getByRole("heading", { name: "Подтвердите вход" })).toBeVisible();
  await page.goto("/account/password");
  await expect(page).toHaveURL(/\/account\/security\?next=/);

  await context.clearCookies();
  await page.goto("/sign-in?method=login");
  await page.getByLabel("Никнейм").fill(nickname);
  await page.getByLabel("Пароль").fill(newPassword);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Подтвердите вход" })).toBeVisible();
});
