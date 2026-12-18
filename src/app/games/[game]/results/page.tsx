import { notFound } from "next/navigation";
import { ResultBack, GameResultsView } from "@/components/game-results-view";
import { isGameId } from "@/lib/game-registration";
import type { GameResults, ResultContribution } from "@/lib/game-results";
import { requirePlayer } from "@/lib/supabase/profile-session";

export const metadata = { title: "Итоги игры" };

export default async function ResultsPage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) notFound();
  const { supabase, userId } = await requirePlayer(`/games/${game}/results`);
  const [{ data, error }, personal] = await Promise.all([
    supabase.rpc("game_results_workspace", { game }), supabase.rpc("game_result_contribution", { game }),
  ]);
  if (error) return <main id="main" className="frame"><h1>Итоги игры</h1><p role="alert">Не удалось загрузить итоги.</p>
    <ResultBack href={`/games/${game}/room`} /></main>;
  if (!data) notFound();
  return <GameResultsView game={game} player={userId} results={data as GameResults} back={`/games/${game}/room`}
    contribution={personal.data as ResultContribution | null}
    contributionError={Boolean(personal.error)} />;
}
