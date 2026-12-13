"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight, CalendarDays, Search } from "lucide-react";
import { useState } from "react";
import { WorkspaceLink } from "@/components/workspace-transition";
import { operationDate, operationPhases, type OperatorGame } from "@/lib/game-operations";

export function DispatchCatalog({ games, builder }: { games: OperatorGame[]; builder: boolean }) {
  const [query, setQuery] = useState("");
  const results = games.filter(game => `${game.title} ${game.city}`.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru")));
  if (!games.length) return <div className="dispatch-empty">
    <CalendarDays />
    <h2>Назначенных запусков пока нет</h2>
    <p>Пульт появится здесь после публикации твоей игры или назначения диспетчером.</p>
    {builder && <WorkspaceLink className="button secondary dispatch-outline" href="/operations/builder"><ArrowRight />Конструктор</WorkspaceLink>}
  </div>;
  return <>
    <label className="dispatch-search dispatch-game-search"><Search size={17} />
      <span className="visually-hidden">Найти игру</span>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Найти игру" />
    </label>
    {results.length ? <ul className="dispatch-game-list">
      {results.map(game => <li key={game.id}>
        <Link href={`/operations/${game.id}`} className="dispatch-game" data-cover={Boolean(game.coverPath)}>
          <div className="dispatch-game-band">
            {game.coverPath && <Image src={game.coverPath} alt="" fill sizes="(max-width: 540px) 100vw, (max-width: 899px) 50vw, 33vw" />}
            {game.phase && <span className="dispatch-badge" data-phase={game.phase}>
              {game.phase === "stopped" || game.phase === "expired" ? "Завершена" : operationPhases[game.phase]}
            </span>}
          </div>
          <div className="dispatch-game-content">
            <h2>{game.title}</h2>
            <p>{game.city} · <time dateTime={game.startsAt}>{operationDate(game.startsAt, game.timeZone)}</time></p>
            <div className="dispatch-game-open"><span>{game.phase === "active" && game.crewCount !== undefined
              ? `${game.crewCount} ${crewLabel(game.crewCount)}` : "Открыть пульт"}</span><ArrowRight size={18} /></div>
          </div>
        </Link>
      </li>)}
    </ul> : <div className="dispatch-empty" role="status"><Search /><h2>Игры не найдены</h2><p>Попробуйте другое название или город.</p></div>}
  </>;
}

function crewLabel(count: number) {
  const form = new Intl.PluralRules("ru").select(count);
  return form === "one" ? "экипаж" : form === "few" ? "экипажа" : "экипажей";
}
