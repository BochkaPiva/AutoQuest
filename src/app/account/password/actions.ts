"use server";

import { redirect } from "next/navigation";
import { secondFactorUrl } from "@/lib/auth-destination";
import { ensureAccountAddress, validPassword } from "@/lib/supabase/password-auth";
import { requirePlayer } from "@/lib/supabase/profile-session";

export async function changePlayerPassword(_: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const password = form.get("password");
  if (typeof password !== "string" || password.length < 12) return { error: "Используй пароль минимум из 12 символов." };
  if (!validPassword(password)) return { error: "Пароль слишком длинный. Сократи его до 72 байт (примерно 36 букв кириллицы)." };
  if (password !== form.get("confirm")) return { error: "Пароли должны совпадать." };
  const { supabase } = await requirePlayer("/account/password");
  const [user, assurance] = await Promise.all([supabase.auth.getUser(), supabase.auth.mfa.getAuthenticatorAssuranceLevel()]);
  if (user.error || !user.data.user || assurance.error || !assurance.data) return { error: "Не удалось проверить сессию. Войди снова." };
  if (assurance.data.nextLevel === "aal2" && assurance.data.currentLevel !== "aal2") {
    redirect(secondFactorUrl("/account/password"));
  }
  if (!await ensureAccountAddress(user.data.user)) return { error: "Не удалось подготовить вход по нику." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "Не удалось сохранить пароль. Войди снова и повтори." };
  await supabase.auth.signOut({ scope: "others" });
  redirect("/account/security?password=changed");
}
