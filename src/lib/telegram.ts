export const telegramBotUsername = "MadzoneShumBot";
export const telegramBotUrl = `https://t.me/${telegramBotUsername}`;

export function isTelegramStartCommand(text: string): boolean {
  const [command] = text.trim().toLowerCase().split(/\s+/, 1);
  return command === "/start" || command === `/start@${telegramBotUsername.toLowerCase()}`;
}
