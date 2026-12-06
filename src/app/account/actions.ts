"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { serverSupabase } from "@/lib/supabase/server";
import { authDestination, signInUrl } from "@/lib/auth-destination";
import { normalizeHandle } from "@/lib/player-identity";

export type ProfileFeedback = {
  issue?: { field: "nickname" | "city" | "name" | "documents" | "form"; message: string };
  saved?: true;
};

export async function saveProfile(next: string | null, _previous: ProfileFeedback, form: FormData): Promise<ProfileFeedback> {
  const nickname = normalizeHandle(form.get("nickname"));
  const city = form.get("city");
  const rawName = form.get("display-name");
  const name = typeof rawName === "string" ? rawName.trim().normalize("NFC") : "";
  if (!nickname) return { issue: { field: "nickname", message: "Допустимы 3–24 латинские буквы, цифры и знак _." } };
  if (typeof city !== "string" || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(city)) {
    return { issue: { field: "city", message: "Выберите город для афиши." } };
  }
  if ([...name].length > 40 || /[\p{Cc}]/u.test(name)) {
    return { issue: { field: "name", message: "Укажите имя до 40 символов." } };
  }

  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub || session.data.claims.is_anonymous === true) redirect(signInUrl(next));

  const values = { p_nickname: nickname, p_city: city, p_name: name || null };
  const { error } = next === null
    ? await supabase.rpc("save_player_profile", { ...values, p_edit_name: true })
    : await supabase.rpc("complete_player_profile", { ...values, p_acceptances: {
      rules: form.get("accept-rules")?.toString() ?? null, consent: form.get("accept-consent")?.toString() ?? null,
    } });
  if (error?.code === "23505") return { issue: { field: "nickname", message: "Этот @ник уже занят. Попробуйте другой." } };
  if (error?.code === "23503") return { issue: { field: "city", message: "Город недоступен. Выберите другой из списка." } };
  if (error?.message === "entry_documents_changed") return {
    issue: { field: "documents", message: "Документы обновились. Обнови страницу и проверь их перед сохранением." },
  };
  if (error) return { issue: { field: "form", message: "Профиль не сохранился. Попробуйте ещё раз." } };
  if (next !== null) redirect(authDestination(next));
  refresh();
  return { saved: true };
}

export async function signOut() {
  const supabase = await serverSupabase();
  if (supabase) await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}
