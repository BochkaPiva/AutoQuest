export type TelegramStatus = {
  state: "idle" | "waiting" | "confirm" | "connected" | "blocked";
  label?: string | null;
  expiresAt?: string | null;
  loginLinked?: boolean;
  loginMatches?: boolean;
};

export const botPairCookie = "madzone-shum-pair";
export const telegramLinkIntentCookie = "madzone-telegram-link";
export const telegramOnboardingCookie = "madzone-telegram-onboarding";
