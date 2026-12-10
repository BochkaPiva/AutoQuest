"use server";

import { revalidatePath } from "next/cache";
import { isGameId } from "@/lib/game-registration";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { queueGameNoticeDelivery } from "@/lib/game-notice-delivery";

export async function confirmResults(game: string, version: number) {
  const { supabase } = await requirePlayer(`/operations/${game}/results`);
  if (!isGameId(game) || !Number.isSafeInteger(version) || version < 0) return { error: "Обнови страницу и проверь протокол." };
  const { data, error } = await supabase.rpc("confirm_game_results", { game, expected_version: version });
  if (error || (data !== "ok" && data !== "already_confirmed")) return {
    error: data === "stale" ? "Состояние игры изменилось. Обнови страницу." : "Не удалось утвердить итоги. Проверь допуск и состояние игры.",
  };
  if (data === "ok") queueGameNoticeDelivery();
  for (const path of [`/games/${game}/results`, `/operations/${game}/results`, "/rating"]) revalidatePath(path);
  return { success: true };
}

export async function reopenResults(game: string, version: number, request: string, form: FormData) {
  const reason = form.get("reason");
  if (!isGameId(game) || !isGameId(request) || !Number.isSafeInteger(version) || version < 0
    || typeof reason !== "string" || !reason.trim() || reason.length > 400) return { error: "Укажите причину пересмотра." };
  const { supabase } = await requirePlayer(`/operations/${game}/results`);
  const { data, error } = await supabase.rpc("reopen_game_results", {
    game, version, request_id: request, reason: reason.trim(),
  });
  if (error || (data !== "ok" && data !== "already_open")) return {
    error: data === "stale" ? "Протокол изменился. Обновите страницу."
      : "Нет подтверждения пересмотра. Проверьте протокол перед повтором.",
  };
  for (const path of [`/games/${game}/results`, `/operations/${game}/results`, "/rating"]) revalidatePath(path);
  return { success: true };
}
