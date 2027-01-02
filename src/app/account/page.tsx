import { SuccessToast } from "@/components/success-toast";
import { accentStyle } from "@/lib/profile-look";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { profileSetupUrl, signInUrl } from "@/lib/auth-destination";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import type { NoticePreferences } from "@/lib/command-notifications";
import { telegramBotReady } from "@/lib/telegram-server";
import ui from "@/app/account/look.module.css";
import type { PlayerCardData } from "@/lib/player-card";
import { ProfileHighlights, ProfileBanner, ProfileHistory } from "./profile-view";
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
  const [card, preferences, query] = await Promise.all([
    session.error ? null : session.supabase.rpc("player_card"),
    session.supabase.rpc("player_notice_preferences", {}), searchParams,
  ]);
  if (query.telegram) redirect(`/account/shum?${new URLSearchParams({ telegram: query.telegram })}`);
  const data = card?.data as PlayerCardData | null;
  const notices = preferences.error ? null : preferences.data as NoticePreferences | null;
  return <main id="main" className="player-page">
    {data && !card?.error ? <div className={`player-profile-own ${ui.grid}`} style={accentStyle(data.look?.accent)}>
      <ProfileBanner data={data} shum={{ preferences: notices, available: telegramBotReady() }} />
      <div className={ui.summary}>
        {query.saved === "1" && <SuccessToast consume="saved" message="Профиль сохранён" />}
        <ProfileHighlights data={data} />
        <ProfileHistory data={data} />
      </div>
    </div> : <div className="player-panel"><h1>Профиль</h1>
      <p className="empty-state" role="alert">Не удалось загрузить профиль. Попробуй обновить страницу.</p>
    </div>}
  </main>;
}
