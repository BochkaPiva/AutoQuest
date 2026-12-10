"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { cityActions } from "@/lib/city-administration";
import { isGameId } from "@/lib/game-registration";
import { normalizeHandle } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";

type Feedback = { error?: string; notice?: string; mfa?: boolean; conflict?: boolean };
const messages: Record<string, string> = {
  forbidden: "Для этого действия нужен доступ к городу.",
  invalid_player: "Проверьте ник игрока.",
  invitation_unavailable: "Приглашение уже недоступно.",
  last_operator: "Сначала назначьте другого диспетчера, чтобы игра осталась под контролем.",
  unchanged: "Назначение уже в этом состоянии или относится к другому городу.",
  city_occupied: "Сначала сними действующего коменданта или отзови ожидающее приглашение.",
  assignment_changed: "Назначение изменилось. Проверь, у кого сейчас есть права.",
  confirmation_required: "Открой карточку коменданта и подтверди отзыв с причиной.",
  unlimited_author: "У игрока уже есть бессрочный допуск. Чтобы заменить его разовыми, сначала отзови текущий.",
  term_exceeds_access: "Срок назначения выходит за пределы твоих полномочий.",
  quota_reserved: "Лимит меньше числа игр, уже отправленных на проверку.",
  player_mfa_required: "Игроку нужно сначала настроить и подтвердить двухфакторную защиту.",
  invalid: "Проверь срок и количество доступных игр.",
};

const managedRoles = { grant_author: "organizer", invite: "commander", grant_owner: "owner", revoke_owner: "owner_revoke" } as const;

export async function changeCityAccess(_previous: Feedback, form: FormData): Promise<Feedback> {
  const action = form.get("action");
  const city = form.get("city");
  const game = form.get("game");
  const invite = form.get("invite");
  const commander = form.get("commander");
  const assignedAt = form.get("assignedAt");
  const request = form.get("request");
  const reason = typeof form.get("reason") === "string" ? String(form.get("reason")).trim().replace(/\s+/g, " ") : "";
  const rawNickname = form.get("nickname");
  const nickname = typeof rawNickname === "string" ? normalizeHandle(rawNickname.replace(/^@/, "")) : null;
  if (typeof action !== "string" || !Object.hasOwn(cityActions, action)
    || (city !== null && (typeof city !== "string" || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(city)))
    || (game !== null && !isGameId(game)) || (invite !== null && !isGameId(invite))
    || (rawNickname !== null && !nickname)) return { error: "Проверьте данные назначения." };
  if (action === "revoke_admin" && (typeof city !== "string" || !isGameId(commander) || !isGameId(request)
    || typeof assignedAt !== "string" || assignedAt.length > 40 || !Number.isFinite(Date.parse(assignedAt)) || reason.length < 3 || reason.length > 300))
    return { error: "Укажи причину отзыва и проверь назначение." };
  const session = await playerSession();
  if (!session) return { error: "Войдите снова." };
  const role = Object.hasOwn(managedRoles, action) ? managedRoles[action as keyof typeof managedRoles] : undefined;
  const date = String(form.get("role-until") ?? "");
  const term = date ? new Date(`${date}T23:59:59.999+06:00`) : null;
  const quota = String(form.get("role-games") ?? "");
  if (role && (!nickname || !isGameId(request) || term && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(term.getTime())
    || term.getTime() <= Date.now() || term.toISOString().slice(0, 10) !== date)
    || role === "organizer" && (!/^\d{1,5}$/.test(quota) || Number(quota) > 10000))) return { error: messages.invalid };
  const { data, error } = role && nickname && isGameId(request)
    ? await session.supabase.rpc("command_change_role", { role_name: role, nickname, request_id: request,
      city: typeof city === "string" ? city : undefined, term_until: term?.toISOString(),
      games: role === "organizer" ? Number(quota) : undefined })
    : action === "revoke_admin" && typeof city === "string" && isGameId(commander) && isGameId(request) && typeof assignedAt === "string"
    ? await session.supabase.rpc("revoke_city_commander", { city, commander, assigned_at: assignedAt, reason, request_id: request })
    : await session.supabase.rpc("change_city_access", { action, city, game, invite, nickname });
  if (error) return { error: "Не удалось выполнить действие. Проверьте текущее назначение перед повтором." };
  if (data === "mfa") return { error: "Снова подтвердите второй фактор.", mfa: true };
  if (data === "assignment_changed") return { error: messages.assignment_changed, conflict: true };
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
