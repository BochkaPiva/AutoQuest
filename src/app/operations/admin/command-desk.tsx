import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Building2, CalendarDays, Check, ChevronRight, Flag, Inbox, MapPin, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { PlayerMark } from "@/components/player-mark";
import { avatarUrl } from "@/lib/player-card";
import { teamPictureUrl } from "@/lib/team-moderation";
import { controlPages, controlUrl, type ControlSection } from "./control-shell";
import { countLabel } from "@/lib/count-label";
import { eventTitle, handle, journalDate, journalZone, statusLabels, together, when, type Catalog, type ControlCity, type ControlRow, type Overview } from "./control-data";

export function StatusLabel({ state, label }: { state?: string | null; label?: string }) {
  if (!state && !label) return null;
  return <span className="control-status" data-state={state ?? "neutral"}>{label ?? (state && statusLabels[state]) ?? "—"}</span>;
}

export function EntityMark({ row, section, large = false }: { row: ControlRow; section: ControlSection; large?: boolean }) {
  const size = large ? 64 : 34;
  const url = section === "players" && row.nickname && row.avatarVersion
    ? avatarUrl({ nickname: row.nickname, avatarVersion: row.avatarVersion })
    : row.hasPicture && (section === "teams" || section === "requests" && row.status === "pending")
      ? teamPictureUrl(row.id, section === "requests") : null;
  return <span className="control-mark" data-large={large}>
    {url ? <Image src={url} alt="" width={size} height={size} unoptimized /> : <PlayerMark nickname={section === "players" ? row.name || row.nickname || null : row.name} />}
  </span>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="control-empty">{children}</p>;
}

export function CityTable({ cities, selected, fields }: { cities: ControlCity[]; selected?: string; fields?: Record<string, string | undefined> }) {
  if (!cities.length) return <div className="control-empty-cities"><MapPin /><strong>Города ещё не добавлены</strong><p>Назначения и статистика появятся после настройки городов.</p></div>;
  return <div className="control-city-list"><table className="control-table control-city-table" role="table">
    <thead><tr>{["Город", "Игроки", "Экипажи", "Игры", "Заявки", "Комендант", ""].map((label, index) => <th scope="col" key={index}>{label}</th>)}</tr></thead>
    <tbody>{cities.map(city => {
      const href = controlUrl("cities", { ...fields, city: city.slug });
      return <tr key={city.slug} role="row" data-selected={selected === city.slug}>
        <th scope="row" role="rowheader"><Link href={href} scroll={false} aria-current={selected === city.slug ? "true" : undefined}>{city.name}<ChevronRight aria-hidden="true" /></Link></th>
        {([['players', 'Игроки'], ['teams', 'Экипажи'], ['games', 'Игры'], ['requests', 'Заявки']] as const).map(([key, label]) =>
          <td key={key} role="cell"><Link href={controlUrl(key, { city: city.slug, ...(key === "games" ? { state: "published" } : {}) })}
            aria-label={`${city.name} · ${label.toLowerCase()} · ${city[key]}`}><strong>{city[key]}</strong><small>{label}</small></Link></td>)}
        <td role="cell" className="control-city-commander">{city.admin ? <><span>Комендант: </span>{handle(city.admin)}</> : <span className="control-muted">Не назначен</span>}</td>
        <td className="control-city-chevron"><ChevronRight aria-hidden="true" /></td>
      </tr>;
    })}</tbody>
  </table></div>;
}

