"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { isCanonicalAuthRequest, serverSupabase } from "@/lib/supabase/server";
import { authCookieOptions, siteOrigin } from "@/lib/config";
import { authArrivalUrl, authDestination, authDestinationCookie, securityEmailIntentCookie, signInUrl } from "@/lib/auth-destination";
import { telegramLinkIntentCookie } from "@/lib/telegram-connection";
import { clearEmailAttempt, readEmailAttempt, writeEmailAttempt } from "@/lib/supabase/email-attempt";
import { destinationAfterSignIn } from "@/lib/supabase/profile-session";
import { createTelegramLogin, telegramCallback, telegramLoginCookie, telegramOidcConfig } from "@/lib/telegram-login";
import type { LoginState } from "./login-form";

export async function emailLogin(previous: LoginState, form: FormData): Promise<LoginState> {
  if (process.env.LEGACY_EMAIL_SIGN_IN_ENABLED !== "true") return { ...previous, error: "Вход по почте отключён." };
  const intent = form.get("intent");
  if (intent === "reset") {
    await clearEmailAttempt();
    return { step: "email", email: previous.email };
  }

  const supabase = await serverSupabase();
  if (!supabase) return { ...previous, error: "Вход пока недоступен." };
  const attempt = await readEmailAttempt();
  if ((intent === "verify" || intent === "resend") && !attempt) {
    return { step: "email", email: previous.email, error: "Запросите новый код." };
  }

  if (intent === "verify" && attempt) {
    const token = String(form.get("token") ?? "").trim();
    if (!/^\d{6,10}$/.test(token)) return { ...previous, error: "Введите код из письма." };

    const { error } = await supabase.auth.verifyOtp({ email: attempt.email, token, type: "email" });
    if (error) return { step: "otp", email: attempt.email, resendAt: attempt.resendAt,
      error: !error.status || error.status >= 500 ? "Не удалось связаться с сервером. Повторите попытку."
        : error.status === 429 ? "Слишком много попыток. Попробуйте чуть позже."
        : "Код неверный или устарел. Проверьте его или запросите новый." };
    await clearEmailAttempt();
    redirect(authArrivalUrl(await destinationAfterSignIn(supabase, form.get("next"))), "replace");
  }

  if (intent !== "send" && intent !== "resend") return { ...previous, error: "Выберите действие." };
  const email = String((intent === "resend" ? attempt?.email : form.get("email")) ?? "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { step: "email", email, error: "Проверьте адрес почты." };
  }

  if (attempt?.email === email && Date.now() < attempt.resendAt) {
    return { step: "otp", email, resendAt: attempt.resendAt };
  }
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) {
    return {
      step: previous.step,
      email,
      resendAt: attempt?.resendAt,
      error: error.code === "email_address_not_authorized" ? "Почтовый вход сейчас доступен адресам команды проекта. Можно войти через Telegram."
        : error.status === 429 ? "Достигнут лимит отправки писем. Попробуйте позже."
        : "Почтовый сервис не отправил код. Попробуйте позже.",
    };
  }
  const challenge = await writeEmailAttempt(email);
  return { step: "otp", email, resendAt: challenge.resendAt, sent: intent === "resend" };
}

export async function telegramLogin(form: FormData) {
  const next = authDestination(form.get("next"));
  const failure = `/sign-in?${new URLSearchParams({ status: "telegram", next })}`;
  const origin = siteOrigin();
  if (!origin || process.env.TELEGRAM_LOGIN_ENABLED !== "true") redirect(failure);
  if (!await isCanonicalAuthRequest(origin)) redirect(new URL(signInUrl(next), origin).href);

  const supabase = await serverSupabase();
  if (!supabase) redirect(failure);
  const direct = telegramOidcConfig();
  if (direct) {
    const { url, cookie } = createTelegramLogin(direct.clientId, origin, next);
    const jar = await cookies();
    jar.set(telegramLoginCookie, cookie, { ...authCookieOptions, path: telegramCallback, maxAge: 600 });
    redirect(url.href);
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "custom:telegram",
    options: {
      redirectTo: new URL("/auth/callback", origin).href,
      scopes: process.env.TELEGRAM_LOGIN_BOT_ACCESS === "true" ? "openid profile telegram:bot_access" : undefined,
    },
  });
  if (error || !data.url) redirect(failure);
  const jar = await cookies();
  jar.set(securityEmailIntentCookie, "", { ...authCookieOptions, path: "/auth/callback", maxAge: 0 });
  jar.set(telegramLinkIntentCookie, "", { ...authCookieOptions, path: "/auth/callback", maxAge: 0 });
  jar.set(authDestinationCookie, next, {
    ...authCookieOptions, path: "/auth/callback", maxAge: 600,
  });
  redirect(data.url);
}
