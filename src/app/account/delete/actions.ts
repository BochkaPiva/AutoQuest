"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { secondFactorUrl, signInUrl } from "@/lib/auth-destination";
import { gamePushDeviceCookie } from "@/lib/game-web-push";
import { adminSupabase } from "@/lib/supabase/admin";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { deletionBlockMessage } from "./messages";

const destination = "/account/delete";
type DeletionState = { error?: string; expired?: boolean };

export async function renewDeletionSession() {
  const { supabase } = await requirePlayer(destination);
  await supabase.auth.signOut({ scope: "local" });
  redirect(signInUrl(destination));
}

export async function deletePlayerAccount(_previous: DeletionState, form: FormData): Promise<DeletionState> {
  if (form.get("confirm") !== "УДАЛИТЬ") return { error: "Введи УДАЛИТЬ для подтверждения." };
  const { supabase, userId } = await requirePlayer(destination);
  const admin = adminSupabase();
  if (!admin) return { error: "Удаление пока недоступно. Попробуй позже." };
  const [user, assurance, status] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.rpc("player_account_deletion_status"),
  ]);
  if (user.error || user.data.user?.id !== userId || assurance.error || !assurance.data) {
    return { error: "Не удалось подтвердить сессию. Войди снова.", expired: true };
  }
  if (status.error || status.data !== "ready") return { error: deletionBlockMessage(status.data) };

  const level = assurance.data;
  const after = Date.now() / 1000 - 10 * 60;
  const recent = level.currentAuthenticationMethods.some(method => typeof method !== "string" && method.timestamp >= after &&
    (level.nextLevel === "aal2" ? ["totp", "mfa/totp"].includes(method.method)
      : ["password", "otp", "oauth", "magiclink"].includes(method.method)));
  if (level.nextLevel === "aal2" && (level.currentLevel !== "aal2" || !recent)) redirect(secondFactorUrl(destination));
  if (!recent) return { error: "Для удаления нужен недавний вход. Войди снова и повтори.", expired: true };

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return { error: "Не удалось удалить аккаунт. Обнови страницу и повтори." };
  await supabase.auth.signOut({ scope: "local" });
  const jar = await cookies();
  jar.delete(gamePushDeviceCookie);
  redirect("/sign-in?status=account_deleted");
}
