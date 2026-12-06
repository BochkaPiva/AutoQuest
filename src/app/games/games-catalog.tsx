"use client";

import { useState } from "react";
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

export function GamesCatalog({ announcements, cities, defaultCity }: {
  announcements: Announcement[]; cities: PlayerCity[]; defaultCity: string;
}) {
  const session = useDemoSession();
  const [openedAt] = useState(() => Date.now());
  const finished = Boolean(session && (session.index >= demoTasks.length || session.deadline <= openedAt));
  const active = Boolean(session && !finished);
  const phase = finished ? "finished" : active ? "live" : "upcoming";
  const [picked, setPicked] = useState<(typeof filters)[number]["id"] | null>(null);
  const filter = picked ?? phase;
  const [city, setCity] = useState(defaultCity);
  const visibleGames = announcements.filter((game) =>
    (game.phase ?? "upcoming") === filter && (!city || game.city.slug === city),
  );
  return <>
    {cities.length > 1 && <div className="game-city-filter">
      <label htmlFor="game-city">Город</label>
      <select id="game-city" value={city} onChange={(event) => setCity(event.target.value)}>
        <option value="">Все города</option>
        {cities.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
      </select>
    </div>}
    <div className="game-filters" role="group" aria-label="Статус игры">
      {filters.map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id}
        onClick={() => { if (item.id !== filter) setPicked(item.id); }}><span>{item.label}</span></button>)}
    </div>
    <div key={`${filter}/${city}`} className={picked === null && city === defaultCity ? undefined : "catalog-result"}>
      {visibleGames.map((game) => (
        <GameCard key={game.id} title={game.title} href={`/games/${game.id}`}
          status={game.phase === "live" ? "active" : game.phase === "finished" ? "finished" : game.registrationOpen ? "open" : "closed"}
          date={`${gameDate(game)} · ${game.city.name}`} time={gameTime(game)} />
      ))}
      {filter === phase ? (
        <GameCard title={demoGameTitle} status={active ? "active" : finished ? "finished" : "demo"}
          image="/images/factory-7.webp" href={active || finished ? "/demo" : "/games/demo"} taskCount={demoTasks.length}
          time={`Лимит ${demoDuration / 60_000} мин`}
          action={active ? "Продолжить демо" : finished ? "Открыть демо" : "Подробнее"} />
      ) : !visibleGames.length && <p className="empty-state" role="status">{filters.find((entry) => entry.id === filter)?.empty}</p>}
    </div>
  </>;
}
