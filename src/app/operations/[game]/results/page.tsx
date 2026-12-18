import { notFound } from "next/navigation";
import { ArrowRight, Check, Clock } from "lucide-react";
import { isGameId } from "@/lib/game-registration";
import { timeOnRoute, type GameResults } from "@/lib/game-results";
import type { BuilderWorkspace } from "@/lib/game-builder";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { WorkspaceLink } from "@/components/workspace-transition";
import { RouteProgress, StandingsWatcher } from "@/components/live-standings";
import { DispatchBack, DispatchProblem, DispatchShell } from "../../dispatch-shell";
import { ConfirmResults } from "./confirm-results";
import { ReopenResults } from "./reopen-results";

export const metadata = { title: "Протокол игры" };

export default async function OperatorResults({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) notFound();
  const { supabase, userId } = await requirePlayer(`/operations/${game}/results`);
  const [reply, builder] = await Promise.all([
    supabase.rpc("game_results_workspace", { game }),
    supabase.rpc("game_builder_workspace"),
  ]);
  const canBuild = Boolean((builder.data as BuilderWorkspace | null)?.cities.some(city => !city.requiresMfa));
  const results = reply.data as GameResults | null;
  if (reply.error || !results?.canOperate) return <DispatchShell builder={canBuild}>
    <DispatchBack href={`/operations/${game}`} label="Пульт" />
    <DispatchProblem denied={!reply.error} retry={`/operations/${game}/results`} protocol />
  </DispatchShell>;
  const confirmed = results.state === "confirmed";
  const preliminary = results.state === "running" || results.state === "waiting";
  const label = confirmed ? "Результаты утверждены" : results.reviewOpen ? "Пересмотр открыт"
    : results.state === "waiting" ? "Игра ещё не началась"
      : results.paused ? "Игра на паузе" : results.state === "running" ? "Игра ещё продолжается" : "Ожидаем утверждения итогов";
  return <DispatchShell builder={canBuild}>
    <DispatchBack href={`/operations/${game}`} label="Пульт" title={results.title} />
    <section className="dispatch-results">
      <header className="dispatch-results-title">
        <p className="dispatch-eyebrow">Протокол игры</p><h1>{results.title}</h1>
        <p data-confirmed={confirmed}>{confirmed ? <Check size={14} /> : <Clock size={14} />}{label}</p>
      </header>
      {!confirmed && <StandingsWatcher game={game} player={userId} snapshot={results} />}
      <div className="dispatch-results-card">
        {results.standings.length > 0 ? <table>
          <caption className="visually-hidden">Места экипажей</caption>
          <thead><tr><th scope="col">Место</th><th scope="col">Команда</th><th scope="col">Время</th></tr></thead>
          <tbody>{results.standings.map(({ teamId, name, place, elapsedSeconds, skippedCodes, stagePenaltySeconds, surrenderedStages, surrenderPenaltySeconds = 0, timeAdjustment = 0 }) => {
            const skipPenalty = Math.max(0, (stagePenaltySeconds ?? 0) - surrenderPenaltySeconds);
            return <tr key={teamId}>
              <td>{place}</td><th scope="row">{name}
                {Boolean(skippedCodes) && <small>Сливы · {skippedCodes}{skipPenalty > 0 && ` · +${timeOnRoute(skipPenalty)}`}</small>}
                {Boolean(surrenderedStages) && <small>Сдачи по таймеру · {surrenderedStages}
                  {surrenderPenaltySeconds > 0 && ` · +${timeOnRoute(surrenderPenaltySeconds)}`}</small>}
                {timeAdjustment !== 0 && <small>Поправка · {timeAdjustment > 0 ? "+" : "−"}{timeOnRoute(Math.abs(timeAdjustment))}</small>}
              </th><td>{timeOnRoute(elapsedSeconds)}</td>
            </tr>;
          })}</tbody>
        </table> : <p>{results.state === "waiting" ? "После старта здесь появятся финишировавшие экипажи." : "Финишировавших экипажей пока нет."}</p>}
        <RouteProgress results={results} />
        {!preliminary && <section className="dispatch-results-dq" aria-label="Дисквалифицированные команды">
          <h2>Дисквалификации</h2>
          {results.disqualified?.length ? <ul>{results.disqualified.map(({ name, reason }, index) =>
            <li key={`${name}-${index}`}><strong>{name}</strong>{reason && <p>{reason}</p>}</li>)}</ul>
            : <p>Нет дисквалифицированных экипажей.</p>}
        </section>}
      </div>
      <div className="dispatch-results-actions">
        {results.canConfirm && <ConfirmResults key={results.version} game={game} version={results.version} />}
        {confirmed && <WorkspaceLink href={`/games/${game}`} className="button secondary dispatch-outline"><ArrowRight />К афише</WorkspaceLink>}
      </div>
      {confirmed && <section className="dispatch-results-review">
        <h2>Протокол закрыт для изменений</h2><p>Пересмотр сохраняет предыдущую версию в архиве.</p>
        <ReopenResults game={game} version={results.version} />
      </section>}
    </section>
  </DispatchShell>;
}
