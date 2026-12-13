import { BackLink } from "@/components/back-link";
import { Bone, LoadingSkeleton } from "@/components/loading-skeleton";
import styles from "../team.module.css";

export default function LoadingTeamCard() {
  return <main className={`crew-frame ${styles.editor}`} id="main">
    <BackLink href="/team" />
    <LoadingSkeleton label="Загрузка карточки экипажа">
      <div className={styles.editorCover}><Bone width={62} className="skeleton-title" /><Bone width={34} /></div>
      <div className={styles.editorPanel}>
        <Bone width={35} />
        <div className={styles.coverChoices}>{[1, 2, 3, 4].map(key => <Bone className="skeleton-button" key={key} />)}</div>
        <div className="skeleton-row"><Bone className={styles.loadingCrest} /><Bone width={40} /></div>
        <Bone width={16} /><Bone className="skeleton-button" />
        <Bone width={22} /><Bone className="skeleton-button" />
      </div>
    </LoadingSkeleton>
  </main>;
}
