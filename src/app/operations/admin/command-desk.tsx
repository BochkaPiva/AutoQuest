import { randomUUID } from "node:crypto";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Flag, MapPin, Search, ShieldCheck, UsersRound } from "lucide-react";
import { PlayerMark } from "@/components/player-mark";
import { teamPictureUrl } from "@/lib/team-moderation";
import { ModerationForm } from "./moderation-form";
import "./command-desk.css";

const root = "/operations/admin";
export const commandSections = {
  overview: "Обзор", cities: "Города и роли", players: "Игроки", requests: "Заявки экипажей", teams: "Экипажи",
  games: "Игры", game_review: "Модерация игр", history: "Журнал",
} as const;
export type CommandSection = keyof typeof commandSections;
export type CommandOverview = { players: number; teams: number; games: number; requests: number; cities: {
  slug: string; name: string; admin: string | null; players: number; teams: number; games: number; requests: number;
}[] };
type Common = { id: string; city: string | null };
export type CommandRows = {
  players: (Common & { nickname: string; name: string | null; team: string | null; restriction: string | null; owner: boolean; commands: string[] })[];
  requests: (Common & { name: string; motto: string | null; nickname: string; status: string; reason: string | null; createdAt: string; hasPicture: boolean })[];
  teams: (Common & { name: string; motto: string | null; nickname: string | null; members: number; hasPicture: boolean })[];
  games: (Common & { name: string; ranked: boolean; status: string; startsAt: string | null; entries: number })[];
  game_review: (Common & { name: string; nickname: string; createdAt: string; reviewVersion: number })[];
  history: { id: string; name: string; action: string; reason: string | null; nickname: string | null; createdAt: string }[];
};

const displayState: Record<string, string> = {
  pending: "На модерации", approved: "Одобрена", rejected: "Отклонена", draft: "Черновик",
  published: "Опубликована", hidden: "Скрыта", archived: "В архиве",
  restrict_player: "Доступ ограничен", restore_player: "Доступ восстановлен",
  archive_game: "Игра в архиве", archive_draft: "Черновик в архиве",
  game_approved: "Игра опубликована", game_changes_requested: "Игра возвращена автору", grant_one_game: "Выдан допуск на одну игру",
};
const formatNumber = new Intl.NumberFormat("ru");
const formatDate = new Intl.DateTimeFormat("ru", { dateStyle: "medium", timeZone: "UTC" });

function commandUrl(section: CommandSection, fields?: Record<string, string | undefined>) {
  const query = new URLSearchParams({ section });
  for (const [key, value] of Object.entries(fields ?? {})) {
    if (value) query.set(key, value);
  }
  return `${root}?${query}`;
}

export function CommandTabs({ current }: { current: CommandSection }) {
  return <nav className="command-tabs" aria-label="Разделы Командования">
    {(Object.keys(commandSections) as CommandSection[]).map(section => <Link key={section}
      href={commandUrl(section)} aria-current={current === section ? "page" : undefined}>{commandSections[section]}</Link>)}
  </nav>;
}

