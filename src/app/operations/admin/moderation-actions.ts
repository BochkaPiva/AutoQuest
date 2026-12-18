"use server";

import { refresh } from "next/cache";
import { queueCommandNoticeDelivery } from "@/lib/command-notice-delivery";
import { isGameId } from "@/lib/game-registration";
import { playerSession } from "@/lib/supabase/profile-session";

type Feedback = { error?: string; notice?: string; mfa?: boolean };
export async function moderate(_previous: Feedback, form: FormData): Promise<Feedback> {
  const target = form.get("target");
  const request = form.get("request");
  const action = form.get("moderation");
  const version = Number(form.get("reviewVersion"));
  const reason = typeof form.get("reason") === "string" ? String(form.get("reason")).trim() : "";
  const stage = form.get("reviewStage");
  const note = action === "revise_game" && typeof stage === "string" && /^[1-9]\d?$/.test(stage)
    ? `Этап ${stage}. ${reason}` : reason;
  if (!isGameId(target) || !isGameId(request) || typeof action !== "string" ||
    !["approve", "reject", "approve_game", "revise_game", "reject_game", "restrict_player", "restore_player", "archive_game", "archive_draft"].includes(action)) {
    return { error: "Обнови страницу и повтори действие." };
  }
  if (!["approve", "approve_game"].includes(action) && (reason.length < 3 || note.length > 300))
    return { error: "Укажи причину до 300 символов." };
  if (["approve_game", "revise_game", "reject_game"].includes(action) && (!Number.isSafeInteger(version) || version < 1))
    return { error: "Открой текущую версию маршрута." };
  const session = await playerSession();
  if (!session) return { error: "Войди снова." };
  const result = action === "approve" || action === "reject"
    ? await session.supabase.rpc("moderate_team_creation", { request_id: target, approve: action === "approve",
      ...(action === "reject" ? { reason } : {}) })
    : action === "approve_game" || action === "revise_game"
      ? await session.supabase.rpc("review_game_draft", { draft: target, review_version: version, approve: action === "approve_game",
        ...(action === "revise_game" ? { note } : {}) })
      : action === "reject_game" ? await session.supabase.rpc("reject_game_draft", { draft: target, review_version: version, reason })
        : await session.supabase.rpc("change_platform_moderation", { request_id: request, target, action, reason });
  if (result.error) {
    const messages: Record<string, Feedback> = {
      fresh_mfa_required: { error: "Подтверди второй фактор и повтори действие.", mfa: true },
      platform_forbidden: { error: "Действие доступно Командованию." },
      city_review_forbidden: { error: "Решение может принять действующий комендант этого города." },
      decision_already_made: { error: "Заявка уже рассмотрена." },
      name_taken: { error: "Название экипажа занято." },
      player_in_team: { error: "Игрок уже в другом экипаже." },
      player_restricted: { error: "Доступ игрока ограничен." },
      telegram_required: { error: "Игроку нужно восстановить связь с ШУМом." },
      protected_player: { error: "Сначала передай полномочия этого игрока." },
      protected_game: { error: "В архив можно убрать черновик или незачётную игру без заявок и запуска." },
      builder_invalid_schedule: { error: "Регистрация уже должна была закрыться. Верни маршрут автору для изменения времени." },
      builder_invalid_main_game: { error: "Основная игра недоступна или назначена раньше приквела. Верни маршрут автору для уточнения привязки." },
      builder_invalid_prequel: { error: "Приквел уже привязан, недоступен или стартует слишком поздно. Верни маршрут автору для уточнения привязки." },
      builder_conflict: { error: "Автор отправил другую версию. Открой её перед решением." },
    };
    return messages[result.error.message] ?? { error: "Действие не выполнено. Обнови страницу и повтори." };
  }
  if (["approve_game", "revise_game", "reject_game"].includes(action)) queueCommandNoticeDelivery();
  refresh();
  return { notice: "Изменение сохранено." };
}
