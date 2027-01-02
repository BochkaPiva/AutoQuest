"use client";

import ui from "./look.module.css";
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
      <div className={ui.grid}>
        <div className={ui.hero} data-profile-hero="">
          <div className={ui.identity}>
            <div className={ui.orbit}><Bone className={ui.center} /></div>
            <div className={ui.reveal}><Bone width={48} className="skeleton-title" /><Bone width={28} /></div>
          </div>
          <div className="player-profile-stats">{[1,2,3].map(key => <Bone key={key} width={32} />)}</div>
          <div className={ui.buttons}><Bone /><Bone /></div>
        </div>
        <div className="skeleton-stack skeleton-section"><Bone width={35} /><Bone className="skeleton-button" /></div>
      </div>
    </LoadingSkeleton>
  </main>;
}
