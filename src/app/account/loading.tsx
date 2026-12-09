import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";

export default function LoadingProfile() {
  return <main className="player-page" id="main">
    <LoadingSkeleton label="Загрузка профиля">
      <div className="player-profile-grid">
        <div className="player-profile-main">
          <div className="dossier-hero player-panel player-hero-loading">
            <div className="dossier-identity"><Bone className="dossier-portrait-button" /><div className="skeleton-stack">
              <Bone className="skeleton-title" width={60} /><Bone width={38} />
            </div></div>
            <div className="player-hero-actions"><Bone className="skeleton-button" /><Bone className="skeleton-button" /></div>
          </div>
          <div className="player-profile-progress"><Bone width={17} /><Bone width={83} /></div>
          <div className="player-profile-stats"><Bone width={45} /><Bone width={45} /><Bone width={45} /></div>
        </div>
        <div className="player-profile-aside">
          <div className="player-section"><Bone width={24} className="skeleton-title" /><Bone className="skeleton-button" /></div>
          <div className="player-section"><Bone width={24} className="skeleton-title" /><Bone className="skeleton-button" /></div>
          <Bone className="skeleton-button" />
        </div>
      </div>
    </LoadingSkeleton>
  </main>;
}
