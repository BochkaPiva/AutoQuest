import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";
import styles from "./rating.module.css";

export default function LoadingRating() {
  return <main className={`frame inner ${styles.rating}`} id="main">
    <header className={styles.title}><h1>Рейтинг</h1><Bone width={30} /></header>
    <LoadingSkeleton label="Загрузка рейтинга">
      <div className={styles.filters}>
        <div className={styles.tabs}><Bone width={22} /><Bone width={20} /></div>
        <div className={styles.scope}><Bone width={30} /><Bone width={6} /></div>
      </div>
      <div className={styles.board}>
        <div className={styles.heading}><Bone width={38} className="skeleton-title" /></div>
        <div className={styles.skeletonRows}>
          {[1, 2, 3, 4].map(row => <div key={row}>
            <Bone width={10} /><Bone width={54} /><Bone width={12} />
          </div>)}
        </div>
      </div>
    </LoadingSkeleton>
  </main>;
}