export function OverviewPanel({ overview, city, reviewCount, launches, cityFilter }: {
  overview: Overview; city?: ControlCity; reviewCount: number; launches: ControlRow[]; cityFilter: ReactNode;
}) {
  const data = city ?? overview;
  const filter = { city: city?.slug };
  const metrics = [
    { section: "players", value: data.players, label: "Игроки", icon: UserRound },
    { section: "teams", value: data.teams, label: "Экипажи", icon: UsersRound },
    { section: "games", value: data.games, label: "Опубликованные игры", icon: Flag },
    { section: "requests", value: data.requests, label: "Заявки экипажей", icon: Inbox },
  ] as const;
  const queueUrl = controlUrl(reviewCount && !data.requests ? "game_review" : "requests", filter);
  const launch = launches[0];
  return <div className="command-overview-sections">
    <section>
      <div className="control-section-head"><h2>Очередь задач</h2><Link href={queueUrl}>Открыть <ArrowRight /></Link></div>
      <div className="command-cards" data-empty={!reviewCount && !data.requests}>
        {reviewCount > 0 && <Link className="command-card-row" href={controlUrl("game_review", filter)}><ShieldCheck />
          <span><strong>Маршруты на проверке</strong><small>Модерация игр</small></span><b>{reviewCount}</b><ChevronRight /></Link>}
        {data.requests > 0 && <Link className="command-card-row" href={controlUrl("requests", filter)}><Inbox />
          <span><strong>Заявки экипажей</strong><small>Ожидают решения</small></span><b>{data.requests}</b><ChevronRight /></Link>}
        {!reviewCount && !data.requests && <Link className="command-card-row" href={queueUrl}>
          <span className="command-clear-icon"><Check /></span><span><strong>Всё спокойно</strong><small>Нет заявок и маршрутов на проверке</small></span><ChevronRight />
        </Link>}
      </div>
    </section>
    <section>
      <div className="control-section-head"><h2>Платформа</h2>{cityFilter}</div>
      <div className="command-metrics">{metrics.map(({ section, value, label, icon: Icon }) =>
        <Link key={section} href={controlUrl(section, { ...filter, state: section === "games" ? "published" : undefined })}>
          <span><Icon />{section === "games" ? <><span className="control-desktop">{label}</span>
            <span className="control-mobile" aria-hidden="true">Опублик. игры</span>
            <span className="sr-only control-mobile">{label}</span></> : label}<ChevronRight /></span><strong>{value}</strong>
        </Link>)}</div>
    </section>
    <div className="command-overview-bottom">
      <section>
        <div className="control-section-head"><h2>Ближайший запуск</h2>
          {launches.length > 1 && <Link href={controlUrl("games", { ...filter, state: "published" })}>Все <ArrowRight /></Link>}
        </div>
        <div className="command-cards">{launch ? <Link className="command-card-row" href={controlUrl("games", { ...filter, item: launch.id })}>
          <CalendarDays /><span><strong>{launch.name}</strong><small>{together(launch.city, when(launch.startsAt, launch.zone))}</small></span><ChevronRight />
        </Link> : <div className="command-card-row"><CalendarDays /><span><strong>Нет запланированных игр</strong><small>Новые запуски появятся здесь</small></span></div>}</div>
      </section>
      <section>
        <div className="control-section-head"><h2>Города</h2><Link href={controlUrl("cities")}>Все {overview.cities.length} <ArrowRight /></Link></div>
        <div className="command-cards">
          {(city ? [city] : overview.cities.slice(0, 4)).map(entry => <Link className="command-card-row" key={entry.slug}
            href={controlUrl("cities", { city: entry.slug })}><Building2 /><span><strong>{entry.name}</strong>
              <small>{entry.admin ? handle(entry.admin) : "Комендант не назначен"}</small></span><small>{countLabel(entry.players, "игрок", "игрока", "игроков")}</small><ChevronRight /></Link>)}
          {!overview.cities.length && <div className="command-card-row"><Building2 /><span>Города ещё не добавлены</span></div>}
        </div>
      </section>
    </div>
  </div>;
}

const columns = {
  players: ["Игрок", "Город", "Экипаж", "Доступ"], teams: ["Экипаж", "Город", "Капитан", "Состав"],
  requests: ["Экипаж", "Город", "Автор", "Дата", "Статус"], games: ["Игра", "Старт", "Статус", "Заявки"],
  game_review: ["Маршрут", "Версия"], history: ["Время", "Действие", "Кто / объект / город", "Причина"],
};
export type CatalogSection = keyof typeof columns;

export const gameType = (row: ControlRow) => row.kind === "ranked" ? "Зачётная" : "Тестовая";

function catalogCells(row: ControlRow, section: CatalogSection): ReactNode[] {
  if (section === "players") return [row.city ?? "—", row.team ?? "—", <StatusLabel state={row.status} key="status" />];
  if (section === "teams") return [row.city ?? "—", handle(row.nickname) ?? "—", <span key="members">{row.members}<span className="control-mobile"> чел.</span></span>];
  if (section === "requests") return [row.city, handle(row.nickname), when(row.createdAt, row.zone),
    <StatusLabel key="status" state={row.status} label={row.status === "pending" ? "На рассмотрении" : undefined} />];
  if (section === "games") return [when(row.startsAt, row.zone), <StatusLabel state={row.status} key="status" />, row.entries ?? 0];
  if (section === "game_review") return [<StatusLabel key="rev" state={row.status} label={row.status === "pending" ? `v${row.reviewVersion}` : undefined} />];
  return [eventTitle(row), together(handle(row.nickname), row.name, row.gameName, row.city),
    row.reason ?? (row.reviewVersion ? `Версия ${row.reviewVersion}` : "—")];
}

