import type { Metadata } from "next";
import Link from "next/link";
import { type Announcement } from "@/lib/game-registration";
import type { PlayerCity } from "@/lib/player-identity";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { GamesCatalog } from "./games-catalog";

export const metadata: Metadata = { title: "Игры" };
export const dynamic = "force-dynamic";

export default async function GamesPage() {
  const { supabase, profile } = await requirePlayer("/games");
  const [reply, citiesReply] = await Promise.all([
    supabase.rpc("game_catalog"), supabase.rpc("game_cities"),
  ]);
  const cities = (citiesReply?.data as PlayerCity[] | null) ?? [];
  const homeCity = profile?.home_city;
  const defaultCity = cities.some(({ slug }) => slug === homeCity) ? homeCity ?? "" : "";
  return <main className="frame inner games-frame" id="main">
    <header className="section-heading">
      <h1>Игры</h1>
      <Link href="/how-to-play" className="section-guide">Как играть</Link>
    </header>
    {(reply.error || citiesReply.error) && <form className="games-load-error" action="/games">
      <p className="form-note error" role="alert">{reply.error ? "Не удалось загрузить афишу." : "Не удалось загрузить список городов."}</p>
      <button className="button secondary">Повторить загрузку</button>
    </form>}
    <GamesCatalog key={defaultCity} announcements={(reply?.data as Announcement[] | null) ?? []}
      cities={cities} defaultCity={defaultCity} unavailable={Boolean(reply.error)} />
  </main>;
}
