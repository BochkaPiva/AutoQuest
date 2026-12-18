"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChartNoAxesColumn, Flag } from "lucide-react";
import { timeOnRoute, type GameResults } from "@/lib/game-results";
import { PlayerDialog } from "./player-dialog";
import styles from "./live-standings.module.css";

type Viewer = { game: string; player: string; mini?: boolean };

function useBoard({ game, player, mini }: Viewer) {
  const [results, setResults] = useState<GameResults>();
  const [connection, setConnection] = useState<"online" | "stale" | "denied">("online");
  useEffect(() => {
    let running = false;
    const controller = new AbortController();
    async function read() {
      if (running || document.hidden || controller.signal.aborted) return;
      running = true;
      try {
        const response = await fetch(`/api/games/${game}/room?standings=1${mini ? "&mini=1" : ""}`, {
          cache: "no-store", headers: { "x-madzone-player": player },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6500)]),
        });
        if (response.status === 401 || response.status === 403) {
          if (!controller.signal.aborted) {
            setConnection("denied");
            setResults(undefined);
            controller.abort();
          }
          return;
        }
        if (!response.ok) throw new Error();
        const snapshot: GameResults = await response.json();
        if (!controller.signal.aborted) {
          setResults(snapshot);
          setConnection("online");
        }
      } catch {
        if (!controller.signal.aborted) setConnection("stale");
      } finally { running = false; }
    }
    function offline() { if (!controller.signal.aborted) setConnection("stale"); }
    const timer = window.setInterval(read, 8000);
    document.addEventListener("visibilitychange", read);
    window.addEventListener("online", read);
    window.addEventListener("offline", offline);
    void read();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("online", read);
      window.removeEventListener("offline", offline);
    };
  }, [game, player, mini]);
  return { results, connection };
}

function Connection({ state }: { state: ReturnType<typeof useBoard>["connection"] }) {
  return <p className={styles.sync} data-state={state} role="status">{state === "online" ? "Обновление каждые 8 секунд"
    : state === "denied" ? "Доступ к рейтингу закрыт." : "Нет обновлений. Повторим при восстановлении связи."}</p>;
}

// Refresh server-rendered controls and personal contribution only when the protocol actually changes.
export function StandingsWatcher({ snapshot, ...viewer }: Viewer & { snapshot: GameResults }) {
  const router = useRouter();
  const { results, connection } = useBoard(viewer);
  const changed = connection === "denied" || Boolean(results && JSON.stringify(snapshot) !== JSON.stringify(results));
  useEffect(() => {
    if (changed) router.refresh();
  }, [results, changed, router]);
  return <Connection state={connection} />;
}

export function RouteProgress({ results }: { results: GameResults }) {
  const teams = results.onRoute;
  if (!teams?.length) return null;
  const running = results.state === "running";
  return <section className={styles.progress} aria-label="Прогресс экипажей">
    <h2>{running ? "На маршруте" : "Без финиша"} · {teams.length}</h2>
    <p>{running ? "Выше тот, кто прошёл больше этапов. При равенстве считаем основные коды текущего этапа."
      : "В итоговую таблицу входят только финишировавшие экипажи."}</p>
    <ol>{teams.map(team => <li key={team.teamId} data-mine={team.teamId === results.ownTeamId}>
      <span className={styles.number}>{team.place ? String(team.place).padStart(2, "0") : "—"}</span>
      <span>{team.name}<small>Пройдено этапов · {team.completed} из {results.stageCount} <br />Кодов на этапе · {team.found}</small></span>
      <progress aria-label={`Прогресс · ${team.name}`} value={team.completed} max={Math.max(1, results.stageCount ?? 1)} />
    </li>)}</ol>
  </section>;
}

function RoomTable(props: Viewer) {
  const { results, connection } = useBoard(props);
  return <div className={styles.sheet}>
    <Connection state={connection} />
    {!results && connection === "online" && <p>Загружаем рейтинг…</p>}
    {results && <>
      <p>{results.state === "confirmed" ? "Результаты утверждены" : results.state === "pending"
        ? "Игра завершена. Места ещё могут измениться." : results.paused
          ? "Пауза · предварительные места" : "Предварительные места"}</p>
      {results.standings.length > 0 && <section className={styles.progress} aria-label="Финишировавшие экипажи">
        <h2><Flag size={16} aria-hidden /> Финиш · {results.standings.length}</h2>
        <ol>{results.standings.map(team => <li key={team.teamId} data-mine={team.teamId === results.ownTeamId}>
          <span className={styles.number}>{String(team.place).padStart(2, "0")}</span>
          <span>{team.name}</span><strong>{timeOnRoute(team.elapsedSeconds)}</strong>
        </li>)}</ol>
      </section>}
      <RouteProgress results={results} />
      {!results.standings.length && !results.onRoute?.length && <p>В зачёте пока нет экипажей.</p>}
    </>}
  </div>;
}

export function RoomStandings(props: Viewer) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button className="button secondary room-ranking-button" type="button" aria-haspopup="dialog"
      aria-label="Рейтинг игры" onClick={() => { dialog.current?.showModal(); setOpen(true); }}>
      <ChartNoAxesColumn size={17} aria-hidden />Рейтинг
    </button>
    <PlayerDialog title="Рейтинг игры" dialog={dialog} onClose={() => setOpen(false)}>
      {open && <RoomTable {...props} />}
    </PlayerDialog>
  </>;
}
