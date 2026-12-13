"use server";

import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { normalizeHandle } from "@/lib/player-identity";
import { authArrivalUrl, authDestination } from "@/lib/auth-destination";
import { siteOrigin } from "@/lib/config";
import { adminSupabase } from "@/lib/supabase/admin";
import { jsonObject } from "@/lib/supabase/json";
import { allowPasswordRequest, internalAddress, validPassword } from "@/lib/supabase/password-auth";
import { destinationAfterSignIn } from "@/lib/supabase/profile-session";
import { serverSupabase } from "@/lib/supabase/server";
import { sendShum, telegramBotReady } from "@/lib/telegram-server";

export type PasswordState = { error?: string; notice?: string };

export async function passwordEntry(next: string, method: "login" | "signup", _: PasswordState, form: FormData): Promise<PasswordState> {
  const nickname = normalizeHandle(form.get("nickname"));
  const password = form.get("password");
  if (method === "signup" && typeof password === "string" && Buffer.byteLength(password, "utf8") > 72) {
    return { error: "Пароль слишком длинный. Сократи его до 72 байт (примерно 36 букв кириллицы)." };
  }
  if (!nickname || typeof password !== "string" || !password || Buffer.byteLength(password, "utf8") > 72) {
    return { error: "Проверь никнейм и пароль." };
  }
  if (method === "signup" && !validPassword(password)) return { error: "Пароль должен содержать минимум 12 символов." };
  const [supabase, admin] = await Promise.all([serverSupabase(), adminSupabase()]);
  if (!supabase || !admin) return { error: "Вход по нику временно недоступен." };
  const claims = await supabase.auth.getClaims();
  if (claims.data?.claims.sub) redirect(await destinationAfterSignIn(supabase, next));
  if (!await allowPasswordRequest(admin, method)) return { error: "Слишком много попыток. Попробуй чуть позже." };

  let email: string;
  if (method === "signup") {
    const available = await admin.rpc("password_signup_available", { p_nickname: nickname });
    if (available.error) return { error: "Регистрация временно недоступна." };
    if (!available.data) return { error: "Этот ник уже занят." };
    email = internalAddress(randomUUID());
    const created = await admin.auth.admin.createUser({
      email, password, email_confirm: true, app_metadata: { madzone_signup_nickname: nickname },
    });
    if (created.error) return { error: "Не удалось создать аккаунт. Проверь доступность ника или попробуй войти." };
  } else {
    const result = await admin.rpc("password_login_target", { p_nickname: nickname });
    if (result.error) return { error: "Вход по нику временно недоступен." };
    email = result.data ?? internalAddress("unknown");
  }
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.status === 429 ? "Слишком много попыток. Попробуй чуть позже."
    : method === "signup" ? "Аккаунт создан. Войди по нику и паролю."
      : "Неверный ник или пароль." };
  redirect(authArrivalUrl(await destinationAfterSignIn(supabase, next)), "replace");
}

export async function requestPasswordRecovery(_: PasswordState, form: FormData): Promise<PasswordState> {
  const nickname = normalizeHandle(form.get("nickname"));
  const admin = adminSupabase();
  const origin = siteOrigin();
  const notice = "Если к аккаунту подключён ШУМ, ссылка придёт в Telegram.";
  if (!nickname) return { error: "Введи игровой никнейм." };
  if (!admin || !origin || !telegramBotReady()) return { error: "Восстановление через Telegram сейчас недоступно." };
  if (!await allowPasswordRequest(admin, "recovery")) return { error: "Слишком много попыток. Попробуй чуть позже." };
  after(async () => {
    const target = await admin.rpc("telegram_recovery_target", { p_nickname: nickname });
    const recipient = jsonObject(target.data);
    if (typeof recipient?.chat !== "string" || typeof recipient.address !== "string") return;
    if (!await allowPasswordRequest(admin, "target", nickname)) return;
    const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email: recipient.address });
    if (error || !data.properties.hashed_token) return;
    const token = encodeURIComponent(data.properties.hashed_token);
    await sendShum(recipient.chat, "Запрошено восстановление доступа к MADZONE. Открой ссылку, чтобы задать новый пароль.",
      { title: "Восстановить доступ", path: `/auth/recover#${token}` });
  });
  return { notice };
}

export async function redeemPasswordRecovery(_: PasswordState, form: FormData): Promise<PasswordState> {
  const token = form.get("token");
  if (typeof token !== "string" || !/^[a-f0-9]{48,128}$/i.test(token)) return { error: "Ссылка недействительна. Запроси новую." };
  const supabase = await serverSupabase();
  if (!supabase) return { error: "Восстановление временно недоступно." };
  const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: token });
  if (error) return { error: "Ссылка недействительна или уже использована. Запроси новую." };
  redirect(await destinationAfterSignIn(supabase, authDestination("/account/password")));
}
