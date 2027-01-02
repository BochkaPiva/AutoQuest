import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";
import styles from "./team.module.css";

export default function LoadingTeam() {
  return <main className={`crew-frame ${styles.workspace}`} id="main">
    <LoadingSkeleton label="Загрузка команды">
      <div className={`crew-workspace ${styles.club}`}>
        <div className={`crew-hero ${styles.loadingCover}`}>
          <div className={styles.coverHeading}>
            <div className={styles.coverCrest}><Bone className={styles.loadingCrest} /><Bone className={styles.loadingLevel} /></div>
            <div className={styles.coverText}><Bone className="skeleton-title" width={52} /><Bone width={38} /><Bone width={27} /></div>
          </div>
        </div>
        <div className={`crew-identity ${styles.tools}`}><Bone /><Bone /></div>
        <div className="crew-section">
          <div className={styles.loadingSections}><Bone /><Bone /><Bone /></div>
          <div className="crew-roster">
            <ul>{[55, 39, 49].map(width => <li key={width}>
              <Bone className={styles.loadingAvatar} />
              <div className="skeleton-stack"><Bone width={width} /><Bone width={28} /></div>
              <Bone className={styles.loadingXp} />
            </li>)}</ul>
          </div>
        </div>
        <aside className="crew-side"><Bone className={styles.next} /></aside>
      </div>
    </LoadingSkeleton>
  </main>;
}
