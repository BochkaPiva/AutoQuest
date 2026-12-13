import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";
import { PlayerSection } from "@/components/player-ui";
import { AccountSection } from "./account-section";

export default function LoadingSettings() {
  return <main className="player-page account-menu" id="main">
    <h1>Настройки</h1>
    <LoadingSkeleton label="Загрузка настроек">
      <div className="player-two-columns">
        <AccountSection loading />
        <PlayerSection title="Интерфейс" className="player-mode-section">
          <div className="player-stack">
            <div className="player-row">
              <span className="player-row-icon" />
              <div className="player-row-text"><Bone width={49} /><Bone width={24} /></div>
            </div>
          </div>
        </PlayerSection>
      </div>
      <div className="player-settings-session"><Bone className="skeleton-button" /></div>
    </LoadingSkeleton>
  </main>;
}
