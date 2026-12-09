import { notFound, redirect } from "next/navigation";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { normalizeHandle } from "@/lib/player-identity";
import type { PlayerCardData } from "@/lib/player-card";
import { ProfileAchievements, ProfileBanner, ProfileCrew, ProfileHistory, ProfileProgress, ProfileStats } from "@/app/account/profile-view";
import { ProfileInvite } from "./profile-invite";
import { ShareProfile } from "@/app/account/profile-overlays";

export const metadata = { title: "Игрок MADZONE" };

export default async function PlayerPage({ params }: { params: Promise<{ handle: string }> }) {
  const raw = (await params).handle;
  const handle = normalizeHandle(raw);
  if (!handle) notFound();
  if (handle !== raw) redirect(`/players/${handle}`);
  const { supabase } = await requirePlayer(`/players/${handle}`);
  const reply = await supabase.rpc("player_card", { p_handle: handle });
  if (reply.error) return <main className="player-page" id="main"><h1>Профиль</h1>
    <p className="empty-state" role="alert">Не удалось загрузить игрока.</p>
  </main>;
  const player = reply.data as PlayerCardData | null;
  if (!player) return <main className="player-page" id="main"><h1>Профиль</h1>
    <p className="empty-state">Профиль игрока недоступен.</p>
  </main>;
  if (player.own) redirect("/account");
  return <main className="player-page" id="main">
    <div className="player-profile-grid player-profile-public">
      <div className="player-profile-main">
        <ProfileBanner data={player}>
          <div className="player-hero-actions">
            {player.canInvite && <ProfileInvite nickname={player.nickname} />}
            <ShareProfile handle={player.nickname} />
          </div>
        </ProfileBanner>
        <ProfileProgress experience={player.experience} />
        <ProfileStats data={player} />
        <ProfileHistory data={player} />
      </div>
      <div className="player-profile-aside">
        <ProfileCrew data={player} />
        <ProfileAchievements />
      </div>
    </div>
  </main>;
}
