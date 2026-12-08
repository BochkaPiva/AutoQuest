import "server-only";
import { adminSupabase } from "@/lib/supabase/admin";
import { jsonObject } from "@/lib/supabase/json";
import { deliverShum, deliverShumPicture, telegramBotReady } from "@/lib/telegram-server";

function cityInvites() {
  const links = new Map<string, string>();
  const configured = process.env.TELEGRAM_CITY_CHAT_LINKS;
  if (!configured) return links;
  try {
    const values: unknown = JSON.parse(configured);
    if (!values || typeof values !== "object" || Array.isArray(values)) return links;
    for (const [city, value] of Object.entries(values)) {
      if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(city) || typeof value !== "string") continue;
      const url = URL.parse(value);
      if (url?.origin === "https://t.me" && !url.search && !url.hash && !url.username && !url.password
        && /^\/(?:(?:\+|joinchat\/)[\w-]{8,}|[A-Za-z][A-Za-z0-9_]{3,31})$/.test(url.pathname)) {
        links.set(city, url.href);
      }
    }
  } catch {
    console.warn("MADZONE Telegram city links could not be parsed.");
  }
  return links;
}

export async function tryTelegramCityWelcome(playerId: string) {
  if (!telegramBotReady()) return;
  const admin = adminSupabase();
  const invites = cityInvites();
  if (!admin) return;
  const { data } = await admin.rpc("reserve_telegram_onboarding", { p_player: playerId, p_cities: [...invites.keys()] });
  const target = jsonObject(data);
  if (typeof target?.chat !== "string" || typeof target.city !== "string"
    || typeof target.name !== "string" || typeof target.nickname !== "string") return;
  const club = target.club === true;
  const link = target.invite === true ? invites.get(target.city) : undefined;
  const greeting = club ? `@${target.nickname}, добро пожаловать в MADZONE.\n\nТвой город — ${target.name}.`
    : `@${target.nickname}, на связи ${target.name}.`;
  const text = link ? `${greeting} В беседе собирают экипажи и обсуждают ближайшие игры.\n\nУвидимся на маршруте.`
    : `${greeting} Местная беседа ещё готовится. А пока — к афише.`;
  const button = link ? { title: "В беседу города", path: link } : { title: "К афише", path: "/games" };
  const delivery = club ? await deliverShumPicture(target.chat, text, button, "club")
    : await deliverShum(target.chat, text, button);
  if (delivery.status === "sent" || delivery.status === "uncertain") {
    // Telegram may have accepted a message before the connection dropped.
    await admin.rpc("finish_telegram_onboarding", { p_player: playerId, p_club: club, ...(link ? { p_city: target.city } : {}) });
  }
}
