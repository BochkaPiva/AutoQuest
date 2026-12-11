import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowRight, ChevronRight, Clock3, Eye, Flag, Inbox, LayoutGrid, LockKeyhole, MapPin, NotebookText, Shield, UserRound, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceLink } from "@/components/workspace-transition";
import { EntityMark, gameType, StatusLabel } from "./command-desk";
import { CopyHandle } from "./control-interactions";
import { CityDecision } from "./control-city-actions";
import { roleTerm } from "./role-fields";
import { controlUrl } from "./control-shell";
import { eventTitle, handle, journalDate, journalZone, together, when, type ControlDetail, type ControlRow, type Decision } from "./control-data";
import { ModerationForm } from "./moderation-form";

export function DetailLine({ icon: Icon, title, sub, children, href, workspace }: {
  icon?: typeof UserRound; title: string; sub?: string | null; children?: ReactNode; href?: string; workspace?: boolean;
}) {
  const contents = <>{Icon && <span className="control-line-icon"><Icon aria-hidden="true" /></span>}
    <span className="control-line-copy"><strong>{title}</strong>{sub && <small>{sub}</small>}</span>
    {children !== undefined && children !== null && <span className="control-line-value">{children}</span>}
    {href && <ChevronRight className="control-line-chevron" aria-hidden="true" />}</>;
  const RowLink = workspace ? WorkspaceLink : Link;
  return href ? <RowLink className="control-detail-line" href={href}>{contents}</RowLink> : <div className="control-detail-line">{contents}</div>;
}

export function Notice({ title, children, tone }: { title: string; children?: ReactNode; tone?: "success" | "danger" }) {
  return <div className="control-note" data-tone={tone}><strong>{title}</strong>{children && <small>{children}</small>}</div>;
}

function decisionLine(decision?: Decision, zone?: string) {
  return decision && together(decision.date ? when(decision.date, zone) : undefined, handle(decision.actor), decision.reason);
}

export function PlayerDetail({ row, detail, destination, cities, ownNickname }: {
  row: ControlRow; detail: ControlDetail; destination: string; cities: { slug: string; name: string }[]; ownNickname: string | null;
}) {
  const restricted = row.status === "restricted";
  const authors = detail.authors ?? [];
  const owner = detail.owner ?? row.owner;
  const homeCity = cities.find(city => city.name === row.city)?.slug;
  const scopes = [
    ...(detail.commands ?? []).map(city => ({ title: "Комендант", scope: city, value: undefined })),
    ...authors.map(author => ({ title: "Организатор", scope: author.name,
      value: author.remaining === null ? "Без лимита" : `Допусков: ${author.remaining}` })),
    ...((detail.operators ?? []) as { name: string; date: string; zone: string }[]).map(game => ({
      title: "Диспетчер", scope: together(game.name, when(game.date, game.zone, "date")), value: undefined,
    })),
  ];
  const person = row.nickname ? { player: row.nickname, name: row.name ?? row.nickname, destination } : null;
  return <>
    <header className="control-entity-head"><EntityMark row={row} section="players" large /><div>
      <div className="control-player-handle"><h2>{handle(row.nickname)}</h2>
        {row.nickname && <CopyHandle value={`@${row.nickname}`} />}</div>
      <div className="control-player-meta"><p>{together(row.name, row.city)}</p><StatusLabel state={row.status} /></div>
    </div></header>
    <section className="control-detail-group"><h3>Экипаж</h3><DetailLine icon={UsersRound} title={row.team ?? "Без экипажа"} sub={row.team ? detail.crewRole : undefined}
      href={row.teamId ? controlUrl("teams", { item: row.teamId }) : undefined} /></section>
    <section className="control-detail-group"><h3>Полномочия</h3>
      {owner && <div className="control-role-row">
        <DetailLine icon={Shield} title="Главный администратор" sub="Все города">{roleTerm(detail.ownerExpiresAt)}</DetailLine>
        {person && person.player !== ownNickname && <div className="control-role-actions">
          <CityDecision {...person} action="grant_owner" label="Изменить срок" title="Срок администратора"
            request={randomUUID()} expiresAt={detail.ownerExpiresAt} />
          <CityDecision {...person} action="revoke_owner" label="Отозвать права" request={randomUUID()} />
        </div>}
      </div>}
      {scopes.map(({ title, scope, value }, index) => <DetailLine key={index} icon={Shield} title={title} sub={scope}>{value}</DetailLine>)}
      {!owner && !scopes.length && <DetailLine icon={UserRound} title="Игрок" sub="Базовый доступ к платформе" />}
    </section>
    {person && (cities.length > 0 || !owner && person.player !== ownNickname) && <section className="control-detail-group">
      <h3>Назначить роль</h3>
      <div className="control-access-actions">
        {cities.length > 0 && <>
          <CityDecision {...person} action="grant_author" label="Назначить организатором" cities={cities} defaultCity={homeCity} request={randomUUID()} />
          <CityDecision {...person} action="invite" label="Назначить комендантом" cities={cities} defaultCity={homeCity} request={randomUUID()} />
        </>}
        {!owner && person.player !== ownNickname && <CityDecision {...person} action="grant_owner"
          label="Назначить главным админом" request={randomUUID()} />}
      </div>
    </section>}
    {!owner && <section className="control-detail-group"><h3>Доступ к платформе</h3>
      {restricted && <Notice title="Доступ ограничен" tone="danger">{decisionLine(detail.decision, row.zone) || row.restriction}</Notice>}
      {!restricted && detail.protectedPlayer ? <Notice title="Полномочия действуют">Сначала передай полномочия этого игрока.</Notice>
        : <div className="control-actions"><ModerationForm request={randomUUID()} target={row.id} reason destination={destination} danger={!restricted}
        action={restricted ? "restore_player" : "restrict_player"} label={restricted ? "Восстановить доступ" : "Ограничить доступ"}
        confirm={restricted ? "Восстановить" : "Ограничить"} context={together(handle(row.nickname), row.city)} /></div>}
    </section>}
  </>;
}

