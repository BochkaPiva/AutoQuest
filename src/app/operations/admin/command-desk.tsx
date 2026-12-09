import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronRight, Flag, Inbox, MapPin, ShieldCheck } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { PlayerMark } from "@/components/player-mark";
import { avatarUrl } from "@/lib/player-card";
import { teamPictureUrl } from "@/lib/team-moderation";
import { controlUrl, type ControlSection } from "./control-shell";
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

export function OverviewPanel({ overview, city, reviews, reviewCount, launches }: {
  overview: Overview; city?: ControlCity; reviews: ControlRow[]; reviewCount: number; launches: ControlRow[];
}) {
  const data = city ?? overview;
  const filter = { city: city?.slug };
  const metrics = [
    { section: "players", value: data.players, label: "Игроки", hint: city?.name ?? "Все города" },
    { section: "teams", value: data.teams, label: "Экипажи", hint: "Действующие" },
    { section: "games", value: data.games, label: "Опубликованные игры", hint: city?.name ?? "Все города" },
    { section: "requests", value: data.requests, label: "Заявки экипажей", hint: data.requests ? "Требуют решения" : "Нет ожидающих" },
  ] as const;
  return <>
    <div className="control-metrics">{metrics.map(({ section, value, label, hint }) =>
      <Link key={section} href={controlUrl(section, { ...filter, state: section === "games" ? "published" : undefined })}>
        <span>{label}<ArrowRight /></span><strong>{value}</strong><small>{hint}</small>
      </Link>)}</div>
    <section className="control-attention"><h2>Требуют внимания</h2>
      {reviewCount || data.requests ? <div className="control-event-list">
        {reviewCount > 0 && <Link href={controlUrl("game_review", filter)}><ShieldCheck /><span><strong>Модерация игр</strong><small>Маршруты на проверке</small></span><span>{reviewCount}<ChevronRight /></span></Link>}
        {data.requests > 0 && <Link href={controlUrl("requests", filter)}><Inbox /><span><strong>Заявки экипажей</strong><small>Нужны решения</small></span><span>{data.requests}<ChevronRight /></span></Link>}
      </div> : <div className="control-note"><strong>Всё спокойно</strong><small>Нет заявок и маршрутов на проверке.</small></div>}
    </section>
    <section className="control-overview-cities"><div className="control-section-head"><h2><span className="control-desktop">Статистика по городам</span><span className="control-mobile">Города</span></h2>
      <Link href={controlUrl("cities")}><span className="control-desktop">Города и роли</span><span className="control-mobile">Все {overview.cities.length}</span><ArrowRight /></Link>
    </div><CityTable cities={city ? [city] : overview.cities} /></section>
    <div className="control-overview-bottom">
      <section className="control-overview-review"><div className="control-section-head"><h2>На модерации{reviewCount > 0 && ` · ${reviewCount}`}</h2>
        {reviewCount > 0 && <Link href={controlUrl("game_review", filter)}>Все<ArrowRight /></Link>}</div>
        {reviews.length ? <div className="control-event-list">{reviews.map(row => <Link key={row.id} href={controlUrl("game_review", { ...filter, item: row.id })}>
          <span className="control-inline-mark"><Flag /></span><span><strong>{row.name}</strong><small>{together(row.city, handle(row.nickname))}</small></span>
          <span><StatusLabel state="pending" label={`v${row.reviewVersion}`} /><ChevronRight /></span>
        </Link>)}</div> : <EmptyState>Нет маршрутов на проверке.</EmptyState>}
      </section>
      <section className="control-overview-launch"><div className="control-section-head"><h2><span className="control-desktop">Ближайшие запуски</span><span className="control-mobile">Ближайший запуск</span></h2>
        {launches.length > 0 && <Link href={controlUrl("games", { ...filter, state: "published" })}>Все<ArrowRight /></Link>}</div>
        {launches.length ? <div className="control-event-list">{launches.map(row => {
          const date = when(row.startsAt, row.zone, "date").split(" ");
          return <Link key={row.id} href={controlUrl("games", { ...filter, item: row.id })}>
            <time className="control-launch-date" dateTime={row.startsAt ?? undefined}><strong>{date[0]}</strong><small>{date.slice(1).join(" ")}</small></time>
            <span><strong>{row.name}</strong><small>{together(row.city, when(row.startsAt, row.zone, "time"), handle(row.nickname) ?? "Диспетчер не назначен")}</small></span><ChevronRight />
          </Link>;
        })}</div> : <EmptyState>Нет запланированных игр.</EmptyState>}
      </section>
    </div>
  </>;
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
  if (!data.rows.length) return <EmptyState>{Object.values(fields).some(Boolean) ? "По этим фильтрам записей нет." : "Записей пока нет."}</EmptyState>;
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
              {section === "games" && <small className="control-mobile">{gameType(row)} · {row.entries ?? 0} заявок</small>}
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