export function Overview({ overview }: { overview: CommandOverview }) {
  const tiles = [
    { section: "players", value: overview.players, label: "Игроки", Icon: UsersRound },
    { section: "teams", value: overview.teams, label: "Экипажи", Icon: ShieldCheck },
    { section: "games", value: overview.games, label: "Опубликованные игры", Icon: Flag },
    { section: "requests", value: overview.requests, label: "Заявки в очереди", Icon: MapPin },
  ] as const;
  return <div className="command-body">
    <div className="command-metrics">{tiles.map(({ section, value, label, Icon }) =>
      <Link key={section} href={commandUrl(section)}><span><Icon />{label}</span>
        <strong>{formatNumber.format(value)}</strong><ArrowRight className="command-arrow" aria-hidden="true" /></Link>)}</div>
    <section className="command-cities">
      <h2>По городам</h2>
      <div className="command-table-scroll" tabIndex={0} role="region" aria-label="Статистика по городам">
        <table className="command-table"><thead><tr><th>Город</th><th>Игроки</th><th>Экипажи</th><th>Игры</th><th>Заявки</th><th>Комендант</th></tr></thead>
          <tbody>{overview.cities.map(city => <tr key={city.slug}>
            <th scope="row"><Link href={commandUrl("cities", { city: city.slug })}>{city.name}</Link></th>
            <td><Link href={commandUrl("players", { city: city.slug })}>{city.players}</Link></td>
            <td><Link href={commandUrl("teams", { city: city.slug })}>{city.teams}</Link></td>
            <td><Link href={commandUrl("games", { city: city.slug })}>{city.games}</Link></td>
            <td><Link href={commandUrl("requests", { city: city.slug })}>{city.requests}</Link></td>
            <td>{city.admin ? `@${city.admin}` : "Не назначен"}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  </div>;
}

function CrewMark({ row, application }: { row: { id: string; hasPicture: boolean; name: string }; application?: boolean }) {
  return row.hasPicture ? <Image className="command-mark" src={teamPictureUrl(row.id, application)} alt="" width={44} height={44}
    unoptimized /> : <PlayerMark nickname={row.name} />;
}

export function Directory({ section, rows, cities, city, search, page }: {
  section: keyof CommandRows; rows: CommandRows[keyof CommandRows]; cities: { slug: string; name: string }[];
  city?: string; search: string; page: number;
}) {
  const destination = commandUrl(section, { city, q: search, page: page > 1 ? String(page) : undefined });
  const next = rows.length > 30;
  const data = rows.slice(0, 30);
  return <section className="command-body" aria-label={commandSections[section]}>
    <form className="command-filter" action={root}>
      <input type="hidden" name="section" value={section} />
      <label><span>Поиск</span><input className="field" name="q" type="search" defaultValue={search} maxLength={120} /></label>
      {section !== "history" && <label><span>Город</span><select className="field" name="city" defaultValue={city ?? ""}>
        <option value="">Все города</option>
        {cities.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}
      </select></label>}
      <button className="button secondary"><Search aria-hidden="true" />Найти</button>
    </form>
    {data.length === 0 && <p className="command-empty">{section === "requests" && !search ? "Заявок пока нет." : "Записей нет."}</p>}
    <ul className="command-list">{data.map(row => {
      if ("owner" in row) return <li key={row.id}><div className="command-row">
        <PlayerMark nickname={row.nickname} /><div><Link className="command-name" href={`/players/${row.nickname}`}>@{row.nickname}</Link>
          <small>{[row.name, row.city, row.team].filter(Boolean).join(" · ")}</small>
          {!!row.commands.length && <small>Комендант · {row.commands.join(", ")}</small>}
          {row.restriction && <small>Доступ ограничен. {row.restriction}</small>}</div>
        {row.owner ? <span className="command-state">Командование</span> : <ModerationForm request={randomUUID()} target={row.id}
          action={row.restriction ? "restore_player" : "restrict_player"} label={row.restriction ? "Восстановить доступ" : "Ограничить доступ"}
          destination={destination} reason />}
      </div></li>;
      if ("action" in row) return <li key={row.id}><div className="command-row">
        <ShieldCheck aria-hidden="true" /><div><strong>{row.name}</strong><small>{displayState[row.action] ?? row.action}
          {row.nickname ? ` · @${row.nickname}` : ""}</small>{row.reason && <small>{row.reason}</small>}</div>
        <time dateTime={row.createdAt}>{formatDate.format(new Date(row.createdAt))}</time>
      </div></li>;
      if ("entries" in row) return <li key={row.id}><div className="command-row">
        <Flag aria-hidden="true" /><div>{row.status === "published" ? <Link className="command-name" href={`/games/${row.id}`}>{row.name}</Link>
          : <strong>{row.name}</strong>}<small>{[row.city, displayState[row.status],
            row.startsAt && formatDate.format(new Date(row.startsAt)), row.ranked && "Зачётная",
            row.entries > 0 && `Заявок: ${row.entries}`].filter(Boolean).join(" · ")}</small></div>
        {(row.status === "draft" || row.status === "published" && !row.ranked && !row.entries) && <ModerationForm
          request={randomUUID()} target={row.id} action={row.status === "draft" ? "archive_draft" : "archive_game"}
          label="В архив" destination={destination} reason />}
      </div></li>;
      if ("members" in row) return <li key={row.id}><div className="command-row">
        <CrewMark row={row} /><div><strong>{row.name}</strong><small>{[row.city, row.nickname && `@${row.nickname}`].filter(Boolean).join(" · ")}</small>
          {row.motto && <small>{row.motto}</small>}</div><span className="command-state">{row.members} в составе</span>
      </div></li>;
      if ("reviewVersion" in row) return <li key={row.id}><div className="command-row">
        <Flag aria-hidden="true" /><div><Link className="command-name" href={`/operations/builder/${row.id}`}>{row.name}</Link>
          <small>{row.city} · @{row.nickname}</small></div>
        <Link className="button secondary" href={`/operations/builder/${row.id}`}>Проверить</Link>
        <div className="command-review">
          <ModerationForm request={randomUUID()} target={row.id} reviewVersion={row.reviewVersion}
            action="approve_game" label="Одобрить и опубликовать" destination={destination} />
          <ModerationForm request={randomUUID()} target={row.id} reviewVersion={row.reviewVersion}
            action="revise_game" label="Вернуть на доработку" destination={destination} reason />
        </div></div></li>;
      return <li key={row.id}><div className="command-row">
        <CrewMark row={row} application /><div><strong>{row.name}</strong><small>@{row.nickname} · {row.city}</small>
          {row.motto && <small>{row.motto}</small>}{row.reason && <small>{row.reason}</small>}</div>
        <span className="command-state">{displayState[row.status]}</span>
        {row.status === "pending" && <div className="command-review">
          <ModerationForm request={randomUUID()} target={row.id} action="approve" label="Одобрить" destination={destination} />
          <ModerationForm request={randomUUID()} target={row.id} action="reject" label="Отклонить" destination={destination} reason />
        </div>}
      </div></li>;
    })}</ul>
    {(page > 1 || next) && <nav className="command-pagination" aria-label="Страницы">
      {page > 1 && <Link className="button secondary" href={commandUrl(section, { city, q: search, page: String(page - 1) })}>Назад</Link>}
      {next && <Link className="button secondary" href={commandUrl(section, { city, q: search, page: String(page + 1) })}>Дальше</Link>}
    </nav>}
  </section>;
}
