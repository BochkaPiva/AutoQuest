"use server";

import type { PlayerCardData } from "@/lib/player-card";
import { normalizeHandle } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";

export async function findPlayerByHandle(raw: string) {
  const handle = normalizeHandle(raw);
  if (!handle) return { error: "Введите точный игровой ник." };
  const session = await playerSession();
  if (!session) return { error: "Войдите снова." };
  const { data, error } = await session.supabase.rpc("player_card", { p_handle: handle });
  if (error) return { error: "Не удалось выполнить поиск." };
  const player = data as PlayerCardData | null;
  return player && !player.own ? { nickname: player.nickname, city: player.city } : { error: "Игрок не найден." };
}
