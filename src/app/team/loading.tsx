import { ThemeControl } from "@/components/theme-control";
import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";

export default function LoadingTeam() {
  return <main className="crew-frame" id="main">
    <header className="crew-heading"><h1>Команда</h1><span className="mobile-theme"><ThemeControl /></span></header>
    <LoadingSkeleton label="Загрузка команды">
      <div className="crew-hero skeleton-panel skeleton-team-hero"><Bone width={56} className="skeleton-title" /></div>
      <div className="crew-identity"><Bone className="skeleton-avatar" /><Bone width={56} /><Bone className="skeleton-avatar" /></div>
      <div className="crew-section skeleton-list">
        {[1, 2, 3].map(row => <div key={row} className="skeleton-row">
          <Bone className="skeleton-avatar" /><span className="skeleton-stack"><Bone width={46} /><Bone width={32} /></span>
        </div>)}
      </div>
    </LoadingSkeleton>
  </main>;
}
