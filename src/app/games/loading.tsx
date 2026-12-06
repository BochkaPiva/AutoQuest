import { GameCardSkeleton } from "@/components/game-card";

export default function LoadingGames() {
  return <main className="frame inner games-frame" id="main">
    <h1>Игры</h1><GameCardSkeleton />
  </main>;
}
