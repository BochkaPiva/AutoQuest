import { ProfileSettings } from "../profile-settings";
import { requirePlayer } from "@/lib/supabase/profile-session";
import type { PlayerCardData } from "@/lib/player-card";
import type { PlayerCity } from "@/lib/player-identity";
import { PlayerCardEditor } from "./player-card-editor";

export const metadata = { title: "Настройки профиля" };
export const dynamic = "force-dynamic";

export default async function EditProfile() {
  const { profile, supabase } = await requirePlayer("/account/edit");
  const [identity, cities] = await Promise.all([supabase.rpc("player_card"), supabase.rpc("game_cities")]);
  const card = identity.data as PlayerCardData | null;
  const choices = (cities.data ?? []) as PlayerCity[];
  return <ProfileSettings accent={card?.look?.accent}>
    {card && profile && !cities.error && choices.length > 0
      ? <PlayerCardEditor card={card} cities={choices} homeCity={profile.home_city ?? ""} />
      : <p className="player-panel" role="alert">Настройки профиля пока недоступны.</p>}
  </ProfileSettings>;
}
