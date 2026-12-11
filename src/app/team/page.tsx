import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CalendarDays, ChevronRight, Pencil, ShieldCheck, TicketPlus, UserRoundPlus } from "lucide-react";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { Icon } from "@/components/icons";
import { PlayerMark } from "@/components/player-mark";
import { PlayerCard } from "@/components/player-card";
import { NotificationPanel } from "@/components/notification-panel";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { playerHandle } from "@/lib/player-identity";
import { teamPictureUrl, type TeamCreation, type TeamProfile } from "@/lib/team-moderation";
import { ApplyToTeamForm, InviteResponseForm, TeamNameForm, TeamRoleForm } from "./team-forms";
import { TeamDialog } from "./team-dialog";
import { TeamInviteSearch } from "./team-invite-search";
import styles from "./team.module.css";

export const metadata: Metadata = { title: "Команда" };
export const dynamic = "force-dynamic";

type Crew = {
  name: string;
  isCaptain: boolean;
  members: { id: string; nickname: string | null; displayName?: string | null; avatarVersion?: string | null; isCaptain: boolean | null }[];
};

type Workspace = {
  team: Crew | null;
  invites: { id: string; teamName: string }[];
};
type TeamApplications = {
  teams: { id: string; name: string; city: string | null; motto: string | null; pending: boolean }[];
  outgoing: { id: string; name: string; status: "accepted" | "declined" | "pending" }[];
  incoming: { id: string; nickname: string }[];
};
type CrewDetails = {
  city: string | null;
  upcoming: { id: string; title: string; startsAt: string; timeZone: string } | null;
  outgoing: { id: string; nickname: string | null }[];
};
type TeamPlayerWorkspace = {
  members: Record<string, number>;
  games: { id: string; title: string; startsAt: string; city: string; timeZone: string }[];
  invites: { gameId: string; title: string; teamId: string; teamName: string; status: "pending" | "accepted" }[];
};
const xpFormat = new Intl.NumberFormat("ru");

function CrewMobileTools({ cover }: { cover?: boolean }) {
  return <div className={cover ? "crew-cover-theme mobile-theme" : "mobile-theme"}>
    <NotificationPanel className="header-utility" />
  </div>;
}

function CrewHeader() {
  return <header className="crew-heading"><h1>Команда</h1><CrewMobileTools /></header>;
}

