import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";
import styles from "./team.module.css";

export default function LoadingTeam() {
  return <main className={`crew-frame ${styles.workspace}`} id="main">
    <LoadingSkeleton label="Загрузка команды">
      <div className="crew-workspace">
        <div className={`crew-hero ${styles.loadingCover}`}>
          <div className={`crew-cover-heading ${styles.coverHeading}`}>
            <div className={styles.coverCrest}><Bone className={styles.loadingCrest} /></div>
            <div className="skeleton-stack">
              <Bone width={38} /><Bone className="skeleton-title" width={66} />
              <div className={styles.coverMotto}><Bone width={32} /></div>
            </div>
          </div>
        </div>
        <div className="crew-identity">
          <Bone className={styles.loadingCrest} />
          <div className="skeleton-stack"><Bone width={53} /><Bone width={36} /></div>
          <div className="crew-size"><Bone className={styles.loadingCount} /><Bone width={85} /></div>
        </div>
        <div className="crew-section">
          <h2>Состав <Bone className={styles.loadingTotal} /></h2>
          <div className="crew-roster">
            <ul>{[55, 39, 49].map(width => <li key={width}>
              <Bone className={styles.loadingAvatar} />
              <div className="skeleton-stack"><Bone width={width} /><Bone width={28} /></div>
              <Bone className={styles.loadingXp} />
            </li>)}</ul>
          </div>
        </div>
      </div>
    </LoadingSkeleton>
  </main>;
}
