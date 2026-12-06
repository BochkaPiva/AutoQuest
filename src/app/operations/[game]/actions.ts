"use server";

import { refresh } from "next/cache";
import { isGameId } from "@/lib/game-registration";
import { gameOperations, type GameOperation } from "@/lib/game-operations";
import { serverSupabase } from "@/lib/supabase/server";

type Feedback = { error?: string; notice?: string; sent?: boolean };

const messages: Record<string, string> = {
  forbidden: "Для этой игры нужен допуск организатора.",
  stale: "Состояние игры изменилось. Проверьте обновлённый пульт.",
  invalid_state: "Это действие недоступно в текущем состоянии игры.",
  unavailable: "Сначала подготовьте и опубликуйте маршрут.",
  registration_open: "Старт доступен после завершения регистрации.",
  no_teams: "Сначала нужен хотя бы один утверждённый состав.",
  incomplete_route: "Добавьте этапы и обязательные коды для каждого этапа.",
  invalid_message: "Введите текст подсказки длиной от 1 до 500 символов.",
};

const success: Record<GameOperation, string> = {
  start: "Игра началась.",
  pause: "Игра на паузе.",
  resume: "Игра продолжена.",
  finish: "Игра завершена.",
  announce: "Подсказка отправлена всем экипажам игры.",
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

  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub) return { error: "Войдите снова, чтобы продолжить." };
  const { data, error } = await supabase.rpc("operate_game", { game, action, version, message });
  if (error) return { error: "Пульт временно недоступен. Проверьте состояние игры перед повтором." };
  refresh();
  if (data === "ok") return { notice: success[action], sent: action === "announce" };
  return { error: typeof data === "string" && Object.hasOwn(messages, data) ? messages[data] : "Не удалось выполнить действие." };
}