export function RequestDetail({ row, detail, destination }: { row: ControlRow; detail: ControlDetail; destination: string }) {
  return <>
    <header className="control-entity-head"><EntityMark row={row} section="requests" large /><div><h2>{row.name}</h2><p>{row.city}</p></div></header>
    <StatusLabel state={row.status} label={row.status === "pending" ? "На рассмотрении" : undefined} />
    {row.motto && <section><h3>Девиз</h3><p className="control-motto">{row.motto}</p></section>}
    <section><h3>Сведения</h3><DetailLine icon={UserRound} title="Автор заявки">{handle(row.nickname)}</DetailLine>
      <DetailLine icon={Clock3} title="Подана">{when(row.createdAt, row.zone)}</DetailLine><DetailLine icon={MapPin} title="Город">{row.city}</DetailLine>
    </section>
    {row.status === "pending" ? <>
      <Notice title="Перед одобрением">Проверь название, эмблему и девиз. После одобрения создаётся экипаж.</Notice>
      <div className="control-actions control-dock"><ModerationForm request={randomUUID()} target={row.id} action="reject" label="Отклонить"
        title="Отклонить заявку" destination={destination} context={together(row.name, row.city)} danger reason />
        <ModerationForm request={randomUUID()} target={row.id} action="approve" label="Одобрить" title="Одобрить заявку"
          destination={destination} context={`Будет создан экипаж «${row.name}» в городе ${row.city}.`}>
          <Notice title={`Автор · ${handle(row.nickname)}`}>Получит роль капитана нового экипажа.</Notice>
        </ModerationForm></div>
    </> : <section><h3>Решение</h3><Notice title={row.status === "approved" ? "Заявка одобрена" : "Заявка отклонена"}
      tone={row.status === "approved" ? "success" : "danger"}>{decisionLine(detail.decision, row.zone) || together(when(row.reviewedAt, row.zone), row.reason)}</Notice>
      {row.teamId && <Link className="control-button" href={controlUrl("teams", { item: row.teamId })}><ArrowRight />Открыть экипаж</Link>}
    </section>}
  </>;
}

export function CrewDetail({ row, detail }: { row: ControlRow; detail: ControlDetail }) {
  return <>
    <header className="control-entity-head"><EntityMark row={row} section="teams" large /><div><h2>{row.name}</h2><p>{row.city}</p></div></header>
    {row.motto && <p className="control-crew-motto">{row.motto}</p>}
    <section className="control-detail-group"><div className="control-section-head"><h3>Состав</h3>
      <small className="control-muted">{row.members ?? 0} в экипаже</small></div>{detail.roster?.length ? detail.roster.map(member => <DetailLine key={member.id} icon={UserRound}
      title={handle(member.nickname) ?? "Игрок"} sub={member.name} href={controlUrl("players", { item: member.id })}>
      {member.role === "Капитан" ? <StatusLabel label={member.role} state="captain" /> : member.role}</DetailLine>) : <p className="control-muted">Состав пока пуст.</p>}</section>
    <section className="control-detail-group"><h3>Заявки на вступление</h3>
      <DetailLine icon={Inbox} title="Ожидают решения экипажа">{detail.waiting ?? 0}</DetailLine></section>
    <section className="control-detail-group"><h3>История капитанов</h3>{detail.captains?.length ? detail.captains.map((captain, index) => <DetailLine key={index} icon={NotebookText}
      title={handle(captain.nickname) ?? "Игрок"} sub="Передача капитанства">{when(captain.date, row.zone, "date")}</DetailLine>)
      : <p className="control-muted">Нет записей о передаче капитанства.</p>}</section>
  </>;
}

