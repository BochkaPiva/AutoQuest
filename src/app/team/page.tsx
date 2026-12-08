import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { Icon } from "@/components/icons";
import { PlayerMark } from "@/components/player-mark";
import { PlayerCard } from "@/components/player-card";
import { ThemeControl } from "@/components/theme-control";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { playerHandle } from "@/lib/player-identity";
import { InvitePlayerForm, InviteResponseForm, TeamNameForm } from "./team-forms";

export const metadata: Metadata = { title: "Команда" };
export const dynamic = "force-dynamic";

type Crew = {
  name: string;
  isCaptain: boolean;
  members: { id: string; nickname: string | null; displayName?: string | null; avatarVersion?: string | null; isCaptain: boolean | null }[];
};

type Workspace = {
  canCreate: boolean;
  team: Crew | null;
  invites: { id: string; teamName: string }[];
};
type CrewDetails = {
  city: string | null;
  upcoming: { id: string; title: string; startsAt: string; timeZone: string } | null;
  outgoing: { id: string; nickname: string | null }[];
};

function CrewHeader() {
  return <header className="crew-heading"><h1>Команда</h1><span className="mobile-theme"><ThemeControl /></span></header>;
}

function CrewSheet({ team, details }: { team: Crew; details: CrewDetails | null }) {
  const upcoming = details?.upcoming;
  return (
    <div className="crew-workspace">
      <div className="crew-hero">
        <Image src="/images/crew-night.webp" alt="" fill sizes="(max-width: 700px) 100vw, (max-width: 1280px) 94vw, 1190px" preload />
        <div className="crew-cover-heading"><p>Основной экипаж{details?.city ? ` · ${details.city}` : ""}</p>
          <h1>{team.name}</h1><p className="crew-cover-role">{team.isCaptain ? "Ты капитан" : "Твой экипаж"} · {team.members.length} в составе</p></div>
        <span className="crew-cover-theme mobile-theme"><ThemeControl /></span>
      </div>
      <section className="crew-identity" aria-label="Ваш экипаж">
        <span className="crew-crest" aria-hidden="true">{team.name.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span>
        <div><strong>{team.isCaptain ? "Ты капитан" : "Твой экипаж"}</strong>{details?.city && <p>{details.city}</p>}</div>
        <div className="crew-size"><strong>{team.members.length}</strong><span>В составе</span></div>
      </section>
      <section className="crew-section" aria-labelledby="crew-roster">
        <h2 id="crew-roster">Состав <small>{team.members.length} участников</small></h2>
        <div className="crew-roster">
          <ul aria-label="Участники">
            {team.members.map(({ id, nickname, displayName, avatarVersion, isCaptain }) => (
              <li key={id} data-captain={isCaptain || undefined}>
                {nickname ? <PlayerCard player={{ nickname, avatarVersion: avatarVersion ?? null }}
                  role={[displayName, isCaptain ? "Капитан" : null].filter(Boolean).join(" · ")} />
                  : <><PlayerMark nickname={nickname} /><span><strong>{playerHandle(nickname)}</strong>{isCaptain && <small>Капитан</small>}</span></>}
                {isCaptain && <Icon name="crown" className="captain-mark" />}
              </li>
            ))}
          </ul>
          {team.isCaptain && <details className="crew-invite-form">
            <summary><Icon name="plus" />Пригласить игрока</summary>
            <InvitePlayerForm />
          </details>}
        </div>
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

function CrewEmpty({ workspace, canJoin }: { workspace: Workspace; canJoin: boolean | null }) {
  const hasInvites = Boolean(workspace?.invites.length);
  return (
    <>
      <div className="crew-empty-top">
        <Link href="/games" aria-label="MADZONE, афиша игр"><Image src="/brand/monogram.webp" alt="" width={58} height={34} /></Link>
        <span className="mobile-theme"><ThemeControl /></span>
      </div>
      <section className="crew-empty" aria-labelledby="crew-empty-title">
        <Image className="crew-shum" src="/images/shum.webp" alt="" width={310} height={249} preload />
        <div className="crew-empty-content">
          <h1 id="crew-empty-title">Пока без экипажа</h1>
          <p>{workspace.canCreate && canJoin === false && !hasInvites
            ? "Подключи ШУМа, чтобы создать экипаж или вступить по приглашению."
            : "Собери экипаж или присоединись по приглашению."}</p>
          {workspace.canCreate && canJoin && <details className="crew-create">
            <summary className="button primary"><Icon name="plus" />Создать команду</summary>
            <TeamNameForm />
          </details>}
          {workspace.canCreate && canJoin === false && !hasInvites &&
            <Link href="/account#telegram" className="button primary">Подключить ШУМа <Icon name="telegram" /></Link>}
        </div>
      </section>
    </>
  );
}

export default async function TeamPage() {
  const { supabase } = await requirePlayer("/team");
  const [reply, eligibility, details] = await Promise.all([
    supabase.rpc("team_workspace"), supabase.rpc("telegram_team_allowed"), supabase.rpc("team_screen_details"),
  ]);
  const workspace = reply.data as Workspace | null;
  const canJoin = eligibility.data === true;
  return (
    <main className="crew-frame" id="main">
      {reply.error || !workspace ? (
        <><CrewHeader /><form className="games-load-error" action="/team">
          <p className="form-note error" role="alert">Не удалось загрузить команду.</p>
          <button className="button secondary">Повторить загрузку</button>
        </form></>
      ) : workspace.team ? (
        <CrewSheet team={workspace.team} details={details.data as CrewDetails | null} />
      ) : <CrewEmpty workspace={workspace} canJoin={eligibility.error ? null : canJoin} />}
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
      {!reply.error && workspace && !workspace.team && eligibility.error && <form className="games-load-error" action="/team">
        <p className="form-note error" role="alert">Не удалось проверить подключение ШУМа.</p>
        <button className="button secondary">Повторить проверку</button>
      </form>}
      <DemoRunSummary hideBeforeStart />
    </main>
  );
}
