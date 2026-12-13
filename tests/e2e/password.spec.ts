import { createHmac, randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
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
  test.slow();
  const nickname = `qa_${randomUUID().slice(0, 8)}`;
  const password = "local-test-password";
  await page.goto("/sign-in?method=signup");
  await page.getByLabel("Никнейм").fill(nickname);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Показать пароль" }).click();
  await expect(page.getByLabel("Пароль", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Скрыть пароль" }).click();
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
  await expect(page).toHaveURL(/\/games$/, { timeout: 15_000 });

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const target = await admin.rpc("password_login_target", { p_nickname: nickname });
  if (target.error || !target.data) throw new Error("Missing test account.");
  const firstRecovery = await admin.auth.admin.generateLink({ type: "recovery", email: target.data });
  if (firstRecovery.error) throw firstRecovery.error;
  const recoveryPath = `/auth/recover#${firstRecovery.data.properties.hashed_token}`;
  await context.clearCookies();
  await page.goto(recoveryPath);
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(page).toHaveURL(/\/account\/password$/, { timeout: 15_000 });
  const newPassword = "recovered-local-password";
  await page.getByLabel("Новый пароль").fill(newPassword);
  await page.getByLabel("Повтори пароль").fill(newPassword);
  await page.getByRole("button", { name: "Сохранить пароль" }).click();
  await expect(page.getByText("Пароль сохранён.")).toBeVisible();
  await page.goto(recoveryPath);
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(page.getByText("Ссылка недействительна или уже использована. Запроси новую.")).toBeVisible();

  await page.goto("/account/security?next=%2Faccount%2Fsecurity");
  await page.getByRole("button", { name: "Настроить аутентификатор" }).click();
  const qr = page.getByRole("dialog", { name: "QR-код для настройки" });
  await page.getByRole("button", { name: "Показать QR-код" }).click();
  await expect(qr).toBeInViewport({ ratio: 0.99 });
  await expect.poll(() => qr.evaluate(node => Math.abs(node.clientWidth - innerWidth))).toBeLessThan(4);
  await qr.getByRole("button", { name: "Закрыть" }).click();
  await expect(qr).toBeHidden();
  await page.getByRole("button", { name: "Показать ключ" }).click();
  const secret = (await page.locator(".security-key").innerText()).trim();
  const digits = totp(secret);
  await page.getByLabel("Код из приложения").fill(digits.slice(0, 3) + " " + digits.slice(3));
  await page.getByRole("button", { name: "Подтвердить", exact: true }).click();
  await expect(page).toHaveURL(/\/account\/security$/);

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
  await page.getByLabel("Пароль", { exact: true }).fill(newPassword);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Подтвердите вход" })).toBeVisible();
});

test("шестерёнка запускает Z-Shift, а удаление аккаунта требует второй фактор", async ({ page, context, baseURL }) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!);
  const nickname = `qa_delete_${randomUUID().slice(0, 8)}`;
  const email = `${nickname}@example.test`;
  const password = "local-account-delete-only";
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  const player = created.data.user.id;
  try {
    const cookies: { name: string; value: string }[] = [];
    const auth = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
    });
    async function signIn() {
      const login = await auth.auth.signInWithPassword({ email, password });
      if (login.error) throw login.error;
      await context.clearCookies();
      await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL!, httpOnly: true })));
    }
    await signIn();
    const documents = await auth.rpc("entry_documents");
    if (documents.error) throw documents.error;
    const acceptances = Object.fromEntries((documents.data as { kind: string; version: string }[])
      .map(document => [document.kind, document.version]));
    const profile = await auth.rpc("complete_player_profile", {
      p_nickname: nickname, p_city: "omsk", p_name: null, p_acceptances: acceptances,
    });
    if (profile.error) throw profile.error;
    await page.goto("/account");
    await page.getByRole("link", { name: "Настройки", exact: true }).click();
    await expect(page.locator(".workspace-shift")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Настройки", exact: true })).toBeVisible({ timeout: 12_000 });
    await expect(page.locator(".workspace-shift")).toBeHidden();
    await page.getByRole("link", { name: /^Безопасность/ }).click();
    await page.getByRole("link", { name: /^Двухфакторная защита/ }).click();
    await page.getByRole("button", { name: "Настроить аутентификатор" }).click();
    await page.getByRole("button", { name: "Показать ключ" }).click();
    const secret = (await page.locator(".security-key").innerText()).trim();
    await page.getByLabel("Код из приложения").fill(totp(secret));
    await page.getByRole("button", { name: "Подтвердить", exact: true }).click();
    await expect(page).toHaveURL(/\/account\/security$/);
    await signIn();
    await page.goto("/account/security");
    await page.getByRole("link", { name: "Удалить аккаунт", exact: true }).click();
    await page.getByLabel("Подтверждение").fill("ОТМЕНА");
    await page.getByRole("button", { name: "Удалить аккаунт", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Введи УДАЛИТЬ для подтверждения.");
    await page.getByLabel("Подтверждение").fill("УДАЛИТЬ");
    await page.getByRole("button", { name: "Удалить аккаунт", exact: true }).click();
    await expect(page).toHaveURL(/\/account\/security\?next=%2Faccount%2Fdelete$/);
    await page.getByLabel("Код из приложения").fill(totp(secret));
    await page.getByRole("button", { name: "Подтвердить", exact: true }).click();
    await expect(page).toHaveURL(/\/account\/delete$/);
    await page.getByLabel("Подтверждение").fill("УДАЛИТЬ");
    await page.getByRole("button", { name: "Удалить аккаунт", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toHaveText("Аккаунт удалён.");
    expect((await admin.auth.admin.getUserById(player)).data.user).toBeNull();
    await page.goto("/account/settings");
    await expect(page).toHaveURL(/\/sign-in\?/);
  } finally {
    // Keep retries independent even if a browser assertion fails midway.
    await admin.auth.admin.deleteUser(player);
  }
});
