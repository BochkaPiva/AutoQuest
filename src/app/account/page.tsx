import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { profileSetupUrl, signInUrl } from "@/lib/auth-destination";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import { TelegramPanel } from "./telegram-panel";
import { botPairCookie, type TelegramStatus } from "@/lib/telegram-connection";
import { telegramPairUrl } from "@/lib/telegram";
import { telegramBotReady } from "@/lib/telegram-server";
import type { PlayerCardData } from "@/lib/player-card";
import { PlayerExperience } from "@/components/player-experience";
import { ProfileActions, ProfileBanner, ProfileSections, ProfileSettingsLink, ProfileStats, ProfileTop } from "./profile-view";
import { SignOutButton } from "./settings/sign-out-button";

export const metadata: Metadata = { title: "Профиль" };
export const dynamic = "force-dynamic";

export default async function Account({ searchParams }: { searchParams: Promise<{ telegram?: string; saved?: string }> }) {
  const session = await playerSession();
  if (!session) redirect(signInUrl("/account"));
  if (session.error?.message === "player_restricted") return <main className="dossier" id="main">
    <ProfileTop />
    <div className="dossier-body"><h1>Доступ ограничен</h1>
      <p className="empty-state" role="alert">Обратись в Командование.</p>
      <SignOutButton />
    </div>
  </main>;
  if (!session.error && !playerIsReady(session.profile)) redirect(profileSetupUrl("/account"));
  const [card, telegram, jar, query] = await Promise.all([
    session.error ? null : session.supabase.rpc("player_card"),
    session.supabase.rpc("player_telegram"), cookies(), searchParams,
  ]);
  const data = card?.data as PlayerCardData | null;
  const telegramStatus = telegram.error ? null : telegram.data as TelegramStatus | null;
  const pairToken = jar.get(botPairCookie)?.value;
  return <main id="main" className="dossier dossier-own">
    <ProfileTop action={<ProfileSettingsLink />} />
    {data && !card?.error ? <>
      <ProfileBanner data={data} manage />
      {query.saved === "1" && <p className="dossier-saved" role="status">Профиль сохранён</p>}
      <div className="dossier-controls">
        <ProfileActions />
        <PlayerExperience experience={data.experience} />
      </div>
      <div className="dossier-body">
        <TelegramPanel key={`${telegramStatus?.state}/${telegramStatus?.label}/${telegramStatus?.expiresAt}/${query.telegram}`}
          initial={telegramStatus} available={telegramBotReady()}
          pairUrl={pairToken && telegramStatus?.state === "waiting" ? telegramPairUrl(pairToken) : null}
          allowLoginLink={process.env.TELEGRAM_LOGIN_ENABLED === "true" && process.env.TELEGRAM_IDENTITY_LINKING === "true"}
          notice={query.telegram} />
        <ProfileStats data={data} />
        <ProfileSections data={data} />
      </div>
    </> : <div className="dossier-body"><h1>Профиль</h1>
      <p className="empty-state" role="alert">Не удалось загрузить профиль. Попробуй обновить страницу.</p>
    </div>}
  </main>;
}
