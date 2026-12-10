import "server-only";
import { after } from "next/server";
import { adminSupabase } from "@/lib/supabase/admin";
import { jsonObject } from "@/lib/supabase/json";
import { tryTelegramCityWelcome } from "@/lib/telegram-city";
import { deliverShum, deliverShumPicture, telegramBotEvent } from "@/lib/telegram-server";
import { miniBotToken } from "@/lib/telegram-mini-server";

export async function respondToTelegramStart(chat: string, update: number, date: string): Promise<number> {
  const admin = adminSupabase();
  if (!admin) return 502;
  const reservation = await admin.rpc("reserve_telegram_start", { p_chat: Number(chat), p_update: update, p_date: date })
    .abortSignal(AbortSignal.timeout(4500));
  const context = jsonObject(reservation.data);
  const state = context?.state;
  if (state === "duplicate") return 200;
  if (!context || state === "busy") return 502;

  const delivery = await sendStartReply(chat, context);
  if (delivery.status === "retry" || delivery.status === "failed") return 502;
  if (delivery.status === "sent") {
    await telegramBotEvent({ p_action: "reachable", p_chat: chat, p_at: date });
  }
  const finish = await admin.rpc("finish_telegram_start", {
    p_chat: Number(chat), p_update: update,
    p_intro: state === "new" && delivery.status !== "unavailable",
  }).abortSignal(AbortSignal.timeout(4500));
  const player = context.player;
  if (!finish.error && delivery.status === "sent" && typeof player === "string") {
    after(async () => { await tryTelegramCityWelcome(player); });
  }
  return finish.error ? 502 : 200;
}

function sendStartReply(chat: string, context: Record<string, unknown>) {
  if (context.state === "new") {
    return deliverShumPicture(chat,
      "Сигнал поймал.\n\nЯ ШУМ, диспетчер MADZONE. Собирай экипаж, решай загадки и ищи коды в своём городе.",
      { title: "Познакомиться с MADZONE", path: "/" }, "first-contact");
  }
  if (context.state === "setup") {
    return deliverShum(chat, "Ты на связи. Заполни игровой ник и город, чтобы я мог направить тебя к своим.",
      { title: "Закончить профиль", path: "/account/setup" });
  }
  if (context.state === "player" && typeof context.nickname === "string") {
    const game = context.game;
    if (miniBotToken()) {
      return deliverShum(chat, typeof game === "string" ? `На связи, @${context.nickname}. Твоя игра уже идёт.`
        : `На связи, @${context.nickname}. Загляни в афишу.`,
        { title: "Игры MADZONE", path: "/mini-app", webApp: true });
    }
    if (typeof game === "string") {
      return deliverShum(chat, `На связи, @${context.nickname}. Твоя игра уже началась.`,
        { title: "Вернуться в игру", path: `/games/${game}/room` });
    }
    return deliverShum(chat, `На связи, @${context.nickname}. Ближайшие игры в афише.`,
      { title: "К афише", path: "/games" });
  }
  return deliverShum(chat, "Снова на связи. Когда будешь готов, заходи в MADZONE. Начнём с игрового ника и города.",
    { title: "Открыть MADZONE", path: "/" });
}
