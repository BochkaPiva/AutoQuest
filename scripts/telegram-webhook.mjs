import { telegramBotUsername } from "../src/lib/telegram.ts";

const command = process.argv[2] ?? "status";
const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

async function telegram(method, body) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error(`${method}: Telegram API недоступен.`);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok) {
    throw new Error(`${method}: Telegram вернул HTTP ${response.status}.`);
  }
  return payload.result;
}

function deploymentUrl() {
  let url;
  try {
    url = new URL(process.env.AUTOQUEST_URL ?? "");
  } catch {
    throw new Error("Укажите в AUTOQUEST_URL HTTPS-адрес веб-приложения.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("В AUTOQUEST_URL нужен HTTPS-адрес без пути, параметров и логина.");
  }
  return new URL("/api/telegram/webhook", url.origin).href;
}

async function main() {
  if (command !== "status" && command !== "configure") {
    throw new Error("Допустимые команды: status, configure.");
  }
  if (!token || !/^\d+:[A-Za-z0-9_-]+$/.test(token)) {
    throw new Error("Заполните TELEGRAM_BOT_TOKEN в закрытом окружении.");
  }
  const bot = await telegram("getMe");
  if (!bot?.is_bot || bot.username?.toLowerCase() !== telegramBotUsername.toLowerCase()) {
    throw new Error(`Токен должен принадлежать @${telegramBotUsername}.`);
  }
  if (command === "configure") {
    if (!secret || !/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
      throw new Error("Заполните отдельный TELEGRAM_WEBHOOK_SECRET.");
    }
    const url = deploymentUrl();
    await telegram("setWebhook", { url, secret_token: secret, allowed_updates: ["message", "my_chat_member"] });
    const state = await telegram("getWebhookInfo");
    if (state.url !== url) throw new Error("Telegram не подтвердил новый адрес вебхука.");
    console.log(`Вебхук @${bot.username} подтверждён.`);
    return;
  }
  const state = await telegram("getWebhookInfo");
  console.log(`@${bot.username} · вебхук ${state.url ? "настроен" : "не настроен"} · в очереди: ${state.pending_update_count}.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
