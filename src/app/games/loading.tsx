import Link from "next/link";
import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";

export default function LoadingGames() {
  return <main className="frame inner games-frame" id="main">
    <header className="section-heading"><h1>Игры</h1><Link href="/how-to-play" className="section-guide">Как играть</Link></header>
    <LoadingSkeleton label="Загрузка игр">
      <div className="games-toolbar">
        <div className="skeleton-row"><Bone className="skeleton-button" /><Bone className="skeleton-button" /><Bone className="skeleton-button" /></div>
      </div>
      <div className="skeleton-panel skeleton-game">
        <Bone width={22} />
        <Bone width={62} className="skeleton-title" />
        <Bone width={44} />
        <Bone width={65} className="skeleton-button" />
      </div>
    </LoadingSkeleton>
  </main>;
}
