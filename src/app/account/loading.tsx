"use client";

import LoadingSettings from "./settings/loading";
import { usePathname } from "next/navigation";
import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";

export default function LoadingProfile() {
  const path = usePathname();
  if (path === "/account/settings") return <LoadingSettings />;
  if (path !== "/account") return <main className="player-page account-detail" id="main">
    <LoadingSkeleton label="Загрузка раздела">
      <div className="skeleton-stack skeleton-section">
        <Bone width={52} className="skeleton-title" />
        <Bone width={27} /><Bone className="skeleton-button" /><Bone className="skeleton-button" />
      </div>
    </LoadingSkeleton>
  </main>;
  return <main className="player-page" id="main">
    <LoadingSkeleton label="Загрузка профиля">
      <div className="player-profile-grid player-profile-own">
        <div className="dossier-hero dossier-hero-own player-panel player-hero-loading">
          <div className="dossier-identity"><Bone className="dossier-portrait-button" /><div className="skeleton-stack">
            <Bone className="skeleton-title" width={60} /><Bone width={38} />
          </div><Bone className="profile-shum" /></div>
          <div className="player-hero-actions"><Bone className="skeleton-button" /></div>
        </div>
        <div className="player-profile-main">
          <div className="player-profile-progress skeleton-progress"><Bone width={17} /><Bone width={83} /></div>
          <div className="player-profile-stats">{[1, 2, 3].map(key =>
            <div key={key} className="skeleton-stack"><Bone width={22} className="skeleton-title" /><Bone width={42} /></div>)}
          </div>
        </div>
        <div className="player-section skeleton-section"><Bone width={24} className="skeleton-title" /><Bone className="skeleton-button" /></div>
        <div className="player-section skeleton-section"><Bone width={24} className="skeleton-title" /><Bone className="skeleton-button" /></div>
      </div>
    </LoadingSkeleton>
  </main>;
}
