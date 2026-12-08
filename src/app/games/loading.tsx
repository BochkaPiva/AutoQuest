import { GameCardSkeleton } from "@/components/game-card";

export default function LoadingGames() {
  return <main className="frame inner games-frame" id="main">
    <header className="section-heading"><h1>Игры</h1></header>
    <GameCardSkeleton />
  </main>;
}
