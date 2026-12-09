"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { cityActions } from "@/lib/city-administration";
import { isGameId } from "@/lib/game-registration";
import { normalizeHandle } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";

type Feedback = { error?: string; notice?: string; mfa?: boolean };
const messages: Record<string, string> = {
  forbidden: "Для этого действия нужен доступ к городу.",
  invalid_player: "Проверьте ник игрока.",
  invitation_unavailable: "Приглашение уже недоступно.",
  last_operator: "Сначала назначьте другого диспетчера, чтобы игра осталась под контролем.",
  unchanged: "Назначение уже в этом состоянии или относится к другому городу.",
  city_occupied: "Сначала сними действующего коменданта или отзови ожидающее приглашение.",
  unlimited_author: "У игрока уже есть бессрочный допуск. Чтобы заменить его разовыми, сначала отзови текущий.",
};

export async function changeCityAccess(_previous: Feedback, form: FormData): Promise<Feedback> {
  const action = form.get("action");
  const city = form.get("city");
  const game = form.get("game");
  const invite = form.get("invite");
  const rawNickname = form.get("nickname");
  const nickname = typeof rawNickname === "string" ? normalizeHandle(rawNickname.replace(/^@/, "")) : null;
  if (typeof action !== "string" || !Object.hasOwn(cityActions, action)
    || (city !== null && (typeof city !== "string" || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(city)))
    || (game !== null && !isGameId(game)) || (invite !== null && !isGameId(invite))
    || (rawNickname !== null && !nickname)) return { error: "Проверьте данные назначения." };
  const session = await playerSession();
  if (!session) return { error: "Войдите снова." };
  const { data, error } = await session.supabase.rpc("change_city_access", { action, city, game, invite, nickname });
  if (error) return { error: "Не удалось выполнить действие. Проверьте текущее назначение перед повтором." };
  if (data === "mfa") return { error: "Снова подтвердите второй фактор.", mfa: true };
  refresh();
  if (data === "ok") return { notice: "Назначение обновлено." };
  return { error: typeof data === "string" && Object.hasOwn(messages, data) ? messages[data] : "Действие недоступно." };
}

export async function addManagedCity(_previous: Feedback, form: FormData): Promise<Feedback> {
  const slug = String(form.get("slug") ?? "").trim().toLowerCase();
  const name = String(form.get("name") ?? "").trim();
  const zone = String(form.get("time-zone") ?? "").trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 63 || name.length < 2 || name.length > 100 || zone.length > 100)
    return { error: "Проверьте название, адрес и часовой пояс." };
  const session = await playerSession();
  if (!session) return { error: "Войдите снова." };
  const { data, error } = await session.supabase.rpc("add_managed_city", { slug, name, time_zone: zone });
  if (data === "mfa") return { error: "Снова подтвердите второй фактор.", mfa: true };
  if (data === "duplicate") return { error: "Этот адрес города уже занят." };
  if (data === "invalid") return { error: "Проверьте часовой пояс города." };
  if (error || data !== "ok") return { error: "Не удалось добавить город." };
  redirect(`/operations/admin?city=${slug}`);
}
