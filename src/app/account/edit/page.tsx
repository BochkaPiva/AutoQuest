import { requirePlayer } from "@/lib/supabase/profile-session";
import type { PlayerCardData } from "@/lib/player-card";
import type { PlayerCity } from "@/lib/player-identity";
import { ProfileTop } from "../profile-view";
import { PlayerCardEditor } from "./player-card-editor";

export const metadata = { title: "Редактировать профиль" };
export const dynamic = "force-dynamic";

export default async function EditProfile() {
  const { profile, supabase } = await requirePlayer("/account/edit");
  const [identity, cities] = await Promise.all([supabase.rpc("player_card"), supabase.rpc("game_cities")]);
  const card = identity.data as PlayerCardData | null;
  const choices = (cities.data ?? []) as PlayerCity[];
  return <main className="dossier dossier-edit" id="main">
    {card && profile && !cities.error && choices.length > 0
      ? <PlayerCardEditor card={card} cities={choices} homeCity={profile.home_city ?? ""} />
      : <><ProfileTop back="/account" title="Редактировать профиль" />
        <p className="empty-state" role="alert">Настройки профиля пока недоступны.</p></>}
  </main>;
}
