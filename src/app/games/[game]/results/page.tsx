import Link from "next/link";
import { notFound } from "next/navigation";
import { GameResultsView } from "@/components/game-results-view";
import { isGameId } from "@/lib/game-registration";
import type { GameResults } from "@/lib/game-results";
import { requirePlayer } from "@/lib/supabase/profile-session";

export const metadata = { title: "Итоги игры" };

export default async function ResultsPage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) notFound();
  const { supabase } = await requirePlayer(`/games/${game}/results`);
  const { data, error } = await supabase.rpc("game_results_workspace", { game });
  if (error) return <main id="main" className="frame"><h1>Итоги игры</h1><p role="alert">Не удалось загрузить итоги.</p>
    <Link className="back-link" href={`/games/${game}/room`}>В игровую комнату</Link></main>;
  if (!data) notFound();
  return <GameResultsView results={data as GameResults} back={`/games/${game}/room`}>
    <div className="results-actions">
      <Link className="button secondary" href={`/games/${game}/room`}>Вклад экипажа</Link>
      <Link className="button secondary" href="/rating">Сезонный рейтинг</Link>
    </div>
  </GameResultsView>;
}
