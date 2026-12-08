import "server-only";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { siteOrigin, supabaseConfig } from "@/lib/config";

type BotResult = "sent" | "blocked" | "retry";
export type BotDelivery = { status: "sent" | "unavailable" | "retry" | "failed" | "uncertain"; delay?: number };
type ShumLink = { title: string; path: string };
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

export function telegramServiceClient() {
  const config = supabaseConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!config || !key) return null;
  return createClient(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function telegramBotEvent(args: BotEvent): Promise<{ result: string; chat?: string } | null> {
  const client = telegramServiceClient();
  if (!client) return null;
  const response = await client.rpc("telegram_bot_event", args).abortSignal(AbortSignal.timeout(4500));
  return response.error ? null : response.data;
}

export async function deliverShum(chat: string, text: string, link: ShumLink, photoPath?: string): Promise<BotDelivery> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const origin = siteOrigin();
  const chatId = Number(chat);
  if (!token || !origin?.startsWith("https://") || !Number.isSafeInteger(chatId) || chatId <= 0) return { status: "failed" };
  try {
    const method = photoPath ? "sendPhoto" : "sendMessage";
    const content = photoPath ? { photo: new URL(photoPath, origin).href, caption: text } : { text };
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId, ...content,
        reply_markup: { inline_keyboard: [[{ text: link.title, url: new URL(link.path, origin).href }]] },
      }),
      signal: AbortSignal.timeout(photoPath ? 8000 : 4500),
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body?.ok === true) return { status: "sent" };
    if (response.status === 403) return { status: "unavailable" };
    if (response.status === 429) return { status: "retry", delay: Number(body?.parameters?.retry_after) || 30 };
    if (body?.ok !== false) return { status: "uncertain" };
    return { status: response.status >= 500 ? "retry" : "failed" };
  } catch {
    return { status: "uncertain" };
  }
}

function botResult({ status }: BotDelivery): BotResult {
  return status === "sent" ? "sent" : status === "unavailable" ? "blocked" : "retry";
}

export async function sendShum(chat: string, text: string, link: ShumLink): Promise<BotResult> {
  return botResult(await deliverShum(chat, text, link));
}

export async function sendShumWelcome(chat: string, text: string): Promise<BotResult> {
  const link = { title: "Открыть MADZONE", path: "/" };
  const photo = await deliverShum(chat, text, link, "/images/shum-telegram-welcome.jpg");
  return photo.status === "failed" ? sendShum(chat, text, link) : botResult(photo);
}

export async function tryTelegramWelcome(playerId: string) {
  if (!telegramBotReady() || process.env.TELEGRAM_LOGIN_BOT_ACCESS !== "true") return;
  const attempt = await telegramBotEvent({ p_action: "oidc_reserve", p_player: playerId });
  if (!attempt?.chat) return;
  if (await sendShumWelcome(attempt.chat, "ШУМ на связи. Когда понадобится, позову тебя сюда. До встречи на маршруте.") === "sent") {
    await telegramBotEvent({ p_action: "oidc_delivered", p_player: playerId, p_chat: attempt.chat });
  }
}
