import { notFound, redirect } from "next/navigation";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { normalizeHandle, playerHandle } from "@/lib/player-identity";
import type { PlayerCardData } from "@/lib/player-card";
import { ProfileBanner, ProfileSections, ProfileStats, ProfileTop } from "@/app/account/profile-view";
import { ProfileInvite } from "./profile-invite";
import { PublicProfileActions } from "@/app/account/profile-overlays";

export const metadata = { title: "Игрок MADZONE" };

export default async function PlayerPage({ params }: { params: Promise<{ handle: string }> }) {
  const raw = (await params).handle;
  const handle = normalizeHandle(raw);
  if (!handle) notFound();
  if (handle !== raw) redirect(`/players/${handle}`);
  const { supabase } = await requirePlayer(`/players/${handle}`);
  const reply = await supabase.rpc("player_card", { p_handle: handle });
  if (reply.error) return <main className="dossier" id="main"><ProfileTop back="/team" title="Профиль" />
    <p className="empty-state" role="alert">Не удалось загрузить игрока.</p>
  </main>;
  const player = reply.data as PlayerCardData | null;
  if (!player) return <main className="dossier" id="main"><ProfileTop back="/team" title="Профиль" />
    <p className="empty-state">Профиль игрока недоступен.</p>
  </main>;
  if (player.own) redirect("/account");
  return <main className="dossier" id="main">
    <ProfileTop back="/team" action={<PublicProfileActions handle={playerHandle(player.nickname)} />} />
    <ProfileBanner data={player} />
    <div className="dossier-body">
      <ProfileStats data={player} />
      <ProfileSections data={player} />
      {player.canInvite && <ProfileInvite nickname={player.nickname} />}
    </div>
  </main>;
}
