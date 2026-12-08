import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";
import { ProfileTop } from "./profile-view";

export default function LoadingProfile() {
  return <main className="dossier dossier-own" id="main">
    <ProfileTop title="Профиль" />
    <LoadingSkeleton label="Загрузка профиля">
      <div className="dossier-hero skeleton-profile-photo skeleton-panel">
        <div className="skeleton-row"><Bone className="skeleton-avatar" /><div className="skeleton-stack">
          <Bone className="skeleton-title" /><Bone width={68} />
        </div></div>
      </div>
      <div className="dossier-controls">
        <div className="dossier-actions"><Bone className="skeleton-button" /><Bone className="skeleton-button" /></div>
        <div className="skeleton-row"><Bone width={15} /><Bone width={68} /><Bone width={17} /></div>
      </div>
      <div className="skeleton-profile-summary skeleton-stack">
        <div className="skeleton-panel dossier-detail-stats"><Bone width={58} /><Bone width={58} /><Bone width={58} /></div>
        <Bone width={32} className="skeleton-title" />
        <Bone className="skeleton-button" />
        <Bone className="skeleton-button" />
      </div>
    </LoadingSkeleton>
  </main>;
}
