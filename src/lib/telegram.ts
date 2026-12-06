export const telegramBotUsername = "MadzoneShumBot";
export const telegramBotUrl = `https://t.me/${telegramBotUsername}`;

export function isTelegramStartCommand(text: string): boolean {
  const [command] = text.trim().toLowerCase().split(/\s+/, 1);
  return command === "/start" || command === `/start@${telegramBotUsername.toLowerCase()}`;
}

export function telegramPairUrl(token: string): string {
  return `${telegramBotUrl}?start=${encodeURIComponent(token)}`;
}

export function telegramPairToken(text: string): string | null {
  const [, payload, extra] = text.trim().split(/\s+/, 3);
  return !extra && payload && /^connect_[A-Za-z0-9_-]{32}$/.test(payload) ? payload : null;
}
