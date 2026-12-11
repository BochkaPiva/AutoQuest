import Image from "next/image";
import Link from "next/link";
import { Check, LockKeyhole, Medal } from "lucide-react";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { profileBanner, type PlayerCardData } from "@/lib/player-card";
import { playerMedals, playerTitle, playerTitles } from "@/lib/player-rewards";
import { ProfileBanner, ProfileTop } from "../profile-view";
import styles from "./rewards.module.css";

export const metadata = { title: "Арсенал" };

export default async function Arsenal({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [session, query] = await Promise.all([requirePlayer("/account/arsenal"), searchParams]);
  const result = await session.supabase.rpc("player_card");
  const card = result.data as PlayerCardData | null;
  const active = query.tab === "medals" || query.tab === "titles" ? query.tab : "backgrounds";
  const options = [["backgrounds", "Фоны"], ["medals", "Медали"], ["titles", "Титулы"]];
  const level = card?.experience?.level ?? 1;
  const title = playerTitle(level);
  return <main id="main" className="dossier dossier-arsenal">
    <ProfileTop back="/account" title="Арсенал" />
    <nav className="dossier-tabs" aria-label="Арсенал">
      {options.map(([value, name]) => <Link key={value} href={`/account/arsenal?tab=${value}`}
        scroll={false} aria-current={active === value ? "page" : undefined}>{name}</Link>)}
    </nav>
    {card && !result.error ? <>
      <div className="dossier-preview"><ProfileBanner data={card} preview /></div>
      <div className="dossier-body">
        {active === "backgrounds" ? <section className="dossier-section" aria-labelledby="backgrounds-title">
          <h2 id="backgrounds-title">Коллекция фонов</h2>
          <div className="dossier-collection">
            <figure className="dossier-item">
              <Image src={profileBanner} width={110} height={142} alt="" />
              <figcaption><Check aria-hidden="true" /><span className="visually-hidden">Активный фон. </span>Ночной город</figcaption>
            </figure>
          </div>
        </section> : active === "medals" ? <section className="dossier-section" aria-labelledby="medals-title">
          <h2 id="medals-title">Медали</h2>
          <p>Прогресс обновляется после утверждения итогов.</p>
          <ul className={styles.rewards}>{playerMedals.map(medal => {
            const value = card.progression?.[medal.metric] ?? 0;
            const earned = value >= medal.goal;
            return <li key={medal.name} data-earned={earned}>
              <span className={styles.mark}>{earned ? <Medal aria-hidden="true" /> : <LockKeyhole aria-hidden="true" />}</span>
              <span><strong>{medal.name}</strong><small>{medal.detail}</small></span>
              <span className={styles.status}>{earned ? "Получена" : `${value} / ${medal.goal}`}</span>
            </li>;
          })}</ul>
        </section> : <section className="dossier-section" aria-labelledby="titles-title">
          <h2 id="titles-title">Титулы</h2>
          <ul className={styles.rewards}>{playerTitles.map(item => {
            const earned = level >= item.level;
            return <li key={item.name} data-earned={earned}>
              <span className={styles.mark}>{earned ? <Check aria-hidden="true" /> : <LockKeyhole aria-hidden="true" />}</span>
              <span><strong>{item.name}</strong><small>Уровень {item.level}</small></span>
              <span className={styles.status}>{title === item ? "Текущий" : earned ? "Открыт" : "Закрыт"}</span>
            </li>;
          })}</ul>
        </section>}
      </div>
    </> : <div className="dossier-body"><p className="empty-state" role="alert">Не удалось открыть коллекцию.</p></div>}
  </main>;
}
