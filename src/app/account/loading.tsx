"use client";

import ui from "./look.module.css";
import LoadingSettings from "./settings/loading";
import { usePathname } from "next/navigation";
import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";

export default function LoadingProfile() {
  const path = usePathname();
  if (path === "/account/settings") return <LoadingSettings />;
  if (path === "/account/edit") return <main className={`player-page ${ui.settings}`} id="main">
    <h1>Настройки профиля</h1>
    <LoadingSkeleton label="Загрузка профиля">
      <div className={ui.formBones}><Bone className="skeleton-button" /><Bone />
        {[1,2,3,4].map(key => <Bone className="skeleton-button" key={key} />)}</div>
    </LoadingSkeleton>
  </main>;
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
            <div className={ui.reveal}><div className={ui.nameBones}><Bone width={72} className="skeleton-title" /><Bone width={42} /></div></div>
          </div>
          <div className="player-profile-stats">{[1,2,3].map(key => <div key={key} className="skeleton-stack"><Bone width={24} className="skeleton-title" /><Bone width={34} /></div>)}</div>
          <div className={ui.rewards} data-profile-rewards=""><Bone /></div>
        </div>
        <div className={ui.summary}>
          <div className={ui.highlights}>{[1,2].map(key => <div key={key}>
            <Bone className="skeleton-avatar" /><div className="skeleton-stack"><Bone width={44} /><Bone width={76} /></div>
          </div>)}</div>
          <div className={ui.logBones}><Bone width={30} /><Bone /><Bone /></div>
        </div>
      </div>
    </LoadingSkeleton>
  </main>;
}
