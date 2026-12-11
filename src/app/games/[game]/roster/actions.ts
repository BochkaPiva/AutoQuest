"use server";

import { refresh, revalidatePath } from "next/cache";
import { isGameId } from "@/lib/game-registration";
import { serverSupabase } from "@/lib/supabase/server";
import { normalizeHandle } from "@/lib/player-identity";

export type RosterFeedback = { error?: string; notice?: string };

const errors: Record<string, string> = {
  registration_closed: "Приём заявок завершён.",
  not_captain: "Состав могут менять капитан и заместитель.",
  roster_locked: "Состав уже утверждён.",
  roster_missing: "Сначала выберите участников.",
  invalid_roster_size: "Проверьте размер состава по условиям игры.",
  invalid_members: "Состав команды изменился. Обновите страницу и выберите участников заново.",
  invalid_guests: "Проверьте ники гостей. Игрок из основного состава выбирается во вкладке «Основной».",
  invite_unavailable: "Приглашение больше недоступно.",
  unconfirmed_guests: "Дождитесь ответов гостей или уберите их из состава.",
  too_few_members: "Для зачётной игры минимум половина состава должна быть из своей команды.",
  membership_changed: "Состав команды изменился. Откройте заявку снова.",
  player_already_registered: "Кто-то из участников уже заявлен за другой экипаж.",
  invalid_stage_lead: "Выберите ответственного из подтверждённого состава.",
};

function message(error: { code: string; message: string }) {
  return error.code === "P0001" && Object.hasOwn(errors, error.message)
    ? errors[error.message] : "Действие не выполнено. Попробуйте ещё раз.";
}

export async function saveRoster(game: string, _state: RosterFeedback, form: FormData): Promise<RosterFeedback> {
  if (!isGameId(game)) return { error: "Игра недоступна." };
  const members = form.getAll("members");
  const guests = form.getAll("guests").map((name) => isGameId(name) ? name.toLowerCase() : normalizeHandle(name));
  const intent = form.get("intent");
  const stageLead = form.get("stageLead");
  if (intent !== "save" && intent !== "lock") return { error: "Выберите действие." };
  if (members.length + guests.length > 20 || !members.every(isGameId)
    || !guests.every((guest) => guest !== null)) return { error: "Проверьте состав и @ники гостей." };

  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub) return { error: "Войдите снова, чтобы продолжить." };
  if (stageLead && !isGameId(stageLead)) return { error: errors.invalid_stage_lead };
  const { error } = intent === "lock" && isGameId(stageLead)
    ? await supabase.rpc("submit_game_roster_with_lead", { game, members, guests, lead: stageLead })
    : await supabase.rpc(intent === "lock" ? "submit_game_roster" : "edit_game_roster", { game, members, guests });
  if (error) return { error: message(error) };
  revalidatePath("/team");
  refresh();

  return { notice: intent === "lock" ? "Состав утверждён." : "Черновик сохранён." };
}

export async function answerGuest(
  game: string, team: string, _state: RosterFeedback, form: FormData,
): Promise<RosterFeedback> {
  const intent = form.get("answer");
  if (!isGameId(game) || !isGameId(team) || (intent !== "accept" && intent !== "decline")) {
    return { error: errors.invite_unavailable };
  }
  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub) return { error: "Войдите снова, чтобы продолжить." };
  const { error } = await supabase.rpc("answer_game_guest", { game, team, accept: intent === "accept" });
  if (error) return { error: message(error) };
  revalidatePath("/team");
  refresh();
  return { notice: intent === "accept" ? "Участие подтверждено." : "Приглашение отклонено." };
}

export async function inviteGuestToGame(game: string, value: string): Promise<RosterFeedback> {
  const nickname = normalizeHandle(value);
  if (!isGameId(game) || !nickname) return { error: errors.invalid_guests };
  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub) return { error: "Войдите снова, чтобы продолжить." };
  const { error } = await supabase.rpc("invite_game_guest", { game, nickname });
  if (error) return { error: message(error) };
  revalidatePath("/team");
  refresh();
  return { notice: "Приглашение отправлено." };
}
