import "server-only";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { siteOrigin, supabaseConfig } from "@/lib/config";

type BotResult = "sent" | "blocked" | "retry";
type BotEvent = {
  p_action: "claim" | "delivered" | "blocked" | "reachable" | "oidc_reserve" | "oidc_delivered";
  p_hash?: string;
  p_chat?: string;
  p_label?: string;
  p_player?: string;
  p_at?: string;
};

export function telegramBotReady(): boolean {
  return Boolean(supabaseConfig() && siteOrigin()?.startsWith("https://")
    && process.env.SUPABASE_SECRET_KEY && process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_WEBHOOK_SECRET);
}

export function pairingHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function telegramBotEvent(args: BotEvent): Promise<{ result: string; chat?: string } | null> {
  const config = supabaseConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!config || !key) return null;
  const client = createClient(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const response = await client.rpc("telegram_bot_event", args).abortSignal(AbortSignal.timeout(4500));
  return response.error ? null : response.data;
}

export async function sendShum(chat: string, text: string, link: { title: string; path: string }): Promise<BotResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const origin = siteOrigin();
  const chatId = Number(chat);
  if (!token || !origin?.startsWith("https://") || !Number.isSafeInteger(chatId) || chatId <= 0) return "retry";
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId, text,
        reply_markup: { inline_keyboard: [[{ text: link.title, url: new URL(link.path, origin).href }]] },
      }),
      signal: AbortSignal.timeout(4500),
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body?.ok === true) return "sent";
    return response.status === 403 ? "blocked" : "retry";
  } catch {
    return "retry";
  }
}

export async function tryTelegramWelcome(playerId: string) {
  if (!telegramBotReady() || process.env.TELEGRAM_LOGIN_BOT_ACCESS !== "true") return;
  const attempt = await telegramBotEvent({ p_action: "oidc_reserve", p_player: playerId });
  if (!attempt?.chat) return;
  if (await sendShum(attempt.chat, "ШУМ на связи. Когда понадобится, позову тебя сюда. До встречи на маршруте.",
    { title: "Открыть MADZONE", path: "/" }) === "sent") {
    await telegramBotEvent({ p_action: "oidc_delivered", p_player: playerId, p_chat: attempt.chat });
  }
}