export function GameDetail({ row, detail, ownNickname, destination }: { row: ControlRow; detail: ControlDetail; ownNickname: string | null; destination: string }) {
  const published = row.status === "published";
  const isDraft = row.status === "draft" || row.status === "changes_requested";
  const archive = isDraft || published && row.kind === "test" && !row.entries && !detail.runExists &&
    detail.phase !== "active" && detail.phase !== "paused";
  const builder = row.draftId ? (row.status === "pending" ? controlUrl("game_review", { item: row.draftId })
    : row.nickname === ownNickname && row.status !== "archived" ? `/operations/builder/${row.draftId}` : undefined) : undefined;
  const finished = detail.phase === "stopped" || detail.phase === "expired";
  return <>
    <header className="control-entity-head"><div><h2>{row.name}</h2><p>{together(row.city, gameType(row))}</p></div><StatusLabel state={row.status} /></header>
    <section><h3>Информация</h3><DetailLine icon={Clock3} title="Старт">{when(row.startsAt, row.zone)}</DetailLine>
      <DetailLine icon={Inbox} title="Заявки на участие">{String(row.entries ?? 0)}</DetailLine>
      <DetailLine icon={UserRound} title="Организатор">{handle(row.nickname) ?? "—"}</DetailLine>
      <DetailLine icon={UsersRound} title="Диспетчеры">{(detail.operators as string[] | undefined)?.map(handle).join(" · ") || "Не назначены"}</DetailLine></section>
    <section><h3>Рабочие экраны</h3>
      <DetailLine icon={Eye} title="Анонс" sub="Просмотр" href={published && row.gameId ? `/games/${row.gameId}` : undefined}>{published ? null : "Недоступен"}</DetailLine>
      <DetailLine icon={Flag} title="Конструктор" sub="Версия маршрута" href={builder}>{builder ? null : "Недоступен"}</DetailLine>
      <DetailLine workspace icon={detail.operator ? LayoutGrid : LockKeyhole} title="Пульт диспетчера" href={row.gameId && detail.operator && published ? `/operations/${row.gameId}` : undefined}>
        {detail.operator && published ? null : "Недоступен"}</DetailLine>
      <DetailLine icon={finished ? LayoutGrid : LockKeyhole} title="Итоги" sub="После завершения"
        href={row.gameId && finished && detail.operator ? `/operations/${row.gameId}/results` : undefined}>{finished && detail.operator ? null : "Недоступны"}</DetailLine>
    </section>
    {archive && <section><h3>Архив</h3><Notice title={isDraft ? "Черновик" : "Незачётная игра без заявок"}>Можно убрать из рабочих списков.</Notice>
      <ModerationForm request={randomUUID()} target={row.id} action={published ? "archive_game" : "archive_draft"} label="В архив"
        title="Переместить в архив" reason destination={destination} context={together(row.name, row.city)}>
        <Notice title="Игра исчезнет из рабочих списков">История действий сохранится.</Notice>
      </ModerationForm></section>}
  </>;
}

export function EventDetail({ row }: { row: ControlRow }) {
  return <><header className="control-entity-head"><div><h2>{eventTitle(row)}</h2>
    <p>{journalDate(row.createdAt)} · {when(row.createdAt, journalZone, "time")} · Омское время</p></div></header>
    <section><DetailLine icon={UserRound} title="Инициатор">{handle(row.nickname) ?? "—"}</DetailLine>
      <DetailLine icon={NotebookText} title="Объект">{row.name ?? "—"}</DetailLine>
      {row.gameName && row.gameName !== row.name && <DetailLine icon={Flag} title="Игра">{row.gameName}</DetailLine>}
      {row.reviewVersion && <DetailLine icon={Flag} title="Версия маршрута">{row.reviewVersion}</DetailLine>}
      {row.city && <DetailLine icon={MapPin} title="Город">{row.city}</DetailLine>}</section>
    {row.reason && <Notice title="Причина">{row.reason}</Notice>}
  </>;
}
