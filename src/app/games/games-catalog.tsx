"use client";

import { useState } from "react";
import { GameCard } from "@/components/game-card";
import { useDemoSession } from "@/lib/demo-session";
import { demoDuration, demoGameTitle, demoTasks } from "@/lib/demo-stages";

const filters = [
  { id: "upcoming", label: "Ближайшие", empty: "Ближайших игр пока нет." },
  { id: "live", label: "Активные", empty: "Активных игр пока нет." },
  { id: "finished", label: "Завершённые", empty: "Завершённых игр пока нет." },
] as const;

export function GamesCatalog() {
  const session = useDemoSession();
  const [openedAt] = useState(() => Date.now());
  const finished = Boolean(session && (session.index >= demoTasks.length || session.deadline <= openedAt));
  const active = Boolean(session && !finished);
  const phase = finished ? "finished" : active ? "live" : "upcoming";
  const [picked, setPicked] = useState<(typeof filters)[number]["id"] | null>(null);
  const filter = picked ?? phase;
  return <>
    <div className="game-filters" role="group" aria-label="Статус игры">
      {filters.map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id}
        onClick={() => { if (item.id !== filter) setPicked(item.id); }}><span>{item.label}</span></button>)}
    </div>
    <div key={filter} className={picked === null ? undefined : "catalog-result"}>
      {filter === phase ? (
        <GameCard title={demoGameTitle} status={active ? "active" : finished ? "finished" : "demo"}
          image="/images/factory-7.webp" href="/demo" taskCount={demoTasks.length}
          time={`Лимит ${demoDuration / 60_000} мин`}
          action={active ? "Продолжить демо" : finished ? "Открыть демо" : "Начать демо"} />
      ) : <p className="empty-state" role="status">{filters.find((entry) => entry.id === filter)?.empty}</p>}
    </div>
  </>;
}
