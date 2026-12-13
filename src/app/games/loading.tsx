import Link from "next/link";
import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";

export default function LoadingGames() {
  return <main className="frame inner games-frame" id="main">
    <header className="section-heading games-heading"><h1>Игры</h1><Link href="/how-to-play" className="section-guide">Как играть</Link></header>
    <LoadingSkeleton label="Загрузка игр">
      <div className="games-toolbar">
        <div className="skeleton-row"><Bone className="skeleton-button" /><Bone className="skeleton-button" /><Bone className="skeleton-button" /></div>
        <div className="game-city-filter skeleton-city"><Bone /></div>
      </div>
      <div className="game-catalog-results">
        {[55, 42].map(width => <div key={width} className="game-card skeleton-panel skeleton-game">
          <Bone width={30} />
          <Bone width={width} className="skeleton-title" />
          <Bone width={48} />
          <Bone className="skeleton-button" />
        </div>)}
      </div>
    </LoadingSkeleton>
  </main>;
}
