"use client";

import { ArrowRight } from "lucide-react";
import { CatalogEmpty } from "@/components/catalog-empty";
import { gameCover } from "@/lib/game-covers";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CityFilter } from "@/components/city-filter";
import { rememberPoster } from "./poster";
import { GameCard } from "@/components/game-card";
import { LinkedGameLink } from "@/components/linked-game";
import { useDemoSession } from "@/lib/demo-session";
import { demoDuration, demoGameTitle, demoTasks } from "@/lib/demo-stages";
import { gameDate, gameTime, type Announcement } from "@/lib/game-registration";
import type { PlayerCity } from "@/lib/player-identity";

const filters = [
  { id: "upcoming", label: "Ближайшие", empty: "Ближайших игр пока нет." },
  { id: "live", label: "Активные", empty: "Активных игр пока нет." },
  { id: "finished", label: "Завершённые", empty: "Завершённых игр пока нет." },
] as const;

// The first game in the filtered timeline leads the stack. A finished prequel
// remains reachable even after it has left the catalog's recent-games window.
function gameStacks(games: Announcement[]) {
  const stacks = new Map<string, Announcement[]>();
  for (const game of games) {
    const key = game.mainGame?.id ?? game.id;
    const stack = stacks.get(key);
    if (stack) stack.push(game);
    else stacks.set(key, [game]);
  }
  return Array.from(stacks.values());
}

function GameStack({ games }: { games: Announcement[] }) {
  const [game, ...others] = games;
  const linked = game.mainGame
    ? [...others.filter(other => other.id !== game.mainGame?.id), game.mainGame]
    : game.prequels ?? [];
  const card = <GameCard image={gameCover(game).src} title={game.title} href={`/games/${game.id}`}
    gameKind={game.gameKind === "prequel" || linked.length ? game.gameKind : undefined}
    status={game.phase === "live" ? "active" : game.phase === "finished" ? "finished" : game.registrationOpen ? "open" : "closed"}
    date={`${gameDate(game)} · ${game.city.name}`} time={gameTime(game)} />;
  if (!linked.length) return card;
  return <div className="game-stack">
    {card}
    {linked.map(other => <LinkedGameLink key={other.id} game={game} linked={other} main={game.mainGame?.id === other.id} />)}
  </div>;
}

export function GamesCatalog({ announcements, cities, defaultCity, initialQuery, unavailable, organize }: {
  organize: ReactNode;
  announcements: Announcement[]; cities: PlayerCity[]; defaultCity: string; initialQuery: string; unavailable: boolean;
}) {
  const session = useDemoSession();
  const [openedAt] = useState(() => Date.now());
  const finished = Boolean(session && (session.index >= demoTasks.length || session.deadline <= openedAt));
  const active = Boolean(session && !finished);
  const phase = finished ? "finished" : active ? "live" : "upcoming";
  const [query, setQuery] = useState(initialQuery);
  useEffect(() => {
    const restore = () => setQuery(window.location.search);
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const search = new URLSearchParams(query);
  const filter = filters.find(item => item.id === search.get("status"))?.id ?? phase;
  const selectedCity = search.get("city");
  const city = selectedCity === "" || cities.some(item => item.slug === selectedCity) ? selectedCity ?? defaultCity : defaultCity;
  function choose(name: "status" | "city", value: string) {
    if ((name === "city" ? city : filter) === value) return;
    const url = new URL(location.href);
    url.searchParams.set(name, value);
    // Both filters are local. Retain the current route snapshot when updating its address.
    const state = window.history.state;
    if (name === "city") window.history.pushState(state, "", url);
    else window.history.replaceState(state, "", url);
    setQuery(url.search);
  }
  const visibleGames = announcements.filter((game) =>
    (game.phase ?? "upcoming") === filter && (!city || game.city.slug === city),
  );
  const showDemo = filter === phase;
  const alternative = filters.find(entry => entry.id !== filter && (entry.id === phase ||
    announcements.some(game => (game.phase ?? "upcoming") === entry.id && (!city || game.city.slug === city))));
  return <>
    <header className="section-heading games-heading">
      <div className="games-title">
        <h1>Игры</h1>
        {cities.length > 1 && <div className="game-city-filter">
          <CityFilter title="Город игр" value={city} onChange={value => choose("city", value)}
            options={[{ value: "", label: "Все города" }, ...cities.map(({ slug, name }) => ({
              value: slug, label: name, home: slug === defaultCity,
            }))]} />
        </div>}
      </div>
      <Link href="/how-to-play" className="section-guide">Как играть</Link>
      {organize}
    </header>
    <div className="games-toolbar">
      <form className="game-filters mz-choices" role="group" aria-label="Статус игры" action="/games" method="get">
        {selectedCity !== null && <input type="hidden" name="city" value={city} />}
        {filters.map((item) => <button key={item.id} type="submit" name="status" value={item.id} aria-pressed={filter === item.id}
          aria-controls="game-catalog-results" onClick={event => {
            event.preventDefault();
            choose("status", item.id);
          }}><span>{item.label}</span></button>)}
      </form>
    </div>
    <div className="game-catalog-results" id="game-catalog-results" onClickCapture={rememberPoster}>
      {visibleGames.length > 0 && <section className="game-list" aria-label="Игры по городу и статусу">
        {gameStacks(visibleGames).map(stack => <GameStack key={stack[0].id} games={stack} />)}
      </section>}
      {showDemo && <section className="game-demo" aria-label="Демонстрационная игра">
        <GameCard title={demoGameTitle} status={active ? "active" : finished ? "finished" : "demo"}
          image="/images/factory-7.webp" href={active || finished ? "/demo" : "/games/demo"} taskCount={demoTasks.length}
          time={`Лимит ${demoDuration / 60_000} мин`}
          action={active ? "Продолжить демо" : finished ? "Открыть демо" : undefined} />
      </section>}
      {!showDemo && !visibleGames.length && !unavailable &&
        <CatalogEmpty title={filters.find(entry => entry.id === filter)!.empty}>
          {alternative && <button type="button" onClick={() => choose("status", alternative.id)}>
            Показать {alternative.label.toLowerCase()} игры <ArrowRight aria-hidden="true" />
          </button>}
        </CatalogEmpty>}
    </div>
  </>;
}
