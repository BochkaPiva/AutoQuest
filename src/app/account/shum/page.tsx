import { cookies } from "next/headers";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { botPairCookie, type TelegramStatus } from "@/lib/telegram-connection";
import { telegramPairUrl } from "@/lib/telegram";
import { telegramBotReady } from "@/lib/telegram-server";
import { TelegramPanel } from "../telegram-panel";

export const metadata = { title: "ШУМ и Telegram" };

export default async function ShumPage({ searchParams }: { searchParams: Promise<{ telegram?: string }> }) {
  const [{ supabase }, query, jar] = await Promise.all([requirePlayer("/account/shum"), searchParams, cookies()]);
  const { data, error } = await supabase.rpc("player_telegram");
  const status = error ? null : data as TelegramStatus | null;
  const pairToken = jar.get(botPairCookie)?.value;
  return <main className="player-page" id="main">
    <h1>ШУМ и Telegram</h1>
    <TelegramPanel key={`${status?.state}/${status?.label}/${status?.expiresAt}`} initial={status}
      available={telegramBotReady()} pairUrl={pairToken && status?.state === "waiting" ? telegramPairUrl(pairToken) : null}
      allowLoginLink={process.env.TELEGRAM_LOGIN_ENABLED === "true" && process.env.TELEGRAM_IDENTITY_LINKING === "true"}
      notice={query.telegram} detailed />
  </main>;
}
