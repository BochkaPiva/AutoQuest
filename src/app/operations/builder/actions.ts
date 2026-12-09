"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { draftBuilderPath, type BuilderPayload } from "@/lib/game-builder";
import { isGameId } from "@/lib/game-registration";
import { requirePlayer } from "@/lib/supabase/profile-session";

const errors: Record<string, string> = {
  builder_forbidden: "У тебя больше нет доступа к этому сценарию.",
  builder_conflict: "Черновик изменился в другой вкладке. Открой свежую версию. Твоя правка сохранена в этой вкладке.",
  builder_locked: "Маршрут уже опубликован.",
  builder_invalid_payload: "Проверь заполнение полей и размер черновика.",
  builder_invalid_media: "Вложение недоступно. Убери его и выбери файл заново.",
  builder_invalid_title: "Проверь название игры.",
  builder_invalid_schedule: "Старт должен быть в будущем, а регистрация — завершиться до старта.",
  builder_invalid_meeting_point: "Укажи точку сбора.",
  builder_invalid_crew: "Проверь допустимый размер экипажа.",
  builder_invalid_stages: "Добавь хотя бы один этап.",
  builder_invalid_stage: "Проверь название, задание и подсказку этапа.",
  builder_invalid_point: "Проверь название и координаты точки.",
  builder_invalid_riddle: "Добавь формулировку загадки и допустимый ответ.",
  builder_invalid_code: "Используй пять латинских букв или цифр в каждом коде.",
  builder_duplicate_code: "Одинаковый код может встречаться в маршруте только один раз.",
  builder_required_code: "Добавь обязательный код на каждом этапе.",
};
const invalidFields: Record<string, string> = {
  builder_invalid_title: "title", builder_invalid_schedule: "startsAt", builder_invalid_meeting_point: "meetingPoint",
  builder_invalid_crew: "minPlayers", builder_invalid_stages: "stages", builder_invalid_stage: "stage-task",
  builder_invalid_point: "stage-point", builder_invalid_riddle: "stage-answer", builder_invalid_code: "stage-codes",
  builder_duplicate_code: "stage-codes", builder_required_code: "stage-codes",
};

function message(code?: string, details?: string) {
  const reason = code ? errors[code] : undefined;
  const step = details && /^\d{1,2}$/.test(details) ? `Этап ${details}. ` : "";
  return reason ? step + reason : "Не удалось выполнить действие. Повтори попытку.";
}

export async function checkBuilderDraft(draft: string, version: number, payload: BuilderPayload | null) {
  const { supabase } = await requirePlayer(draftBuilderPath(draft));
  if (!isGameId(draft) || !Number.isSafeInteger(version) || version < 1 || (payload && JSON.stringify(payload).length > 180_000))
    return { error: message("builder_invalid_payload") } as const;
  const { data, error } = await supabase.rpc("game_builder_check", { draft, expected_version: version, payload });
  if (error || data !== true) return {
    error: message(error?.message, error?.details), conflict: error?.message === "builder_conflict",
    field: error && invalidFields[error.message], position: error && /^\d{1,2}$/.test(error.details) ? Number(error.details) : undefined,
  } as const;
  return { checked: true } as const;
}

export async function createBuilderDraft(form: FormData) {
  const city = String(form.get("city") ?? "");
  const { supabase } = await requirePlayer("/operations/builder");
  if (!/^[a-z0-9-]{1,63}$/.test(city)) redirect("/operations/builder?status=city");
  const { data, error } = await supabase.rpc("game_builder_create", { city });
  if (error || !isGameId(data)) redirect(`/operations/builder?status=${error?.message === "builder_forbidden" ? "access"
    : error?.message === "builder_allowance_used" ? "limit" : "create"}`);
  redirect(draftBuilderPath(data));
}

export async function saveBuilderDraft(draft: string, version: number, payload: BuilderPayload) {
  const { supabase } = await requirePlayer(draftBuilderPath(draft));
  if (!isGameId(draft) || !Number.isSafeInteger(version) || version < 1 || !payload || JSON.stringify(payload).length > 180_000)
    return { error: message("builder_invalid_payload") } as const;
  const { data, error } = await supabase.rpc("game_builder_save", { draft, expected_version: version, payload });
  if (error || typeof data !== "number") return { error: message(error?.message, error?.details), conflict: error?.message === "builder_conflict" } as const;
  revalidatePath("/operations/builder");
  return { version: data } as const;
}

export async function publishBuilderDraft(draft: string, version: number) {
  const { supabase } = await requirePlayer(draftBuilderPath(draft));
  if (!isGameId(draft) || !Number.isSafeInteger(version) || version < 1) return { error: message("builder_invalid_payload") } as const;
  const { data, error } = await supabase.rpc("game_builder_publish", { draft, expected_version: version });
  if (error || !isGameId(data)) return { error: message(error?.message, error?.details), conflict: error?.message === "builder_conflict" } as const;
  for (const path of ["/games", "/operations", "/operations/builder", draftBuilderPath(draft)]) revalidatePath(path);
  return { gameId: data } as const;
}
