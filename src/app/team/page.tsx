import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, TicketPlus } from "lucide-react";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { Icon } from "@/components/icons";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { type TeamCreation, type TeamProfile } from "@/lib/team-moderation";
import { accentStyle } from "@/lib/profile-look";
import { ApplyToTeamForm, InviteResponseForm, TeamNameForm } from "./team-forms";
import { TeamDialog } from "./team-dialog";
import type { CrewRecord } from "@/lib/crew-rewards";
import { CrewSheet, type Crew, type CrewDetails, type TeamPlayerWorkspace } from "./crew-sheet";
import styles from "./team.module.css";

export const metadata: Metadata = { title: "Команда" };
export const dynamic = "force-dynamic";

type Workspace = {
  team: Crew | null;
  invites: { id: string; teamName: string }[];
};
type TeamApplications = {
  teams: { id: string; name: string; city: string | null; motto: string | null; pending: boolean }[];
  outgoing: { id: string; name: string; status: "accepted" | "declined" | "pending" }[];
  incoming: { id: string; nickname: string }[];
};
function CrewEmpty({ workspace, canJoin, creation }: { workspace: Workspace; canJoin: boolean | null; creation: TeamCreation | null }) {
  const hasInvites = Boolean(workspace?.invites.length);
  return (
    <>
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
            <TeamDialog title="Создать команду" icon={<Icon name="plus" />}><TeamNameForm request={randomUUID()} /></TeamDialog>
          </div>}
          {canJoin === false && !hasInvites &&
            <Link href="/account/shum" className="button primary">Подключить ШУМа <Icon name="telegram" /></Link>}
        </div>
      </section>
    </>
  );
}

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ crew?: string; card?: string }> }) {
  const { supabase } = await requirePlayer("/team");
  const query = await searchParams;
  const search = typeof query.crew === "string" ? query.crew.trim().slice(0, 40) : "";
  const [reply, eligibility, details, creation, profile, join, playerWorkspace, showcase] = await Promise.all([
    supabase.rpc("team_workspace"), supabase.rpc("telegram_team_allowed"), supabase.rpc("team_screen_details"),
    supabase.rpc("my_team_creation"), supabase.rpc("team_profile"),
    supabase.rpc("team_join_workspace", search ? { search } : {}),
    supabase.rpc("team_player_workspace"), supabase.rpc("crew_showcase"),
  ]);
  const workspace = reply.data as Workspace | null;
  const canJoin = eligibility.data === true;
  const applications = join.data as TeamApplications | null;
  const progress = showcase.data as { id: string; record: CrewRecord } | null;
  const players = playerWorkspace.data as TeamPlayerWorkspace | null;
  return (
    <main className={`crew-frame ${styles.workspace}`} id="main" style={accentStyle((profile.data as TeamProfile | null)?.accent)}>
      {reply.error || !workspace ? (
        <><h1>Команда</h1><form className="games-load-error" action="/team">
          <p className="form-note error" role="alert">Не удалось загрузить команду.</p>
          <button className="button secondary">Повторить загрузку</button>
        </form></>
      ) : workspace.team ? (
        <CrewSheet supabase={supabase} team={workspace.team} details={details.data as CrewDetails | null} profile={profile.data as TeamProfile | null}
          record={progress && progress.id === (profile.data as TeamProfile | null)?.id ? progress.record : null}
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
              {!eligibility.error && !workspace.team && !canJoin && <Link href="/account/shum" className="button primary">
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
          <div><strong><Link href={`/team/${item.id}`}>{item.name}</Link></strong><small>{[item.city, item.motto].filter(Boolean).join(" · ")}</small></div>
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
