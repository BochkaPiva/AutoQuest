import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { redirect } from "next/navigation";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { previousSeason, seasonLabel, type SeasonRanking } from "@/lib/game-results";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { teamPictureUrl } from "@/lib/team-moderation";
import { OwnStandingJump, RatingControls } from "./rating-controls";
import { SeasonPicker } from "./season-picker";
import styles from "./rating.module.css";

export const metadata: Metadata = { title: "Рейтинг" };
export const dynamic = "force-dynamic";
const numeric = new Intl.NumberFormat("ru");
const crewPlural = new Intl.PluralRules("ru");
const crewForms = { one: "экипаж", few: "экипажа", many: "экипажей", other: "экипажа" } as const;

function ratingUrl(city: string | null, season: string | null) {
  const query = new URLSearchParams();
  if (city) query.set("city", city);
  if (season) query.set("season", season);
  return query.size ? `/rating?${query}` : "/rating";
}

export default async function RatingPage({ searchParams }: { searchParams: Promise<{ city?: string; season?: string }> }) {
  const [{ supabase, profile }, query] = await Promise.all([requirePlayer("/rating"), searchParams]);
  const city = typeof query.city === "string" && /^[a-z0-9-]{1,63}$/.test(query.city) ? query.city : null;
  const requestedSeason = typeof query.season === "string" && /^20\d\d-(03|06|09|12)-01$/.test(query.season) ? query.season : null;
  const { data, error } = await supabase.rpc("season_team_ranking", { city, season_start: requestedSeason });
  const ranking = data as SeasonRanking | null;
  if (ranking && city && !ranking.cities.some(item => item.slug === city)) redirect(ratingUrl(null, requestedSeason));
  const currentDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Omsk", dateStyle: "short" }).format(new Date());
  const month = Number(currentDay.slice(5, 7));
  const currentSeason = month < 3 ? `${Number(currentDay.slice(0, 4)) - 1}-12-01`
    : `${currentDay.slice(0, 4)}-${String(Math.floor(month / 3) * 3).padStart(2, "0")}-01`;
  const seasons = ranking
    ? [...new Set([currentSeason, ranking.startsOn, previousSeason(ranking.startsOn),
      ...(ranking.endsOn <= currentDay ? [ranking.endsOn] : []), ...(ranking.seasons ?? [])])].sort().reverse().map(date => ({
      date, label: seasonLabel(date), href: ratingUrl(city, date === currentSeason ? null : date),
    }))
    : [];
  const cities = [
    { value: "", label: "Общий зачёт", href: ratingUrl(null, requestedSeason) },
    ...(ranking?.cities.map(({ slug, name }) => ({
      value: slug, label: name, href: ratingUrl(slug, requestedSeason), home: profile?.home_city === slug,
    })) ?? []),
  ];
  const total = ranking?.total ?? ranking?.standings.length ?? 0;
  const own = ranking?.own;
  const ownIsListed = own && ranking?.standings.some(item => item.teamId === own.teamId);

  return <main className={`frame inner ${styles.rating}`} id="main">
    <header className={styles.title}>
      <h1>Рейтинг</h1>
      {ranking && <SeasonPicker picked={ranking.startsOn} label={ranking.seasonLabel} seasons={seasons} />}
    </header>
    {ranking && <RatingControls city={city ?? ""} cities={cities} />}
    {own && <section className={styles.own} aria-label="Позиция твоего экипажа">
      <div className={styles.ownName}><span>Твой экипаж</span><strong>{own.team}</strong></div>
      <dl className={styles.ownStats}>
        <div><dt>Место</dt><dd>{numeric.format(own.place)} <small>из {numeric.format(total)}</small></dd></div>
        <div><dt>Очки</dt><dd>{numeric.format(own.points)}</dd></div>
      </dl>
      {ownIsListed && <OwnStandingJump />}
    </section>}
    <section className={styles.board} aria-labelledby="rating-title">
      <header className={styles.heading}>
        <h2 id="rating-title">Командный зачёт</h2>
        {Boolean(total) && <span>{numeric.format(total)} {crewForms[crewPlural.select(total) as keyof typeof crewForms] ?? crewForms.other}</span>}
      </header>
      {error || !ranking ? <div className={styles.error}>
        <p role="alert">Не удалось загрузить рейтинг</p>
        <a className="button secondary" href={ratingUrl(city, requestedSeason)}>Повторить</a>
      </div> : ranking.standings.length ? <>
        <table className={styles.standings} aria-labelledby="rating-title">
          <colgroup><col className={styles.placeCol} /><col /><col className={styles.pointsCol} /></colgroup>
          <thead><tr><th scope="col">№</th><th scope="col">Экипаж</th><th scope="col">Очки</th></tr></thead>
          <tbody>{ranking.standings.map(({ place, team, points, motto, teamId, hasPicture }, index) => {
            const isOwn = own && teamId === own.teamId;
            return <tr key={teamId ?? `${place}/${team}/${index}`} data-leading={place === 1} data-own={isOwn || undefined}
              id={isOwn ? "crew-position" : undefined} tabIndex={isOwn ? -1 : undefined}>
              <td className={styles.place}>{numeric.format(place)}</td>
              <th scope="row">
                <div className={styles.identity}>
                  <span className={styles.crest} aria-hidden="true">{hasPicture && teamId
                    ? <Image src={teamPictureUrl(teamId)} alt="" width={40} height={40} unoptimized />
                    : team.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span>
                  <span><strong>{team}</strong>{isOwn ? <small>Твой экипаж</small> : motto && <small>{motto}</small>}</span>
                </div>
              </th>
              <td className={styles.points}>{numeric.format(points)}</td>
            </tr>;
          })}</tbody>
        </table>
        {total > ranking.standings.length && <p className={styles.tableNote}>Первые {numeric.format(ranking.standings.length)} экипажей</p>}
      </> : <div className={styles.empty}>
        <div>
          <h3>Пока нет результатов</h3>
          <p>Рейтинг появится после утверждения итогов зачётных игр.</p>
          <Link className="button secondary" href={city ? `/games?city=${city}` : "/games"}>К афише<ArrowRight aria-hidden="true" /></Link>
        </div>
      </div>}
    </section>
    <DemoRunSummary hideBeforeStart />
  </main>;
}
