import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";
import styles from "./rating.module.css";

export default function LoadingRating() {
  return <main className={`frame inner ${styles.rating}`} id="main">
    <header className="section-heading"><h1>Рейтинг</h1></header>
    <LoadingSkeleton label="Загрузка рейтинга">
      <div className={styles.board}>
        <div className={styles.heading}>
          <h2>Командный зачёт</h2>
          <div className={styles.season}><span /><Bone width={66} /><span /></div>
          <div className={`${styles.cities} ${styles.citySkeleton}`}><Bone width={16} /><Bone width={25} /><Bone width={14} /></div>
        </div>
        <div className={`${styles.standings} skeleton-list`}>
          {[1, 2, 3, 4].map(row => <div key={row} className="skeleton-row">
            <Bone width={10} /><Bone width={54} /><Bone width={12} />
          </div>)}
        </div>
      </div>
    </LoadingSkeleton>
  </main>;
}
