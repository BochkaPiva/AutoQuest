import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { redirect } from "next/navigation";
import { CatalogEmpty } from "@/components/catalog-empty";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { PlayerAvatar } from "@/components/player-card";
import { PlayerMark } from "@/components/player-mark";
import { previousSeason, seasonLabel, type PlayerSeasonRanking, type SeasonRanking } from "@/lib/game-results";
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
const playerForms = { one: "игрок", few: "игрока", many: "игроков", other: "игрока" } as const;

function ratingUrl(city: string | null, season: string | null, player: boolean) {
  const query = new URLSearchParams();
  if (city) query.set("city", city);
  if (season) query.set("season", season);
  if (player) query.set("tab", "players");
  return query.size ? `/rating?${query}` : "/rating";
}

export default async function RatingPage({ searchParams }: { searchParams: Promise<{ city?: string; season?: string; tab?: string }> }) {
  const [{ supabase, profile }, query] = await Promise.all([requirePlayer("/rating"), searchParams]);
  const city = typeof query.city === "string" && /^[a-z0-9-]{1,63}$/.test(query.city) ? query.city : null;
  const requestedSeason = typeof query.season === "string" && /^20\d\d-(03|06|09|12)-01$/.test(query.season) ? query.season : null;
  const player = query.tab === "players";
  const args = { city, season_start: requestedSeason };
  const { data, error } = await supabase.rpc(player ? "season_player_ranking" : "season_team_ranking", args);
  const ranking = data as SeasonRanking | PlayerSeasonRanking | null;
  if (ranking && city && !ranking.cities.some(item => item.slug === city)) redirect(ratingUrl(null, requestedSeason, player));
  const currentDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Omsk", dateStyle: "short" }).format(new Date());
  const month = Number(currentDay.slice(5, 7));
  const currentSeason = month < 3 ? `${Number(currentDay.slice(0, 4)) - 1}-12-01`
    : `${currentDay.slice(0, 4)}-${String(Math.floor(month / 3) * 3).padStart(2, "0")}-01`;
  const seasons = ranking
    ? [...new Set([currentSeason, ranking.startsOn, previousSeason(ranking.startsOn),
      ...(ranking.endsOn <= currentDay ? [ranking.endsOn] : []), ...(ranking.seasons ?? [])])].sort().reverse().map(date => ({
      date, label: seasonLabel(date), href: ratingUrl(city, date === currentSeason ? null : date, player),
    }))
    : [];
  const cities = [
    { value: "", label: "Общий зачёт", href: ratingUrl(null, requestedSeason, player) },
    ...(ranking?.cities.map(({ slug, name }) => ({
      value: slug, label: name, href: ratingUrl(slug, requestedSeason, player), home: profile?.home_city === slug,
    })) ?? []),
  ];
  const total = ranking?.total ?? ranking?.standings.length ?? 0;
  const own = ranking?.own;
  const ownKey = own && ("nickname" in own ? own.nickname : own.teamId);
  const ownLabel = own && ("nickname" in own ? `@${own.nickname}` : own.team);
  const positionId = player ? "player-position" : "crew-position";
  const ownIsListed = ownKey && ranking?.standings.some(item => ("nickname" in item ? item.nickname : item.teamId) === ownKey);
  const forms = player ? playerForms : crewForms;

  return <main className={`frame inner ${styles.rating}`} id="main">
    <header className={styles.title}>
      <h1>Рейтинг</h1>
      {ranking && <SeasonPicker picked={ranking.startsOn} label={seasonLabel(ranking.startsOn)} seasons={seasons} />}
    </header>
    <div className={styles.filters}>
      <nav className={`${styles.tabs} mz-choices`} aria-label="Зачёт">
        <Link href={ratingUrl(city, requestedSeason, false)} aria-current={!player ? "page" : undefined} scroll={false}>Экипажи</Link>
        <Link href={ratingUrl(city, requestedSeason, true)} aria-current={player ? "page" : undefined} scroll={false}>Игроки</Link>
      </nav>
      {ranking && <RatingControls city={city ?? ""} cities={cities} player={player} />}
    </div>
    {own && <section className={styles.own} aria-label={player ? "Твоя позиция" : "Позиция твоего экипажа"}>
      <div className={styles.ownName}><span>{player ? "Твоя позиция" : "Твой экипаж"}</span><strong>{ownLabel}</strong></div>
      <dl className={styles.ownStats}>
        <div><dt>Место</dt><dd>{numeric.format(own.place)} <small>из {numeric.format(total)}</small></dd></div>
        <div><dt>Очки</dt><dd>{numeric.format(own.points)}</dd></div>
      </dl>
      {ownIsListed && <OwnStandingJump id={positionId} />}
    </section>}
    <section className={styles.board} aria-labelledby="rating-title">
      <header className={styles.heading} hidden={!total && !error}>
        <h2 id="rating-title">{player ? "Личный зачёт" : "Командный зачёт"}</h2>
        {Boolean(total) && <span>{numeric.format(total)} {forms[crewPlural.select(total) as keyof typeof forms] ?? forms.other}</span>}
      </header>
      {error || !ranking ? <div className={styles.error}>
        <p role="alert">Не удалось загрузить рейтинг</p>
        <a className="button secondary" href={ratingUrl(city, requestedSeason, player)}>Повторить</a>
      </div> : ranking.standings.length ? <>
        <table className={styles.standings} aria-labelledby="rating-title">
          <colgroup><col className={styles.placeCol} /><col /><col className={styles.pointsCol} /></colgroup>
          <thead><tr><th scope="col">№</th><th scope="col">{player ? "Игрок" : "Экипаж"}</th><th scope="col">Очки</th></tr></thead>
          <tbody>{ranking.standings.map((item, index) => {
            const { place, points } = item;
            const key = "nickname" in item ? item.nickname : item.teamId;
            const isOwn = Boolean(ownKey && key === ownKey);
            return <tr key={key ?? `${place}/${index}`} data-leading={place === 1} data-own={isOwn || undefined}
              id={isOwn ? positionId : undefined} tabIndex={isOwn ? -1 : undefined}>
              <td className={styles.place}>{numeric.format(place)}</td>
              <th scope="row">
                {"nickname" in item ? <Link className={styles.identity} href={isOwn ? "/account" : `/players/${item.nickname}`}>
                  <span className={styles.crest}>{item.avatarVersion ? <PlayerAvatar player={item} size={40} /> : <PlayerMark nickname={item.nickname} />}</span>
                  <span><strong>@{item.nickname}</strong><small>Коды {numeric.format(item.codes)} · Загадки {numeric.format(item.riddles)}</small></span>
                </Link> : <div className={styles.identity}>
                  <span className={styles.crest} aria-hidden="true">{item.hasPicture && item.teamId
                    ? <Image src={teamPictureUrl(item.teamId)} alt="" width={40} height={40} unoptimized />
                    : item.team.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span>
                  <span><strong>{item.teamId ? <Link href={isOwn ? "/team" : `/team/${item.teamId}`}>{item.team}</Link> : item.team}</strong>{isOwn ? <small>Твой экипаж</small> : item.motto && <small>{item.motto}</small>}</span>
                </div>}
              </th>
              <td className={styles.points}>{numeric.format(points)}</td>
            </tr>;
          })}</tbody>
        </table>
        {total > ranking.standings.length && <p className={styles.tableNote}>Первые {numeric.format(ranking.standings.length)} {player ? "игроков" : "экипажей"}</p>}
      </> : <CatalogEmpty title="Пока нет результатов"
        note="Места появятся, когда организатор утвердит итоги зачётной игры.">
        <Link href={city ? `/games?city=${city}` : "/games"}>К афише<ArrowRight aria-hidden="true" /></Link>
      </CatalogEmpty>}
    </section>
    <DemoRunSummary hideBeforeStart />
  </main>;
}
