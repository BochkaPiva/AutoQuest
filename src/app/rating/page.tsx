import type { Metadata } from "next";
import Link from "next/link";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { Icon } from "@/components/icons";
import { previousSeason, type SeasonRanking } from "@/lib/game-results";
import { requirePlayer } from "@/lib/supabase/profile-session";
import styles from "./rating.module.css";

export const metadata: Metadata = { title: "Рейтинг" };
export const dynamic = "force-dynamic";

function ratingUrl(city: string | null, season: string | null) {
  const query = new URLSearchParams();
  if (city) query.set("city", city);
  if (season) query.set("season", season);
  return query.size ? `/rating?${query}` : "/rating";
}

export default async function RatingPage({ searchParams }: { searchParams: Promise<{ city?: string; season?: string }> }) {
  const [{ supabase }, query] = await Promise.all([requirePlayer("/rating"), searchParams]);
  const city = typeof query.city === "string" && /^[a-z0-9-]{1,63}$/.test(query.city) ? query.city : null;
  const requestedSeason = typeof query.season === "string" && /^20\d\d-(03|06|09|12)-01$/.test(query.season) ? query.season : null;
  const { data, error } = await supabase.rpc("season_team_ranking", { city, season_start: requestedSeason });
  const ranking = data as SeasonRanking | null;
  const currentDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Omsk", dateStyle: "short" }).format(new Date());
  const numeric = new Intl.NumberFormat("ru");
  return <main className={`frame inner ${styles.rating}`} id="main">
    <header className="section-heading"><h1>Рейтинг</h1></header>
    <section className={styles.board} aria-labelledby="rating-title">
      <header className={styles.heading}>
        <h2 id="rating-title">Командный зачёт</h2>
        {ranking && <>
          <div className={styles.season}>
            <Link href={ratingUrl(city, previousSeason(ranking.startsOn))} aria-label="Предыдущий сезон"><Icon name="back" /></Link>
            <p>{ranking.seasonLabel}</p>
            {ranking.endsOn <= currentDay && <Link href={ratingUrl(city, ranking.endsOn)} aria-label="Следующий сезон"><Icon name="arrow" /></Link>}
          </div>
          <nav className={styles.cities} aria-label="Город рейтинга">
            <Link href={ratingUrl(null, requestedSeason)} aria-current={city === null ? "page" : undefined}>Общий</Link>
            {ranking.cities.map(item => <Link key={item.slug} href={ratingUrl(item.slug, requestedSeason)}
              aria-current={city === item.slug ? "page" : undefined}>{item.name}</Link>)}
          </nav>
        </>}
      </header>
      <div className={styles.standings}>
        {error || !ranking ? <p className={styles.empty} role="alert">Не удалось загрузить рейтинг.</p>
          : <table aria-labelledby="rating-title">
            <thead><tr><th scope="col">Место</th><th scope="col">Команда</th><th scope="col">Очки</th></tr></thead>
            <tbody>{ranking.standings.length > 0 ? ranking.standings.map(({ place, team, points }, index) => (
              <tr className={styles.ranked} key={`${place}/${team}/${index}`} data-leading={place === 1}>
                <td>{place}</td><th scope="row">{team}</th><td>{numeric.format(points)}</td>
              </tr>
            )) : <tr><td colSpan={3}>
              <div className={styles.empty}>
                <Icon name="rating" />
                <p>За этот сезон ещё нет утверждённых зачётных игр.</p>
                <Link className="button secondary" href="/games">К афише<Icon name="arrow" /></Link>
              </div>
            </td></tr>}</tbody>
          </table>}
      </div>
    </section>
    <DemoRunSummary hideBeforeStart />
  </main>;
}
