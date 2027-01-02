import type { Metadata } from "next";
import Link from "next/link";
import { Route } from "lucide-react";
import { type Announcement } from "@/lib/game-registration";
import type { BuilderWorkspace } from "@/lib/game-builder";
import type { PlayerCity } from "@/lib/player-identity";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { WorkspaceLink } from "@/components/workspace-transition";
import { GamesCatalog } from "./games-catalog";

export const metadata: Metadata = { title: "Игры" };
export const dynamic = "force-dynamic";

export default async function GamesPage({ searchParams }: { searchParams: Promise<{ city?: string; status?: string }> }) {
  const [{ supabase, profile }, search] = await Promise.all([requirePlayer("/games"), searchParams]);
  const [reply, citiesReply, builder] = await Promise.all([
    supabase.rpc("game_catalog"), supabase.rpc("game_cities"), supabase.rpc("game_builder_workspace"),
  ]);
  const canBuild = Boolean((builder.data as BuilderWorkspace | null)?.cities.length);
  const cities = (citiesReply?.data as PlayerCity[] | null) ?? [];
  const homeCity = profile?.home_city;
  const defaultCity = cities.some(({ slug }) => slug === homeCity) ? homeCity ?? "" : "";
  const query = new URLSearchParams();
  if (typeof search.city === "string") query.set("city", search.city);
  if (typeof search.status === "string") query.set("status", search.status);
  const initialQuery = query.toString();
  return <main className="frame inner games-frame" id="main">
    <header className="section-heading games-heading">
      <h1>Игры</h1>
      <Link href="/how-to-play" className="section-guide">Как играть</Link>
      {canBuild && <WorkspaceLink href="/operations/builder" className="button secondary games-builder-link">
        <Route aria-hidden="true" />Организовать игру
      </WorkspaceLink>}
    </header>
    {(reply.error || citiesReply.error) && <form className="games-load-error" action="/games">
      <p className="form-note error" role="alert">{reply.error ? "Не удалось загрузить афишу." : "Не удалось загрузить список городов."}</p>
      <button className="button secondary">Повторить загрузку</button>
    </form>}
    <GamesCatalog key={`${defaultCity}?${initialQuery}`} announcements={(reply?.data as Announcement[] | null) ?? []}
      cities={cities} defaultCity={defaultCity} initialQuery={initialQuery} unavailable={Boolean(reply.error)} />
  </main>;
}
