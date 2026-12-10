import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { EntryLayout } from "@/components/entry-layout";
import { authArrivalUrl, authDestination } from "@/lib/auth-destination";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { botPairCookie, type TelegramStatus } from "@/lib/telegram-connection";
import { telegramPairUrl } from "@/lib/telegram";
import { telegramBotReady } from "@/lib/telegram-server";
import { TelegramPanel } from "../telegram-panel";

export const metadata = { title: "Уведомления в Telegram" };

export default async function TelegramNotifications({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ supabase }, query, jar] = await Promise.all([requirePlayer("/account/telegram"), searchParams, cookies()]);
  const next = authDestination(query.next ?? "/account");
  const destination = next === "/account/telegram" ? "/account" : next;
  const { data, error } = await supabase.rpc("player_telegram");
  const status = error ? null : data as TelegramStatus | null;
  const available = telegramBotReady();
  const arrival = authArrivalUrl(destination);
  if (status?.state === "connected") redirect(arrival);
  const pairToken = jar.get(botPairCookie)?.value;

  return <EntryLayout screen="onboarding">
    <div className="entry-step-content">
      <h1>Уведомления в Telegram</h1>
      <p className="entry-lead">ШУМ пришлёт приглашение в беседу города и сообщения по играм.</p>
      <TelegramPanel key={`${status?.state}/${status?.expiresAt}`} initial={status} available={available}
        pairUrl={pairToken && status?.state === "waiting" ? telegramPairUrl(pairToken) : null}
        allowLoginLink={false} />
      <Link className="entry-text" href={arrival} replace>Пропустить</Link>
    </div>
  </EntryLayout>;
}
