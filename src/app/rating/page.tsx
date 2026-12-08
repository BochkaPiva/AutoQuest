import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CalendarDays, ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { previousSeason, seasonLabel, type SeasonRanking } from "@/lib/game-results";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { SeasonPicker } from "./season-picker";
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
  const month = Number(currentDay.slice(5, 7));
  const currentSeason = month < 3 ? `${Number(currentDay.slice(0, 4)) - 1}-12-01`
    : `${currentDay.slice(0, 4)}-${String(Math.floor(month / 3) * 3).padStart(2, "0")}-01`;
  const seasons = ranking
    ? [...new Set([currentSeason, ranking.startsOn, ...(ranking.seasons ?? [])])].sort().reverse().map(date => ({
      date, label: seasonLabel(date), href: ratingUrl(city, date === currentSeason ? null : date),
    }))
    : [];
  const numeric = new Intl.NumberFormat("ru");
  return <main className={`frame inner ${styles.rating}`} id="main">
    <header className="section-heading"><h1>Рейтинг</h1></header>
    <section className={styles.board} aria-labelledby="rating-title">
      <header className={styles.heading}>
        <h2 id="rating-title">Командный зачёт</h2>
        {ranking && <>
          <div className={styles.season}>
            <Link href={ratingUrl(city, previousSeason(ranking.startsOn))} aria-label="Предыдущий сезон"><ChevronLeft aria-hidden="true" /></Link>
            <SeasonPicker picked={ranking.startsOn} label={ranking.seasonLabel} seasons={seasons} />
            {ranking.endsOn <= currentDay
              ? <Link href={ratingUrl(city, ranking.endsOn)} aria-label="Следующий сезон"><ChevronRight aria-hidden="true" /></Link>
              : <span className={styles.inactiveSeason} aria-hidden="true"><ChevronRight /></span>}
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
                <span className={styles.trophy}><Trophy aria-hidden="true" /></span>
                <strong>За этот сезон ещё нет утверждённых зачётных игр.</strong>
                <Link className="button secondary" href="/games">К афише<ArrowRight aria-hidden="true" /></Link>
              </div>
            </td></tr>}</tbody>
          </table>}
      </div>
      {ranking?.standings.length === 0 && !error && <aside className={styles.guide} aria-labelledby="rating-guide">
        <h2 id="rating-guide">Как попасть в зачёт</h2>
        <p><CalendarDays aria-hidden="true" />Запишитесь на зачётную игру в афише.</p>
        <p><BadgeCheck aria-hidden="true" />Сыграйте и дождитесь утверждения результатов.</p>
      </aside>}
    </section>
    <DemoRunSummary hideBeforeStart />
  </main>;
}
