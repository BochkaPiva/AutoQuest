import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { profileSetupUrl, signInUrl } from "@/lib/auth-destination";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import type { TelegramStatus } from "@/lib/telegram-connection";
import type { PlayerCardData } from "@/lib/player-card";
import { ProfileAchievements, ProfileActions, ProfileBanner, ProfileCrew, ProfileHistory, ProfileProgress, ProfileStats } from "./profile-view";
import { SignOutButton } from "./settings/sign-out-button";

export const metadata: Metadata = { title: "Профиль" };
export const dynamic = "force-dynamic";

export default async function Account({ searchParams }: { searchParams: Promise<{ telegram?: string; saved?: string }> }) {
  const session = await playerSession();
  if (!session) redirect(signInUrl("/account"));
  if (session.error?.message === "player_restricted") return <main className="player-page" id="main">
    <div className="player-panel"><h1>Доступ ограничен</h1>
      <p className="empty-state" role="alert">Обратись в Командование.</p>
      <SignOutButton />
    </div>
  </main>;
  if (!session.error && !playerIsReady(session.profile)) redirect(profileSetupUrl("/account"));
  const [card, telegram, query] = await Promise.all([
    session.error ? null : session.supabase.rpc("player_card"),
    session.supabase.rpc("player_telegram"), searchParams,
  ]);
  if (query.telegram) redirect(`/account/shum?${new URLSearchParams({ telegram: query.telegram })}`);
  const data = card?.data as PlayerCardData | null;
  const telegramStatus = telegram.error ? null : telegram.data as TelegramStatus | null;
  const connected = telegramStatus?.state === "connected";
  const telegramLabel = !telegramStatus ? "Статус недоступен" : connected ? "Telegram подключён"
    : telegramStatus.state === "blocked" ? "Связь потеряна"
    : telegramStatus.state === "waiting" || telegramStatus.state === "confirm" ? "Ожидает подтверждения" : "Telegram не подключён";
  return <main id="main" className="player-page">
    {data && !card?.error ? <div className="player-profile-grid player-profile-own">
      <ProfileBanner data={data} manage><ProfileActions /></ProfileBanner>
      <Link id="telegram" className="player-shum-row player-profile-shum" href="/account/shum">
        <span className="player-profile-shum-avatar">
          <Image src="/images/shum.webp" alt="" width={44} height={44} />
          {connected && <Check aria-hidden="true" />}
        </span>
        <span className="player-row-text"><strong>ШУМ</strong><small>{telegramLabel}</small></span>
        <span className="player-row-end">{connected ? "Управлять" : "Подключить"}<ChevronRight aria-hidden="true" /></span>
      </Link>
      <div className="player-profile-main">
        {query.saved === "1" && <p className="player-saved" role="status">Профиль сохранён</p>}
        <ProfileProgress experience={data.experience} />
        <ProfileStats data={data} />
      </div>
      <ProfileCrew data={data} />
      <ProfileAchievements data={data} />
      <ProfileHistory data={data} />
    </div> : <div className="player-panel"><h1>Профиль</h1>
      <p className="empty-state" role="alert">Не удалось загрузить профиль. Попробуй обновить страницу.</p>
    </div>}
  </main>;
}