function CrewSheet({ team, details, profile, saved, players }: {
  team: Crew; details: CrewDetails | null; profile: TeamProfile | null; saved: boolean; players: TeamPlayerWorkspace | null;
}) {
  const upcoming = details?.upcoming;
  const deputies = new Set(profile?.deputies);
  const canManage = team.isCaptain || profile?.canManage;
  const crewRole = team.isCaptain ? "Ты капитан" : canManage ? "Ты заместитель" : "Твой экипаж";
  const crest = <span className="crew-crest" aria-hidden="true">{profile?.hasPicture
    ? <Image src={teamPictureUrl(profile.id)} alt="" width={60} height={60} unoptimized />
    : team.name.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span>;
  return (
    <div className="crew-workspace">
      <div className="crew-hero">
        <Image src="/images/crew-night.webp" alt="" fill sizes="(max-width: 700px) 100vw, (max-width: 1280px) 94vw, 1190px" preload />
        <div className={`crew-cover-heading ${styles.coverHeading}`}>
          <div className={styles.coverCrest}>{crest}</div>
          <div className={styles.coverText}>
            <p>Основной экипаж{details?.city ? ` · ${details.city}` : ""}</p>
            <h1>{team.name}</h1><p className="crew-cover-role">{crewRole} · {team.members.length} в составе</p>
            {profile?.motto && <p className={styles.coverMotto}>{profile.motto}</p>}
          </div>
        </div>
        <CrewMobileTools cover />
      </div>
      <section className="crew-identity" aria-label="Ваш экипаж">
        {crest}
        <div><strong>{crewRole}</strong>{details?.city && <p>{details.city}</p>}
          {profile?.motto && <p className="crew-motto">{profile.motto}</p>}</div>
        <div className="crew-size"><strong>{team.members.length}</strong><span>В составе</span></div>
      </section>
      <section className="crew-section" aria-labelledby="crew-roster">
        <h2 id="crew-roster">Состав <small>{team.members.length} участников</small></h2>
        <div className="crew-roster">
          <ul aria-label="Участники">
            {team.members.map(({ id, nickname, displayName, avatarVersion, isCaptain }) => (
              <li key={id} data-captain={isCaptain || undefined}>
                {nickname ? <PlayerCard player={{ nickname, avatarVersion: avatarVersion ?? null }}
                  role={[displayName, isCaptain ? "Капитан" : deputies.has(id) ? "Заместитель" : null].filter(Boolean).join(" · ")} />
                  : <><PlayerMark nickname={nickname} /><span><strong>{playerHandle(nickname)}</strong>{isCaptain && <small>Капитан</small>}</span></>}
                <span className={styles.memberScore}>
                  {players?.members[id] !== undefined && <span className={styles.memberXp}>{xpFormat.format(players.members[id])} <small>XP</small></span>}
                  {isCaptain && <Icon name="crown" className="captain-mark" />}
                </span>
              </li>
            ))}
          </ul>
        </div>
        {canManage && <div className={styles.manageActions}>
          <TeamDialog title="Пригласить игрока" icon={<UserRoundPlus aria-hidden="true" />}><TeamInviteSearch /></TeamDialog>
          <TeamDialog title="Пригласить гостя" icon={<TicketPlus aria-hidden="true" />}>
            {players ? <>
              <p className={styles.guestCopy}>Выбери игру. После ответа гостя ты сможешь включить его в стартовый состав.</p>
              {players.games.length ? <ul className={styles.guestGames} aria-label="Игры с открытой заявкой">
                {players.games.map(game => <li key={game.id}><Link href={`/games/${game.id}/roster?tab=guests`}>
                  <CalendarDays aria-hidden="true" /><span><strong>{game.title}</strong><small>{game.city} · {new Intl.DateTimeFormat("ru", {
                    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: game.timeZone,
                  }).format(new Date(game.startsAt))}</small></span><ChevronRight aria-hidden="true" />
                </Link></li>)}
              </ul> : <p className="form-note">Сейчас нет игр, для которых можно редактировать состав.</p>}
            </> : <p className="form-note" role="alert">Не удалось загрузить список игр. Обнови страницу.</p>}
          </TeamDialog>
          {profile && <Link href="/team/edit" className={styles.manageAction}>
            <Pencil aria-hidden="true" /><span>Редактировать карточку</span><ChevronRight className={styles.forward} aria-hidden="true" />
          </Link>}
          {team.isCaptain && profile && team.members.some(member => !member.isCaptain) &&
            <TeamDialog title="Управление ролями" icon={<ShieldCheck aria-hidden="true" />}>
              <TeamRoleForm id={profile.id} request={randomUUID()} members={team.members.filter(member => !member.isCaptain)
                .map(member => ({ id: member.id, nickname: member.nickname, deputy: deputies.has(member.id) }))} />
            </TeamDialog>}
        </div>}
        {canManage && saved && <p className={`form-note success ${styles.saved}`} role="status">Карточка сохранена.</p>}
      </section>
      {(team.isCaptain || upcoming) && <aside className="crew-side">
        {team.isCaptain && <>
          <h2>Приглашения <small>{details?.outgoing.length ?? 0}</small></h2>
          {details?.outgoing.length ? <ul>{details.outgoing.map(invite => <li key={invite.id}>
            <Icon name="team" /><strong>{playerHandle(invite.nickname)}</strong><small>Ожидает</small>
          </li>)}</ul> : <p className="form-note">{details ? "Ожидающих приглашений нет." : "Приглашения недоступны."}</p>}
        </>}
        {upcoming && <><h2>Ближайшая игра</h2><Link className="crew-next" href={`/games/${upcoming.id}`}>
          <Icon name="calendar" /><span><strong>{upcoming.title}</strong><small>{new Intl.DateTimeFormat("ru", {
            day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: upcoming.timeZone,
          }).format(new Date(upcoming.startsAt))}</small></span><Icon name="forward" />
        </Link></>}
      </aside>}
    </div>
  );
}

function CrewEmpty({ workspace, canJoin, creation }: { workspace: Workspace; canJoin: boolean | null; creation: TeamCreation | null }) {
  const hasInvites = Boolean(workspace?.invites.length);
  return (
    <>
      <div className="crew-empty-top">
        <Link href="/games" aria-label="MADZONE, афиша игр"><Image src="/brand/monogram.webp" alt="" width={58} height={34} /></Link>
        <CrewMobileTools />
      </div>
      <section className="crew-empty" aria-labelledby="crew-empty-title">
        <Image className="crew-shum" src="/images/shum.webp" alt="" width={310} height={249} preload />
        <div className="crew-empty-content">
          <h1 id="crew-empty-title">Пока без экипажа</h1>
          <p>{canJoin === false && !hasInvites
            ? "Подключи ШУМа, чтобы создать экипаж или вступить по приглашению."
            : "Собери экипаж или присоединись по приглашению."}</p>
          {creation?.status === "pending" && <p className="form-note" role="status">«{creation.name}» на модерации</p>}
          {creation?.status === "rejected" && <p className="form-note">«{creation.name}» отклонена. {creation.reason}</p>}
          {canJoin && creation?.status !== "pending" && <div>
            <TeamDialog title="Создать команду" icon={<Icon name="plus" />} primary><TeamNameForm request={randomUUID()} /></TeamDialog>
          </div>}
          {canJoin === false && !hasInvites &&
            <Link href="/account#telegram" className="button primary">Подключить ШУМа <Icon name="telegram" /></Link>}
        </div>
      </section>
    </>
  );
}

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ crew?: string; card?: string }> }) {
  const { supabase } = await requirePlayer("/team");
  const query = await searchParams;
  const search = typeof query.crew === "string" ? query.crew.trim().slice(0, 40) : "";
  const [reply, eligibility, details, creation, profile, join, playerWorkspace] = await Promise.all([
    supabase.rpc("team_workspace"), supabase.rpc("telegram_team_allowed"), supabase.rpc("team_screen_details"),
    supabase.rpc("my_team_creation"), supabase.rpc("team_profile"),
    supabase.rpc("team_join_workspace", search ? { search } : {}),
    supabase.rpc("team_player_workspace"),
  ]);
  const workspace = reply.data as Workspace | null;
  const canJoin = eligibility.data === true;
  const applications = join.data as TeamApplications | null;
  const players = playerWorkspace.data as TeamPlayerWorkspace | null;
  return (
    <main className={`crew-frame ${styles.workspace}`} id="main">
      {reply.error || !workspace ? (
        <><CrewHeader /><form className="games-load-error" action="/team">
          <p className="form-note error" role="alert">Не удалось загрузить команду.</p>
          <button className="button secondary">Повторить загрузку</button>
        </form></>
      ) : workspace.team ? (
        <CrewSheet team={workspace.team} details={details.data as CrewDetails | null} profile={profile.data as TeamProfile | null}
          saved={query.card === "saved"} players={players} />
      ) : <CrewEmpty workspace={workspace} canJoin={eligibility.error ? null : canJoin} creation={creation.data as TeamCreation | null} />}
      {!!players?.invites.length && <section className="crew-section" aria-labelledby="team-guests">
        <h2 id="team-guests">Гостевые приглашения</h2>
        <ul className={styles.guestGames}>{players.invites.map(invite => <li key={`${invite.gameId}/${invite.teamId}`}>
          <Link href={`/games/${invite.gameId}/roster`}>
            <TicketPlus aria-hidden="true" /><span><strong>{invite.title}</strong>
              <small>{invite.teamName} · {invite.status === "accepted" ? "Участие подтверждено" : "Ждёт ответа"}</small></span>
            <ChevronRight aria-hidden="true" />
          </Link>
        </li>)}</ul>
      </section>}
      {!reply.error && workspace && workspace.invites.length > 0 && (
        <section className="crew-invites" id="crew-invites" aria-label="Приглашения">
          <h2>Входящие приглашения</h2>
          {workspace.invites.map(({ id, teamName }) => (
            <article key={id} className="crew-invite">
              <header><Icon name="team" /><h3>{teamName}</h3></header>
              {!eligibility.error && !workspace.team && !canJoin && <Link href="/account#telegram" className="button primary">
                Подключить ШУМа <Icon name="telegram" />
              </Link>}
              <InviteResponseForm inviteId={id} canAccept={!workspace.team && canJoin} />
            </article>
          ))}
        </section>
      )}
      {!workspace?.team && canJoin && applications && <section className="crew-section crew-applications" aria-label="Поиск экипажа">
        <h2>Найти экипаж</h2>
        <form action="/team" className="crew-search">
          <input className="field" name="crew" type="search" minLength={2} maxLength={40} required defaultValue={search}
            aria-label="Поиск по названию экипажа" placeholder="Название экипажа" />
          <button className="button secondary">Найти</button>
        </form>
        {search && !applications.teams.length && <p className="form-note">Экипажи с таким названием не найдены.</p>}
        <ul>{applications.teams.map(item => <li key={item.id}>
          <div><strong>{item.name}</strong><small>{[item.city, item.motto].filter(Boolean).join(" · ")}</small></div>
          {item.pending ? <small>Заявка отправлена</small> : <ApplyToTeamForm team={item.id} />}
        </li>)}</ul>
        {!!applications.outgoing.length && <details>
          <summary>Мои заявки на вступление</summary>
          <ul>{applications.outgoing.map(item => <li key={item.id}><strong>{item.name}</strong>
            <small>{item.status === "pending" ? "Ожидает" : item.status === "declined" ? "Отклонена" : "Принята"}</small></li>)}</ul>
        </details>}
      </section>}
      {!!applications?.incoming.length && <section className="crew-section crew-applications" aria-label="Заявки на вступление">
        <h2>Заявки на вступление</h2>
        <ul>{applications.incoming.map(item => <li key={item.id}>
          <Link href={`/players/${item.nickname}`}>@{item.nickname}</Link>
          <InviteResponseForm inviteId={item.id} canAccept application />
        </li>)}</ul>
      </section>}
      {!reply.error && workspace && !workspace.team && eligibility.error && <form className="games-load-error" action="/team">
        <p className="form-note error" role="alert">Не удалось проверить подключение ШУМа.</p>
        <button className="button secondary">Повторить проверку</button>
      </form>}
      <DemoRunSummary hideBeforeStart />
    </main>
  );
}
