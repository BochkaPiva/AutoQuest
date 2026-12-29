"use server";

import { normalizeRoomCode } from "@/lib/game-code";

import { refresh } from "next/cache";
import { gameNoticeDeliveryReady, queueGameNoticeDelivery } from "@/lib/game-notice-delivery";
import { isGameId } from "@/lib/game-registration";
import { gameIncidents, gameOperations, type GameIncident, type GameOperation } from "@/lib/game-operations";
import { serverSupabase } from "@/lib/supabase/server";

type Feedback = { error?: string; notice?: string; sent?: boolean };

const messages: Record<string, string> = {
  forbidden: "Для этой игры нужен допуск организатора.",
  stale: "Состояние игры изменилось. Проверьте обновлённый пульт.",
  invalid_state: "Это действие недоступно в текущем состоянии игры.",
  unavailable: "Сначала подготовьте и опубликуйте маршрут.",
  registration_open: "Старт доступен после завершения регистрации.",
  too_early: "Диспетчеру доступен запуск за час до старта. Для более раннего запуска проверьте роль и вход с 2FA.",
  no_teams: "Сначала нужен хотя бы один утверждённый состав.",
  incomplete_route: "Добавьте этапы и обязательные коды для каждого этапа.",
  invalid_message: "Введите сообщение длиной от 1 до 500 символов.",
  invalid_audience: "Выберите команду или этап этой игры.",
};

const success: Record<GameOperation, string> = {
  start: "Игра началась.",
  pause: "Игра на паузе.",
  resume: "Игра продолжена.",
  finish: "Игра завершена.",
  announce: "Сообщение отправлено в игровую комнату.",
};

export async function operateGame(game: string, _previous: Feedback, form: FormData): Promise<Feedback> {
  const action = form.get("action") as GameOperation;
  const rawVersion = form.get("version");
  const version = Number(rawVersion);
  if (!isGameId(game) || !gameOperations.includes(action) || typeof rawVersion !== "string"
    || !/^[0-9]{1,10}$/.test(rawVersion) || version > 2_147_483_647) return { error: "Не удалось выполнить действие." };

  const rawMessage = form.get("message");
  const message = typeof rawMessage === "string" ? rawMessage.trim() : null;
  if (action === "announce" && (!message || message.length > 500)) return { error: messages.invalid_message };
  const requestId = form.get("request-id");
  if (action === "announce" && requestId !== null && (typeof requestId !== "string" || !isGameId(requestId))) {
    return { error: "Не удалось выполнить действие." };
  }
  const wantsTelegram = action === "announce" && form.get("telegram") === "on";
  if (wantsTelegram && (!requestId || !gameNoticeDeliveryReady())) {
    return { error: "ШУМ сейчас недоступен. Можно отправить только в игровую комнату." };
  }
  const audience = form.get("audience");
  const team = audience === "team" ? form.get("recipient") : null;
  const stage = audience === "stage" ? form.get("recipient") : null;
  if ((audience !== null && audience !== "all" && audience !== "team" && audience !== "stage")
    || (audience === "team" && (typeof team !== "string" || !isGameId(team)))
    || (audience === "stage" && (typeof stage !== "string" || !/^[1-9]\d?$/.test(stage)))) {
    return { error: messages.invalid_audience };
  }

  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub) return { error: "Войдите снова, чтобы продолжить." };
  const notice = { game, version, message, kind: audience === "stage" || form.get("kind") === "hint" ? "hint" : "message",
    team: typeof team === "string" ? team : null, stage: stage === null ? null : Number(stage) };
  const { data, error } = action === "announce" && audience !== null
    ? typeof requestId === "string" && requestId
      ? await supabase.rpc("dispatch_game_notice", { ...notice, request_id: requestId, telegram: wantsTelegram })
      : await supabase.rpc("send_game_notice", notice)
    : await supabase.rpc("operate_game", { game, action, version, message });
  if (error) return { error: "Пульт временно недоступен. Проверьте состояние игры перед повтором." };
  // The launch-only session loses access on kickoff. Keep its confirmation visible.
  if (action !== "start" || !form.has("launch-only")) refresh();
  if (data === "ok") {
    queueGameNoticeDelivery();
    return { notice: wantsTelegram ? "В комнате. ШУМ поставил сообщение в очередь." : success[action], sent: action === "announce" };
  }
  return { error: typeof data === "string" && Object.hasOwn(messages, data) ? messages[data] : "Не удалось выполнить действие." };
}

