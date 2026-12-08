import Link from "next/link";
import { ArrowLeft, Trophy } from "lucide-react";
import { timeOnRoute, type GameResults } from "@/lib/game-results";
import "./game-results-view.css";

export function GameResultsView({ results, back, children }: { results: GameResults; back: string; children?: React.ReactNode }) {
  return <main className="frame results-frame" id="main">
    <Link href={back} className="back-link results-back"><ArrowLeft aria-hidden="true" />Назад</Link>
    <header className="results-title">
      <Trophy aria-hidden="true" />
      <div><h1>Итоги игры</h1><p>{results.title}</p></div>
    </header>
    {results.state === "waiting" ? <p className="results-notice" role="status">Игра ещё не началась.</p>
      : results.state === "running" ? <p className="results-notice" role="status">Игра ещё продолжается.</p>
      : results.state === "pending" ? <p className="results-notice" role="status">Ожидаем утверждения итогов.</p>
        : <p className="results-notice" role="status">{results.standings.length === 0 ? "Финишировавших экипажей нет."
          : results.ranked ? "Результаты учтены в сезонном рейтинге." : "Результаты утверждены."}</p>}
    {results.standings.length > 0 && <table className="results-table">
      <caption className="visually-hidden">Места экипажей</caption>
      <thead><tr><th scope="col">Место</th><th scope="col">Команда</th><th scope="col">Время</th></tr></thead>
      <tbody>{results.standings.map(({ teamId, name, place, elapsedSeconds }) => (
        <tr key={teamId} data-winner={place === 1}>
          <td>{place}</td><th scope="row">{name}</th><td>{timeOnRoute(elapsedSeconds)}</td>
        </tr>
      ))}</tbody>
    </table>}
    {children}
  </main>;
}
