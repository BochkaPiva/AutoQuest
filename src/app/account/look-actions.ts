"use server";

import { revalidatePath } from "next/cache";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { accentKeys, backdropKeys, type Accent, type ProfileLook } from "@/lib/profile-look";

function failure(message: string) {
  if (message.includes("look_changed")) return "Оформление изменилось на другом устройстве. Обнови страницу.";
  if (message.includes("look_locked")) return "Этот предмет ещё не открыт. Обнови коллекцию.";
  if (message.includes("team_access")) return "Доступ к оформлению экипажа изменился.";
  return "Не удалось сохранить. Проверь связь и повтори.";
}

export async function savePlayerLook(look: ProfileLook, revision: number) {
  const { supabase, profile } = await requirePlayer("/account");
  if (!accentKeys.includes(look?.accent) || !backdropKeys.includes(look?.backdrop)
    || !Array.isArray(look.pins) || look.pins.length > 3 || new Set(look.pins).size !== look.pins.length
    || look.pins.some(id => typeof id !== "string" || !/^[a-z-]{1,50}$/.test(id)) || !Number.isSafeInteger(revision)) {
    return { error: "Проверь выбранные медали и цвет." };
  }
  const { error, data } = await supabase.rpc("save_player_look", {
    p_accent: look.accent, p_backdrop: look.backdrop, p_pins: look.pins, p_revision: revision,
  });
  if (error || typeof data !== "number") return { error: failure(error?.message ?? "") };
  revalidatePath("/account");
  revalidatePath("/account/arsenal");
  if (profile?.nickname) revalidatePath("/players/" + profile.nickname);
  return { revision: data };
}

export async function saveTeamAccent(id: string, accent: Accent, previous: Accent) {
  const { supabase } = await requirePlayer("/team");
  if (!accentKeys.includes(accent) || accent === "pearl" || !accentKeys.includes(previous) || typeof id !== "string")
    return "Проверь выбранный цвет.";
  const { error } = await supabase.rpc("save_team_accent", { p_team: id, p_accent: accent, p_previous: previous });
  if (error) return failure(error.message);
  revalidatePath("/team");
  return null;
}
