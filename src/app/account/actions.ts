"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { cookies } from "next/headers";
import { authCookieOptions } from "@/lib/config";
import { isGameId } from "@/lib/game-registration";
import { gamePushDeviceCookie } from "@/lib/game-web-push";
import { telegramOnboardingCookie } from "@/lib/telegram-connection";
import { telegramBotReady } from "@/lib/telegram-server";
import { jsonObject } from "@/lib/supabase/json";
import { serverSupabase } from "@/lib/supabase/server";
import { authArrivalUrl, authDestination, signInUrl } from "@/lib/auth-destination";
import { normalizeHandle } from "@/lib/player-identity";
import { tryTelegramCityWelcome } from "@/lib/telegram-city";

export type ProfileFeedback = {
  issue?: { field: "nickname" | "city" | "name" | "documents" | "form"; message: string };
};

export async function saveProfile(next: string, _previous: ProfileFeedback, form: FormData): Promise<ProfileFeedback> {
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
  const { error } = await supabase.rpc("complete_player_profile", { ...values, p_acceptances: {
      rules: form.get("accept-rules")?.toString() ?? null, consent: form.get("accept-consent")?.toString() ?? null,
    } });
  if (error?.code === "23505") return { issue: { field: "nickname", message: "Этот @ник уже занят. Попробуйте другой." } };
  if (error?.code === "23503") return { issue: { field: "city", message: "Город недоступен. Выберите другой из списка." } };
  if (error?.message === "entry_documents_changed") return {
    issue: { field: "documents", message: "Документы обновились. Обнови страницу и проверь их перед сохранением." },
  };
  if (error) return { issue: { field: "form", message: "Профиль не сохранился. Попробуйте ещё раз." } };
  const playerId = session.data.claims.sub;
  after(async () => { await tryTelegramCityWelcome(playerId); });
  const destination = authDestination(next);
  const jar = await cookies();
  if (jar.get(telegramOnboardingCookie)?.value === playerId) {
    jar.set(telegramOnboardingCookie, "", { ...authCookieOptions, path: "/account", maxAge: 0 });
    if (telegramBotReady()) {
      const { data } = await supabase.rpc("player_telegram");
      if (jsonObject(data)?.state !== "connected") {
        redirect(`/account/telegram?${new URLSearchParams({ next: destination })}`);
      }
    }
  }
  redirect(authArrivalUrl(destination), "replace");
}

export async function signOut() {
  const supabase = await serverSupabase();
  const jar = await cookies();
  const device = jar.get(gamePushDeviceCookie)?.value;
  if (supabase && device && isGameId(device)) {
    const { error } = await supabase.rpc("detach_game_push_device", { device }).abortSignal(AbortSignal.timeout(2500));
    if (!error) jar.delete(gamePushDeviceCookie);
  }
  if (supabase) await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}
