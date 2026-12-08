"use server";

import { revalidatePath } from "next/cache";
import { isGameId } from "@/lib/game-registration";
import { requirePlayer } from "@/lib/supabase/profile-session";

export async function confirmResults(game: string, version: number) {
  const { supabase } = await requirePlayer(`/operations/${game}/results`);
  if (!isGameId(game) || !Number.isSafeInteger(version) || version < 0) return { error: "Обнови страницу и проверь протокол." };
  const { data, error } = await supabase.rpc("confirm_game_results", { game, expected_version: version });
  if (error || (data !== "ok" && data !== "already_confirmed")) return {
    error: data === "stale" ? "Состояние игры изменилось. Обнови страницу." : "Не удалось утвердить итоги. Проверь допуск и состояние игры.",
  };
  for (const path of [`/games/${game}/results`, `/operations/${game}/results`, "/rating"]) revalidatePath(path);
  return { success: true };
}
