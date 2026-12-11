"use server";

import { redirect } from "next/navigation";
import { authArrivalUrl, authDestination } from "@/lib/auth-destination";
import { isGameId } from "@/lib/game-registration";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import { ensureAccountAddress } from "@/lib/supabase/password-auth";

export type SecurityState = { error?: string; enrollment?: { id: string; qr: string; secret: string } };
export async function setupTotp(): Promise<SecurityState> {
  const session = await playerSession();
  if (!session || !playerIsReady(session.profile)) return { error: "Войдите снова." };
  const { supabase } = session;
  const user = await supabase.auth.getUser();
  if (user.error || !user.data.user) return { error: "Не удалось проверить аккаунт. Попробуйте ещё раз." };
  if (!await ensureAccountAddress(user.data.user)) return { error: "Не удалось подготовить аутентификатор. Попробуйте чуть позже." };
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

export async function listVerifiedTotp() {
  const session = await playerSession();
  if (!session || !playerIsReady(session.profile)) return { error: "Войди снова." };
  const { data, error } = await session.supabase.auth.mfa.listFactors();
  if (error) return { error: "Не удалось загрузить аутентификаторы." };
  return { factors: data.totp.map((factor, index) => ({ id: factor.id, label: factor.friendly_name ?? `Аутентификатор ${index + 1}` })) };
}

export async function confirmTotp(id: unknown, code: unknown): Promise<{ error?: string }> {
  const session = await playerSession();
  if (!session || !playerIsReady(session.profile)) return { error: "Войди снова." };
  if (!isGameId(id) || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
    return { error: "Введите шесть цифр из приложения." };
  }
  const { error } = await session.supabase.auth.mfa.challengeAndVerify({ factorId: id, code: code.trim() });
  if (error) return { error: error.status === 429 ? "Слишком много попыток. Попробуйте чуть позже."
    : !error.status || error.status >= 500 ? "Не удалось проверить код. Попробуйте ещё раз."
    : "Код не подошёл. Проверьте аутентификатор и попробуйте следующий код." };
  return {};
}

export async function verifyTotp(next: string, form: FormData, arrival: boolean): Promise<{ error: string }> {
  const { error } = await confirmTotp(form.get("factor"), form.get("code"));
  if (error) return { error };
  const destination = authDestination(next);
  redirect(arrival ? authArrivalUrl(destination) : destination);
}