const incidentErrors: Record<string, string> = {
  ...messages,
  confirmed: "Протокол уже утверждён.",
  changed_stage: "Этап уже изменился. Проверьте текущий этап команды.",
  invalid_team: "У команды нет утверждённого состава в этой игре.",
  disqualified: "Сначала верните команду в игру.",
  no_riddle: "На этом этапе нет загадки с точкой.",
  clock_gate: "Экипаж проходит заглушку своим кодом. Часы можно скорректировать через время экипажа.",
  no_point: "Сначала откройте команде точку.",
  invalid_code: "Такого кода нет на выбранном этапе.",
  invalid_player: "Игрока нет в утверждённом составе.",
  duplicate: "Код уже засчитан.",
  already_changed: "Это изменение уже действует.",
  invalid_threshold: "Новый порог должен быть ниже действующего и не меньше одного кода.",
  invalid_credit: "Можно добавить не больше, чем осталось до порога.",
};

export async function resolveIncident(game: string, requestId: string, form: FormData): Promise<Feedback & { stale?: boolean }> {
  const action = form.get("incident") as GameIncident;
  const team = form.get("team");
  const player = form.get("player");
  const stage = form.get("stage");
  const minutes = form.get("minutes");
  const rawVersion = form.get("version");
  const version = Number(rawVersion);
  const reason = form.get("reason");
  const code = form.get("code");
  const value = form.get("relief");
  const isRelief = action === "threshold" || action === "progress_credit";
  if (!isGameId(game) || !isGameId(requestId) || !gameIncidents.includes(action) || rawVersion === null
    || !Number.isInteger(version) || version < 0 || version > 2_147_483_647
    || (team !== null && (typeof team !== "string" || !isGameId(team)))
    || (player !== null && (typeof player !== "string" || !isGameId(player)))
    || (stage !== null && (typeof stage !== "string" || !/^[1-9]\d?$/.test(stage)))
    || (minutes !== null && (typeof minutes !== "string" || !/^-?\d{1,4}$/.test(minutes) || Math.abs(Number(minutes)) > 1440))
    || (isRelief && (typeof value !== "string" || !/^(?:[1-9]\d?|100)$/.test(value) || stage === null))
    || typeof reason !== "string" || !reason.trim() || reason.length > 400
    || (code !== null && (typeof code !== "string" || !normalizeRoomCode(code)))) {
    return { error: "Проверьте выбранное действие и причину." };
  }
  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub) return { error: "Войдите снова, чтобы продолжить." };
  const { data, error } = isRelief ? await supabase.rpc("apply_game_stage_relief", {
    game, request_id: requestId, version, action, stage: Number(stage), value: Number(value), reason: reason.trim(),
    ...(team ? { team } : {}),
  }) : await supabase.rpc("resolve_game_incident", {
    game, request_id: requestId, version, action, team, player,
    stage: stage === null ? null : Number(stage), reason: reason.trim(),
    code: typeof code === "string" ? code.trim().toUpperCase() : null, seconds: minutes === null ? null : Number(minutes) * 60,
  });
  if (error) return { error: "Нет подтверждения действия. Проверьте журнал перед повтором." };
  refresh();
  if (data === "ok") {
    queueGameNoticeDelivery();
    return { notice: "Решение записано в журнал.", sent: true };
  }
  return { error: typeof data === "string" && Object.hasOwn(incidentErrors, data)
    ? incidentErrors[data] : "Действие не выполнено.", stale: data === "stale" || data === "changed_stage" };
}
