"use server";

import { refresh } from "next/cache";
import { serverSupabase } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database";
import { normalizeHandle } from "@/lib/player-identity";

export type TeamActionState = { error?: string; notice?: string };

const errors: Record<string, string> = {
  not_captain: "Это действие доступно капитану.",
  profile_required: "Сначала укажите никнейм в профиле.",
  already_in_team: "У вас уже есть основной экипаж.",
  invalid_name: "Введите название от 3 до 40 символов.",
  name_taken: "Экипаж с таким названием уже есть.",
  player_not_found: "Игрок с таким никнеймом не найден.",
  player_in_team: "У этого игрока уже есть основной экипаж.",
  already_invited: "Приглашение уже отправлено.",
  invite_limit: "Лимит приглашений исчерпан. Попробуйте позже.",
  invalid_invite: "Приглашение уже закрыто или недоступно.",
  telegram_required: "Подключи ШУМа в профиле, чтобы вступить в постоянный экипаж.",
};

async function mutate<Action extends "create_team" | "invite_to_team" | "answer_team_invite">(
  action: Action,
  params: Database["public"]["Functions"][Action]["Args"],
): Promise<TeamActionState> {
  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub) return { error: "Войдите снова, чтобы продолжить." };

  const { error } = await supabase.rpc(action, params);
  if (error) {
    const message = error.code === "P0001" && Object.hasOwn(errors, error.message)
      ? errors[error.message] : "Действие не выполнено. Попробуйте ещё раз.";
    return { error: message };
  }
  if (action === "invite_to_team") return { notice: "Приглашение отправлено." };
  refresh();
  return {};
}

export async function createTeam(_state: TeamActionState, form: FormData) {
  const value = form.get("team-name");
  const name = typeof value === "string" ? value.trim().normalize("NFC") : "";
  if (name.length < 3 || name.length > 40) return { error: errors.invalid_name };
  return mutate("create_team", { team_name: name });
}

export async function invitePlayer(_state: TeamActionState, form: FormData) {
  const nickname = normalizeHandle(form.get("player-nickname"));
  if (!nickname) {
    return { error: "Введите @ник игрока латиницей." };
  }
  return mutate("invite_to_team", { player_nickname: nickname });
}

export async function answerInvite(inviteId: string, _state: TeamActionState, form: FormData) {
  const answer = form.get("answer");
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(inviteId)
    || (answer !== "accept" && answer !== "decline")) return { error: errors.invalid_invite };
  return mutate("answer_team_invite", { invite_id: inviteId, accept_invite: answer === "accept" });
}
