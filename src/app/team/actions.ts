"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import sharp from "sharp";
import { serverSupabase } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database";
import { normalizeHandle } from "@/lib/player-identity";
import { isGameId } from "@/lib/game-registration";
import { teamCovers, teamTitles } from "@/lib/team-moderation";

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
  creation_pending: "У тебя уже есть заявка на модерации.",
  creation_limit: "Лимит заявок на сегодня исчерпан.",
  invalid_motto: "Девиз должен быть в одну строку и до 120 символов.",
  invalid_picture: "Выбери JPG, PNG или WebP до 800 КБ.",
  invalid_cover: "Выбери обложку из списка.",
  invalid_title: "Этот титул пока недоступен экипажу. Обнови страницу и выбери другой.",
  invalid_player: "Игрок больше недоступен для этого назначения.",
  unchanged: "Роль уже обновлена.",
  item_not_found: "Заявка или экипаж больше недоступны.",
  player_restricted: "Доступ игрока ограничен.",
};

async function mutate<Action extends "submit_team_creation" | "manage_team" | "invite_to_team" | "answer_team_invite" | "apply_to_team" | "answer_team_join">(
  action: Action,
  params: Database["public"]["Functions"][Action]["Args"],
): Promise<TeamActionState> {
  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub) return { error: "Войдите снова, чтобы продолжить." };

  const { error } = await supabase.rpc(action, params);
  if (error) {
    if (action === "invite_to_team" && error.code === "P0001" && error.message === "already_invited") {
      refresh();
      return { notice: errors.already_invited };
    }
    const message = error.code === "P0001" && Object.hasOwn(errors, error.message)
      ? errors[error.message] : "Действие не выполнено. Попробуйте ещё раз.";
    return { error: message };
  }
  refresh();
  if (action === "invite_to_team") return { notice: "Приглашение отправлено." };
  return {};
}

async function teamPicture(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > 800_000) throw new Error();
  const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 24_000_000 });
  const format = (await image.metadata()).format ?? "";
  if (!["jpeg", "png", "webp"].includes(format)) throw new Error();
  const bytes = await image.rotate().resize(360, 360).webp({ quality: 76 }).toBuffer();
  if (bytes.length > 98_304) throw new Error();
  return bytes.toString("base64");
}

export async function createTeam(_state: TeamActionState, form: FormData) {
  const request = form.get("request");
  const name = String(form.get("team-name") ?? "").trim().normalize("NFC");
  const motto = String(form.get("team-motto") ?? "").trim().normalize("NFC");
  if (!isGameId(request) || [...name].length < 3 || [...name].length > 40) return { error: errors.invalid_name };
  if ([...motto].length > 120 || /[\p{Cc}]/u.test(motto)) return { error: errors.invalid_motto };
  let picture: string | null;
  try { picture = await teamPicture(form.get("team-picture")); }
  catch { return { error: errors.invalid_picture }; }
  return mutate("submit_team_creation", { request_id: request, name, motto: motto || null, picture });
}

export async function manageTeam(team: string, _state: TeamActionState, form: FormData) {
  const request = form.get("request");
  const player = form.get("player");
  const mode = form.get("operation");
  if (!isGameId(team) || !isGameId(request) || typeof mode !== "string") return { error: "Выбери действие." };
  if (["promote", "demote", "transfer"].includes(mode) && isGameId(player)) {
    if (mode === "transfer" && form.get("confirm-transfer") !== "on") return { error: "Подтверди передачу капитанства." };
    return mutate("manage_team", { request_id: request, team, action: mode, player });
  }
  if (mode !== "edit") return { error: "Выбери действие." };
  const cover = form.get("team-cover");
  const title = form.get("team-title");
  if (!teamCovers.some(item => item.id === cover)) return { error: errors.invalid_cover };
  if (title && !teamTitles.some(item => item.id === title)) return { error: errors.invalid_title };
  const motto = String(form.get("team-motto") ?? "").trim().normalize("NFC");
  if ([...motto].length > 120 || /[\p{Cc}]/u.test(motto)) return { error: errors.invalid_motto };
  let picture: string | null;
  try { picture = await teamPicture(form.get("team-picture")); }
  catch { return { error: errors.invalid_picture }; }
  const card = { motto, cover, title: title || null, removePicture: form.get("remove-picture") === "on" };
  const result = await mutate("manage_team", { request_id: request, team, action: "edit_card",
    motto: JSON.stringify(card), picture });
  if (result.error) return result;
  revalidatePath("/team");
  redirect("/team?card=saved");
}

export async function invitePlayer(_state: TeamActionState, form: FormData) {
  const nickname = normalizeHandle(form.get("player-nickname"));
  if (!nickname) {
    return { error: "Введите @ник игрока латиницей." };
  }
  return mutate("invite_to_team", { player_nickname: nickname });
}

export async function applyToTeam(team: string) {
  if (!isGameId(team)) return { error: errors.item_not_found };
  return mutate("apply_to_team", { team });
}

export async function answerTeamApplication(request: string, _state: TeamActionState, form: FormData) {
  const answer = form.get("answer");
  if (!isGameId(request) || (answer !== "accept" && answer !== "decline")) return { error: errors.invalid_invite };
  return mutate("answer_team_join", { request, accept: answer === "accept" });
}

export async function answerInvite(inviteId: string, _state: TeamActionState, form: FormData) {
  const answer = form.get("answer");
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(inviteId)
    || (answer !== "accept" && answer !== "decline")) return { error: errors.invalid_invite };
  return mutate("answer_team_invite", { invite_id: inviteId, accept_invite: answer === "accept" });
}

export async function saveCrewDisplay(team: string, pins: string[], revision: number) {
  const supabase = await serverSupabase();
  if (!supabase) return "Войди снова, чтобы сохранить витрину.";
  const { error } = await supabase.rpc("save_crew_display", { team, pins, revision });
  if (error) {
    if (error.message === "stale_display") return "Витрина изменилась. Обнови страницу перед редактированием.";
    if (error.message === "invalid_medal") return "Награда недоступна. Проверь утверждённые результаты.";
    if (error.message === "not_captain") return "Витрину меняет капитан или заместитель.";
    return "Не удалось сохранить витрину. Проверь связь и повтори.";
  }
  revalidatePath("/team");
  revalidatePath("/team/" + team);
  return null;
}
