import { timingSafeEqual } from "node:crypto";
import { isTelegramStartCommand, telegramPairToken } from "@/lib/telegram";
import { pairingHash, sendShum, telegramBotEvent, telegramBotReady } from "@/lib/telegram-server";

function reply(status = 200) {
  return Response.json({ ok: status === 200 }, { status });
}

function matchesSecret(received: string, expected: string) {
  const actualBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

function privateChat(chat: { id?: unknown; type?: unknown } | null | undefined): string | null {
  return chat?.type === "private" && typeof chat.id === "number" && Number.isSafeInteger(chat.id) && chat.id > 0
    ? String(chat.id) : null;
}

export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || !telegramBotReady()) return reply(503);
  if (!matchesSecret(request.headers.get("x-telegram-bot-api-secret-token") ?? "", secret)) return reply(401);
  const update = await request.json().catch(() => null);
  if (!update || typeof update !== "object") return reply(400);

  const member = update.my_chat_member;
  const memberChat = privateChat(member?.chat);
  if (memberChat && member.new_chat_member?.status === "kicked" && Number.isSafeInteger(member.date)
    && member.date > 0 && member.date <= Date.now() / 1000 + 60) {
    return reply(await telegramBotEvent({
      p_action: "blocked", p_chat: memberChat, p_at: new Date(Math.min(Date.now(), member.date * 1000 + 999)).toISOString(),
    }) ? 200 : 502);
  }

  const message = update.message;
  const chat = privateChat(message?.chat);
  if (!chat || message.from?.is_bot || String(message.from?.id) !== chat
    || typeof message.text !== "string" || !isTelegramStartCommand(message.text)) return reply();

  const token = telegramPairToken(message.text);
  if (!token) {
    const result = await sendShum(chat,
      "Привет, я ШУМ. Открой MADZONE, выбери город и подключи Telegram в профиле. Я пришлю приглашение в городскую беседу.",
      { title: "Открыть MADZONE", path: "/" });
    if (result !== "sent") return reply(result === "blocked" ? 200 : 502);
    const saved = await telegramBotEvent({ p_action: "reachable", p_chat: chat, p_at: new Date().toISOString() });
    return reply(saved ? 200 : 502);
  }

  const hash = pairingHash(token);
  const label = typeof message.from.username === "string" ? `@${message.from.username}`
    : typeof message.from.first_name === "string" ? message.from.first_name : "Аккаунт Telegram";
  const claimed = await telegramBotEvent({ p_action: "claim", p_hash: hash, p_chat: chat, p_label: label });
  if (!claimed || claimed.result === "busy") return reply(502);
  if (claimed.result === "already_delivered") return reply();
  if (claimed.result !== "ok") {
    const result = await sendShum(chat,
      claimed.result === "conflict" ? "Этот Telegram уже используется или отличается от аккаунта входа. Проверь профиль MADZONE."
        : "Ссылка больше не действует. Возьми новую в профиле MADZONE.",
      { title: "Открыть профиль", path: "/account#telegram" });
    return reply(result === "retry" ? 502 : 200);
  }
  const result = await sendShum(chat, "Сигнал поймал. Вернись в профиль MADZONE и подтверди, что это твой Telegram.",
    { title: "Подтвердить в MADZONE", path: "/account#telegram" });
  if (result !== "sent") return reply(result === "blocked" ? 200 : 502);
  return reply(await telegramBotEvent({ p_action: "delivered", p_hash: hash, p_chat: chat }) ? 200 : 502);
}
