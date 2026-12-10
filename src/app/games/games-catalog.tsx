"use client";

import { SelectField } from "@/components/select-field";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { GameCard } from "@/components/game-card";
import { useDemoSession } from "@/lib/demo-session";
import { demoDuration, demoGameTitle, demoTasks } from "@/lib/demo-stages";
import { gameDate, gameTime, type Announcement } from "@/lib/game-registration";
import type { PlayerCity } from "@/lib/player-identity";

const filters = [
  { id: "upcoming", label: "Ближайшие", empty: "Ближайших игр пока нет." },
  { id: "live", label: "Активные", empty: "Активных игр пока нет." },
  { id: "finished", label: "Завершённые", empty: "Завершённых игр пока нет." },
] as const;

export function GamesCatalog({ announcements, cities, defaultCity, unavailable }: {
  announcements: Announcement[]; cities: PlayerCity[]; defaultCity: string; unavailable: boolean;
}) {
  const session = useDemoSession();
  const [openedAt] = useState(() => Date.now());
  const finished = Boolean(session && (session.index >= demoTasks.length || session.deadline <= openedAt));
  const active = Boolean(session && !finished);
  const phase = finished ? "finished" : active ? "live" : "upcoming";
  const search = useSearchParams();
  const filter = filters.find(item => item.id === search.get("status"))?.id ?? phase;
  const selectedCity = search.get("city");
  const city = selectedCity === "" || cities.some(item => item.slug === selectedCity) ? selectedCity ?? defaultCity : defaultCity;
  function choose(name: "status" | "city", value: string) {
    const url = new URL(location.href);
    url.searchParams.set(name, value);
    window.history.replaceState(null, "", url);
  }
  const visibleGames = announcements.filter((game) =>
    (game.phase ?? "upcoming") === filter && (!city || game.city.slug === city),
  );
  const showDemo = filter === phase;
  return <>
    <div className="games-toolbar">
      <div className="game-filters" role="group" aria-label="Статус игры">
        {filters.map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id}
          aria-controls="game-catalog-results" onClick={() => choose("status", item.id)}><span>{item.label}</span></button>)}
      </div>
      {cities.length > 1 && <div className="game-city-filter">
        <label htmlFor="game-city">Город</label>
        <SelectField id="game-city" ariaLabel="Город" value={city} onValueChange={value => choose("city", value)}
          options={[{ value: "", label: "Все города" }, ...cities.map(({ slug, name }) => ({ value: slug, label: name }))]} />
      </div>}
    </div>
    <div className="game-catalog-results" id="game-catalog-results">
      {visibleGames.length > 0 && <section className="game-list" aria-label="Игры по городу и статусу">
        {visibleGames.map((game) => (
          <GameCard key={game.id} title={game.title} href={`/games/${game.id}`}
            status={game.phase === "live" ? "active" : game.phase === "finished" ? "finished" : game.registrationOpen ? "open" : "closed"}
            date={`${gameDate(game)} · ${game.city.name}`} time={gameTime(game)} />
        ))}
      </section>}
      {showDemo && <section className="game-demo" aria-label="Демонстрационная игра">
        <GameCard title={demoGameTitle} status={active ? "active" : finished ? "finished" : "demo"}
          image="/images/factory-7.webp" href={active || finished ? "/demo" : "/games/demo"} taskCount={demoTasks.length}
          time={`Лимит ${demoDuration / 60_000} мин`}
          action={active ? "Продолжить демо" : finished ? "Открыть демо" : "Подробнее"} />
      </section>}
      {!showDemo && !visibleGames.length && !unavailable &&
        <p className="empty-state" role="status">{filters.find((entry) => entry.id === filter)?.empty}</p>}
    </div>
  </>;
}