export function CatalogList({ section, data, selected, fields, page, size }: {
  section: CatalogSection; data: Catalog; selected?: string; fields: Record<string, string | undefined>; page: number; size: number;
}) {
  if (!data.rows.length) {
    const filtered = Object.entries(fields).some(([key, value]) => key !== "tab" && value);
    const Icon = controlPages[section].icon;
    const empty = {
      games: "Игр пока нет", history: "В журнале пока нет записей", teams: "Экипажей пока нет", players: "Игроков пока нет",
      requests: fields.tab ? "Рассмотренных заявок пока нет" : "Нет заявок на рассмотрении",
      game_review: fields.tab ? "Рассмотренных маршрутов пока нет" : "Нет маршрутов на проверке",
    };
    return <div className="control-empty-cities"><Icon aria-hidden="true" />
      <strong>{page > 1 ? "На этой странице нет записей" : filtered ? "По этим фильтрам записей нет." : empty[section]}</strong>
      {(page > 1 || filtered) && <a className="control-button" href={controlUrl(section, page > 1 ? fields : { tab: fields.tab })}>
        {page > 1 ? "На первую страницу" : "Сбросить фильтры"}</a>}
    </div>;
  }
  const pages = Math.ceil(data.total / size);
  return <><table className="control-table control-catalog-table" data-section={section} role="table">
    <thead><tr>{columns[section].map(label => <th scope="col" key={label}>{label}</th>)}<th scope="col"><span className="sr-only">Открыть</span></th></tr></thead>
    <tbody>{data.rows.map((row, index) => {
      const main = section === "players" ? handle(row.nickname) ?? row.name : row.name;
      const meta = section === "players" ? row.name : section === "games" ? together(row.city, gameType(row)) : together(row.city, handle(row.nickname));
      const mobileMeta = section === "players" ? together(row.name, row.city) : section === "games" ? together(row.city, when(row.startsAt, row.zone)) : meta;
      const href = controlUrl(section, { ...fields, page: page > 1 ? String(page) : undefined, item: row.id });
      const day = section === "history" ? journalDate(row.createdAt) : undefined;
      const startsDay = day && (index === 0 || day !== journalDate(data.rows[index - 1].createdAt));
      return <Fragment key={row.id}>
        {startsDay && <tr className="control-journal-day" role="row"><th colSpan={columns[section].length + 1} role="cell">{day}</th></tr>}
        <tr role="row" data-selected={selected === row.id}>
        <th scope="row" role="rowheader"><Link href={href} scroll={false} prefetch={section === "game_review" ? false : undefined}
          aria-current={selected === row.id ? "true" : undefined} className="control-row-link">
          {section === "history" ? <time dateTime={row.createdAt ?? undefined} aria-label={`${eventTitle(row)} · ${when(row.createdAt, journalZone, "time")}`}>
            {when(row.createdAt, journalZone, "time")}</time> : <>
            {section === "game_review" ? <span className="control-inline-mark">{String(index + 1 + (page - 1) * size).padStart(2, "0")}</span>
              : section !== "games" && <EntityMark row={row} section={section} />}
            <span><strong>{main}</strong>{(section === "players" || section === "games" || section === "game_review") && <small className="control-desktop">{meta}</small>}
              <small className="control-mobile">{mobileMeta}</small>
              {section === "games" && <small className="control-mobile">{gameType(row)} · {countLabel(row.entries ?? 0, "заявка", "заявки", "заявок")}</small>}
            </span></>}
        </Link></th>
        {catalogCells(row, section).map((cell, index) => <td role="cell" key={index} data-cell={index}>{cell}</td>)}
        <td className="control-table-chevron"><ChevronRight aria-hidden="true" /></td>
      </tr></Fragment>;
    })}</tbody>
  </table>
    <nav className="control-pagination" aria-label="Страницы каталога"><span>{(page - 1) * size + 1}–{Math.min(data.total, page * size)} из {data.total}</span>
      <div>{page > 1 && <Link href={controlUrl(section, { ...fields, page: String(page - 1) })} aria-label="Предыдущая страница">‹</Link>}
        <span aria-current="page">{page}</span>
        {page < pages && <Link href={controlUrl(section, { ...fields, page: String(page + 1) })} aria-label="Следующая страница">›</Link>}</div>
    </nav>
  </>;
}
