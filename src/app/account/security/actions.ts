"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { authDestination, authDestinationCookie, securityEmailIntentCookie } from "@/lib/auth-destination";
import { authCookieOptions, siteOrigin } from "@/lib/config";
import { isGameId } from "@/lib/game-registration";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import { isCanonicalAuthRequest } from "@/lib/supabase/server";
import { telegramLinkIntentCookie } from "@/lib/telegram-connection";

export type SecurityState = { error?: string; enrollment?: { id: string; qr: string; secret: string } };
export type SecurityEmailState = { error?: string; sent?: boolean };

export async function addSecurityEmail(next: string, _: SecurityEmailState, form: FormData): Promise<SecurityEmailState> {
  const session = await playerSession();
  const origin = siteOrigin();
  if (!session || session.error || !playerIsReady(session.profile)) return { error: "Войдите снова." };
  if (!origin || !await isCanonicalAuthRequest(origin)) return { error: "Откройте настройки безопасности на главном домене." };
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Проверьте адрес почты." };
  const user = await session.supabase.auth.getUser();
  if (user.error) return { error: "Не удалось проверить аккаунт. Попробуйте ещё раз." };
  if (user.data.user?.email) return { error: "Почта уже подтверждена. Обновите страницу." };
  const { error } = await session.supabase.auth.updateUser(
    { email }, { emailRedirectTo: new URL("/auth/callback", origin).href },
  );
  if (error) {
    if (error.code === "email_address_not_authorized") {
      return { error: "Сейчас письма доступны только адресам команды проекта. Используйте почту своего аккаунта Supabase или дождитесь подключения почтового сервиса." };
    }
    if (error.code === "email_exists" || error.code === "user_already_exists") {
      return { error: "Этот адрес уже связан с другим аккаунтом. Выберите другую почту." };
    }
    if (error.code === "email_address_invalid") return { error: "Почтовый сервис отклонил этот адрес. Проверьте домен." };
    if (error.status === 429) return { error: "Достигнут лимит отправки писем. Попробуйте позже." };
    console.warn("MADZONE security email delivery failed", { code: error.code ?? "unknown", status: error.status ?? null });
    return { error: "Почтовый сервис не отправил письмо. Попробуйте позже." };
  }
  const jar = await cookies();
  const options = { ...authCookieOptions, path: "/auth/callback", maxAge: 1800 };
  jar.set(telegramLinkIntentCookie, "", { ...options, maxAge: 0 });
  jar.set(securityEmailIntentCookie, session.userId, options);
  jar.set(authDestinationCookie, authDestination(next), options);
  return { sent: true };
}

export async function setupTotp(): Promise<SecurityState> {
  const session = await playerSession();
  if (!session) return { error: "Войдите снова." };
  const { supabase } = session;
  const user = await supabase.auth.getUser();
  if (user.error) return { error: "Не удалось проверить аккаунт. Попробуйте ещё раз." };
  if (!user.data.user?.email) return { error: "Сначала подтвердите почту в настройках безопасности." };
  const factors = await supabase.auth.mfa.listFactors();
  if (factors.error) return { error: "Не удалось получить список устройств. Попробуйте ещё раз." };
  for (const factor of factors.data.all) {
    if (factor.factor_type === "totp" && factor.status === "unverified") {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
      if (error) return { error: "Не удалось начать настройку заново." };
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "MADZONE" });
  if (error || !data) return { error: "Не удалось добавить аутентификатор. Попробуйте ещё раз." };
  const qr = data.totp.qr_code;
  const prefix = "data:image/svg+xml;utf-8,";
  const src = qr.startsWith(prefix) ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.slice(prefix.length))}` : qr;
  return { enrollment: { id: data.id, qr: src, secret: data.totp.secret } };
}

export async function verifyTotp(next: string, form: FormData): Promise<{ error: string }> {
  const id = form.get("factor");
  const code = form.get("code");
  const session = await playerSession();
  if (!session || !isGameId(id) || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
    return { error: "Введите шесть цифр из приложения." };
  }
  const { error } = await session.supabase.auth.mfa.challengeAndVerify({ factorId: id, code: code.trim() });
  if (error) return { error: error.status === 429 ? "Слишком много попыток. Попробуйте чуть позже."
    : !error.status || error.status >= 500 ? "Не удалось проверить код. Попробуйте ещё раз."
    : "Код не подошёл. Проверьте аутентификатор и попробуйте следующий код." };
  redirect(authDestination(next));
}
