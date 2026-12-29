"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { ArrowRight, Check, Clock3, RefreshCw } from "lucide-react";
import { useState, useTransition } from "react";
import { timeOnRoute, type GameResults, type ResultContribution } from "@/lib/game-results";
import { playerHandle } from "@/lib/player-identity";
import { PlayerMark } from "./player-mark";
import { RouteProgress, StandingsWatcher } from "./live-standings";
import "./game-results-view.css";

const decisionLabels: Record<string, string> = {
  incident_credit: "Ручной зачёт", incident_skip: "Этап снят", incident_time: "Время скорректировано",
  incident_disqualify: "Дисквалификация", incident_reinstate: "Команда возвращена",
  incident_progress_credit: "Служебный зачёт", incident_threshold: "Снижение порога", incident_unlock: "Точка открыта",
};

export function ResultBack({ href }: { href: string }) {
  const game = href.replace(/\/room$/, "");
  return <BackLink href={href} parents={[game, game + "/roster", "/account/notifications", "/team", "/games"]} workspace />;
}

export function GameResultsView({ game, player, results, back, children, contribution, contributionError }: {
  game: string; player: string;
  results: GameResults; back: string; children?: React.ReactNode; contribution?: ResultContribution | null; contributionError?: boolean;
}) {
  const [view, setView] = useState<"ranking" | "contribution">("ranking");
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const ownId = contribution?.teamId ?? results.ownTeamId;
  const own = results.standings.find(result => result.teamId === ownId);
  const total = results.standings.length + (results.state === "running" ? results.onRoute?.length ?? 0 : 0);
  const title = view === "contribution" ? "Личный вклад" : results.title;
  const date = contribution && new Intl.DateTimeFormat("ru", {
    day: "numeric", month: "long", timeZone: contribution.timeZone,
  }).format(new Date(contribution.startedAt));
  return <main className="frame results-frame" id="main" data-view={view}>
    <ResultBack href={back} />
    <header className="results-title">
      <div><h1>{title}</h1><p>{view === "contribution" ? contribution?.team : date ? `Итоги · ${date}` : "Итоги игры"}</p></div>
      {results.state === "confirmed" && <Link className="button secondary results-to-games" href="/games"><ArrowRight />К афише</Link>}
    </header>
    {own && <div className="results-place"><div>Ваше место<strong>{String(own.place).padStart(2, "0")} <small>/ {total}</small></strong></div>
      <div>Зачётное время<strong>{timeOnRoute(own.elapsedSeconds)}</strong></div></div>}
    {results.state === "waiting" ? <p className="results-notice" role="status"><Clock3 aria-hidden="true" />Игра ещё не началась.</p>
      : results.state === "running" ? <p className="results-notice" role="status"><Clock3 aria-hidden="true" />{results.paused ? "Игра на паузе." : "Игра ещё продолжается."}</p>
      : results.state === "pending" ? <p className="results-notice" role="status"><Clock3 aria-hidden="true" />Ожидаем утверждения итогов.</p>
        : <p className="results-notice results-confirmed" role="status">{results.standings.length === 0 ? "Финишировавших экипажей нет."
          : "Результаты утверждены"}</p>}
    {contributionError && <p className="form-note error" role="status">Не удалось загрузить личный вклад.</p>}
    {(results.state !== "confirmed" || contributionError) && <div className="results-refresh">
      {results.state !== "confirmed" && <StandingsWatcher game={game} player={player} snapshot={results} />}
      {(results.state === "running" || results.state === "pending") &&
        <p className="form-note">Места предварительные. Опыт уже в профиле. Личный зачёт и очки сезона появятся после утверждения итогов.</p>}
      <button className="button secondary" type="button" disabled={refreshing}
        onClick={() => startRefresh(() => router.refresh())}><RefreshCw aria-hidden="true" />{refreshing ? "Обновляем…" : "Обновить итоги"}</button>
    </div>}
    {contribution && <nav className="results-tabs" aria-label="Итоги">
      <button type="button" aria-pressed={view === "ranking"} onClick={() => setView("ranking")}>Рейтинг</button>
      <button type="button" aria-pressed={view === "contribution"} onClick={() => setView("contribution")}>Личный вклад</button>
    </nav>}
    <div className="results-columns" data-contribution={Boolean(contribution)}>
    {results.standings.length > 0 && <section className="results-ranking" aria-label="Рейтинг экипажей">
    <h2>Таблица результатов</h2><table className="results-table">
      <caption className="visually-hidden">Места экипажей</caption>
      <thead><tr><th scope="col">Место</th><th scope="col">Команда</th><th scope="col">Время</th></tr></thead>
      <tbody>{results.standings.map(({ teamId, name, place, elapsedSeconds, skippedCodes, stagePenaltySeconds, surrenderedStages, surrenderPenaltySeconds = 0, timeAdjustment = 0 }) => {
        const skipPenaltySeconds = (stagePenaltySeconds ?? 0) - surrenderPenaltySeconds;
        return <tr key={teamId} data-own={teamId === ownId}>
          <td>{String(place).padStart(2, "0")}</td><th scope="row">{name}
            {Boolean(surrenderedStages) && <small className="results-stage-detail">Сдач по таймеру: {surrenderedStages}</small>}
          </th><td>{timeOnRoute(elapsedSeconds)}
            {skipPenaltySeconds > 0 && <small className="results-stage-detail">+{timeOnRoute(skipPenaltySeconds)} за сливы ({skippedCodes})</small>}
            {surrenderPenaltySeconds > 0 && <small className="results-stage-detail">+{timeOnRoute(surrenderPenaltySeconds)} за сдачу по таймеру</small>}
            {timeAdjustment !== 0 && <small className="results-stage-detail">Поправка {timeAdjustment > 0 ? "+" : "−"}{timeOnRoute(Math.abs(timeAdjustment))}</small>}
          </td>
        </tr>;
      })}</tbody>
    </table></section>}
    <RouteProgress results={results} />
    {contribution && <section className="results-contribution" aria-label="Личный вклад">
      <h2>{contribution.team}</h2>
      <h3>Зачтённые коды</h3>
      <ul>{contribution.members.map(member => <li key={member.id}>
        <PlayerMark nickname={member.nickname} /><span><strong>{playerHandle(member.nickname)}</strong>
          {member.bonuses > 0 && <small>Бонусов: {member.bonuses}</small>}</span><strong>{member.codes}</strong>
      </li>)}</ul>
      {contribution.riddles.length > 0 && <><h3>Загадки</h3><ul>{contribution.riddles.map(item => <li key={item.stage}>
        <Check size={18} /><span><strong>{item.title || `Этап ${item.stage}`}</strong><small>Этап {item.stage}</small></span>
        <small>{playerHandle(item.nickname)}</small>
      </li>)}</ul></>}
      {contribution.decisions.length > 0 && <><h3>Решения диспетчера</h3>
        <ul>{contribution.decisions.map((item, index) => <li key={index}><span><strong>{decisionLabels[item.kind] || "Решение"}
          {item.stage ? ` · Этап ${item.stage}` : ""}</strong>{item.reason && <small>{item.reason}</small>}</span></li>)}</ul></>}
    </section>}
    </div>
    {Boolean(results.disqualified?.length) && <section className="results-notice" aria-label="Дисквалифицированные команды">
      <h2>Дисквалифицированы</h2>
      <ul>{results.disqualified?.map(({ name, reason }) =>
        <li key={name}><strong>{name}</strong>{reason && <p>{reason}</p>}</li>
      )}</ul>
    </section>}
    {children}
  </main>;
}
