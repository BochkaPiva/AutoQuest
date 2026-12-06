"use server";

import { redirect } from "next/navigation";
import { serverSupabase } from "@/lib/supabase/server";
import { siteOrigin } from "@/lib/config";
import type { LoginState } from "./login-form";

export async function emailLogin(previous: LoginState, form: FormData): Promise<LoginState> {
  const intent = form.get("intent");
  if (intent === "reset") return { step: "email", email: previous.email };

  const supabase = await serverSupabase();
  if (!supabase) return { ...previous, error: "Вход пока недоступен." };

  if (previous.step === "otp" && intent === "verify") {
    const token = String(form.get("token") ?? "").trim();
    if (!/^\d{6,10}$/.test(token)) return { ...previous, error: "Введите код из письма." };

    const { error } = await supabase.auth.verifyOtp({ email: previous.email, token, type: "email" });
    if (error) return { ...previous, error: "Не удалось подтвердить код. Проверьте его или запросите новый." };
    redirect("/account");
  }

  const email = String(previous.step === "otp" ? previous.email : (form.get("email") ?? "")).trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { step: "email", email, error: "Проверьте адрес почты." };
  }

  const { error } = await supabase.auth.signInWithOtp({ email });
  if (error) {
    return {
      step: previous.step,
      email,
      error: error.status === 429 ? "Подождите немного, прежде чем запросить новый код." : "Не удалось отправить код. Попробуйте снова.",
    };
  }
  return { step: "otp", email };
}

export async function telegramLogin() {
  const origin = siteOrigin();
  const supabase = await serverSupabase();
  if (!supabase || !origin || process.env.TELEGRAM_LOGIN_ENABLED !== "true") {
    redirect("/sign-in?status=telegram");
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "custom:telegram",
    options: { redirectTo: new URL("/auth/callback", origin).href },
  });
  if (error || !data.url) redirect("/sign-in?status=telegram");
  redirect(data.url);
}
