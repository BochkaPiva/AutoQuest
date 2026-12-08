import { notFound } from "next/navigation";
import { GameResultsView } from "@/components/game-results-view";
import { isGameId } from "@/lib/game-registration";
import type { GameResults } from "@/lib/game-results";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { ConfirmResults } from "./confirm-results";
import { ReopenResults } from "./reopen-results";

export const metadata = { title: "Протокол игры" };

export default async function OperatorResults({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) notFound();
  const { supabase } = await requirePlayer(`/operations/${game}/results`);
  const reply = await supabase.rpc("game_results_workspace", { game });
  if (reply.error) return <main className="frame" id="main"><h1>Протокол игры</h1><p role="alert">Не удалось загрузить протокол.</p></main>;
  const results = reply.data as GameResults | null;
  if (!results?.canOperate) notFound();
  return <GameResultsView results={results} back={`/operations/${game}`}>
    {results.canConfirm && <ConfirmResults game={game} version={results.version} />}
    {results.state === "confirmed" && <ReopenResults game={game} version={results.version} />}
  </GameResultsView>;
}
