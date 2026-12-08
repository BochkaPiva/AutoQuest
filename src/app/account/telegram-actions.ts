"use server";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { authCookieOptions, siteOrigin } from "@/lib/config";
import { authDestinationCookie, secondFactorUrl, securityEmailIntentCookie } from "@/lib/auth-destination";
import { pairingHash, telegramBotReady } from "@/lib/telegram-server";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import { isCanonicalAuthRequest } from "@/lib/supabase/server";
import { jsonObject } from "@/lib/supabase/json";
import { botPairCookie, telegramLinkIntentCookie } from "@/lib/telegram-connection";
import { tryTelegramCityWelcome } from "@/lib/telegram-city";

export type TelegramActionState = { error?: string };
const pairCookieOptions = { ...authCookieOptions, path: "/account" };
const messages: Record<string, string> = {
  pairing_expired: "Ссылка истекла. Открой новую.",
  telegram_wrong_account: "В ШУМ нужно зайти с того же Telegram, которым ты входишь в MADZONE.",
  telegram_in_use: "Этот Telegram уже подключён к другому профилю MADZONE.",
  already_connected: "ШУМ уже подключён. Обнови профиль.",
};

export async function changeTelegram(_: TelegramActionState, form: FormData): Promise<TelegramActionState> {
  const action = form.get("intent");
  if (action !== "start" && action !== "confirm" && action !== "cancel" && action !== "disconnect") return {};
  const session = await playerSession();
  if (!session || session.error || !playerIsReady(session.profile)) return { error: "Войди снова, чтобы продолжить." };
  const assurance = await session.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.error || !assurance.data) return { error: "Не удалось проверить сессию. Войди снова." };
  if (assurance.data.nextLevel === "aal2" && assurance.data.currentLevel !== "aal2") {
    redirect(secondFactorUrl("/account"));
  }
  if ((action === "start" || action === "confirm") && !telegramBotReady()) return { error: "Подключение ШУМа сейчас недоступно." };
  const pairToken = action === "start" ? `connect_${randomBytes(24).toString("base64url")}` : null;
  const { error } = await session.supabase.rpc("player_telegram", {
    p_action: action, p_hash: pairToken ? pairingHash(pairToken) : null,
  });
  if (error) return { error: messages[error.message] ?? "Не удалось выполнить действие. Повтори попытку." };
  if (action === "confirm") after(async () => { await tryTelegramCityWelcome(session.userId); });
  const jar = await cookies();
  jar.set(botPairCookie, pairToken ?? "", { ...pairCookieOptions, maxAge: pairToken ? 600 : 0 });
  refresh();
  return {};
}

export async function addTelegramLogin() {
  const session = await playerSession();
  const origin = siteOrigin();
  const failure = "/account?telegram=login_failed#telegram";
  if (!session || session.error || !playerIsReady(session.profile) || !origin
    || process.env.TELEGRAM_LOGIN_ENABLED !== "true" || process.env.TELEGRAM_IDENTITY_LINKING !== "true") redirect(failure);
  if (!await isCanonicalAuthRequest(origin)) redirect(new URL("/account#telegram", origin).href);
  const assurance = await session.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.error || !assurance.data) redirect(failure);
  if (assurance.data.nextLevel === "aal2" && assurance.data.currentLevel !== "aal2") {
    redirect(secondFactorUrl("/account"));
  }
  const { data: status, error: statusError } = await session.supabase.rpc("player_telegram");
  const telegram = jsonObject(status);
  if (statusError || telegram?.state !== "connected" || telegram.loginLinked) redirect(failure);
  const { data, error } = await session.supabase.auth.linkIdentity({
    provider: "custom:telegram", options: { redirectTo: new URL("/auth/callback", origin).href },
  });
  if (error || !data.url) redirect(failure);
  const jar = await cookies();
  jar.set(authDestinationCookie, "", { ...authCookieOptions, path: "/auth/callback", maxAge: 0 });
  jar.set(securityEmailIntentCookie, "", { ...authCookieOptions, path: "/auth/callback", maxAge: 0 });
  jar.set(telegramLinkIntentCookie, session.userId, {
    ...authCookieOptions, path: "/auth/callback", maxAge: 600,
  });
  redirect(data.url);
}
