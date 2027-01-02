import { accentStyle } from "@/lib/profile-look";
import { notFound, redirect } from "next/navigation";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { normalizeHandle } from "@/lib/player-identity";
import ui from "@/app/account/look.module.css";
import type { PlayerCardData } from "@/lib/player-card";
import { ProfileAchievements, ProfileBanner, ProfileCrew, ProfileHistory } from "@/app/account/profile-view";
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
    <div className={`player-profile-public ${ui.grid}`} style={accentStyle(player.look?.accent)}>
        <ProfileBanner data={player}>
          <div className="player-hero-actions">
            {player.canInvite && <ProfileInvite nickname={player.nickname} />}
            <ShareProfile handle={player.nickname} />
          </div>
        </ProfileBanner>
      <div className={ui.summary}>
        <ProfileHistory data={player} />
        <ProfileAchievements data={player} />
        <ProfileCrew data={player} />
      </div>
    </div>
  </main>;
}
