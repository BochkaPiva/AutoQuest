import { timingSafeEqual } from "node:crypto";
import { siteOrigin } from "@/lib/config";
import { isTelegramStartCommand } from "@/lib/telegram";

function matchesSecret(received: string, expected: string) {
  const actualBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

export async function POST(request: Request) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const origin = siteOrigin();
  if (!token || !secret || !origin?.startsWith("https://")) {
    return Response.json({ ok: false }, { status: 503 });
  }

  if (!matchesSecret(request.headers.get("x-telegram-bot-api-secret-token") ?? "", secret)) {
    return Response.json({ ok: false }, { status: 401 });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const message = update?.message;
  if (message?.chat?.type !== "private" || !Number.isSafeInteger(message.chat.id)
    || typeof message.text !== "string" || !isTelegramStartCommand(message.text)) {
    return Response.json({ ok: true });
  }

  try {
    const reply = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: message.chat.id,
        text: "MADZONE. Открывай демо-маршрут прямо здесь.",
        reply_markup: {
          inline_keyboard: [[{ text: "Открыть MADZONE", web_app: { url: new URL("/demo", origin).href } }]],
        },
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (reply.ok) return Response.json({ ok: true });
  } catch {
    // Telegram will retry the webhook if the Bot API could not be reached.
  }
  return Response.json({ ok: false }, { status: 502 });
}
