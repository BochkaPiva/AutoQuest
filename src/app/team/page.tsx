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

function CrewHeader() {
  return <header className="crew-heading"><h1>Команда</h1><span className="mobile-theme"><ThemeControl /></span></header>;
}

function CrewSheet({ team }: { team: Crew }) {
  return (
    <>
      <div className="crew-hero">
        <Image src="/images/crew-night.webp" alt="" fill sizes="(max-width: 700px) 100vw, 680px" preload />
        <CrewHeader />
      </div>
      <section className="crew-identity" aria-label="Ваш экипаж">
        <span className="crew-crest" aria-hidden="true"><Icon name="crown" /></span>
        <div><h2>{team.name}</h2><p>Твоя команда</p></div>
        <div className="crew-size"><strong>{team.members.length}</strong><span>В составе</span></div>
      </section>
      <section className="crew-section" aria-labelledby="crew-roster">
        <h2 id="crew-roster">Состав команды</h2>
        <div className="crew-roster">
          <ul aria-label="Участники">
            {team.members.map(({ id, nickname, displayName, avatarVersion, isCaptain }) => (
              <li key={id} data-captain={isCaptain || undefined}>
                {nickname ? <PlayerCard player={{ nickname, avatarVersion: avatarVersion ?? null }}
                  role={[displayName, isCaptain ? "Вожак экипажа" : null].filter(Boolean).join(" · ")} />
                  : <><PlayerMark nickname={nickname} /><strong>{playerHandle(nickname)}</strong></>}
                {isCaptain && <Icon name="crown" className="captain-mark" />}
              </li>
            ))}
          </ul>
          {team.isCaptain && <details className="crew-invite-form">
            <summary><Icon name="plus" />Пригласить участника</summary>
            <InvitePlayerForm />
          </details>}
        </div>
      </section>
    </>
  );
}

function CrewEmpty({ workspace, canJoin }: { workspace: Workspace; canJoin: boolean }) {
  const hasInvites = Boolean(workspace?.invites.length);
  return (
    <>
      <div className="crew-empty-top">
        <Link href="/" aria-label="MADZONE, главная"><Image src="/brand/monogram.webp" alt="" width={58} height={34} /></Link>
        <span className="mobile-theme"><ThemeControl /></span>
      </div>
      <section className="crew-empty" aria-labelledby="crew-empty-title">
        <Image className="crew-shum" src="/images/shum.webp" alt="" width={174} height={140} preload />
        <div className="crew-empty-content">
          <h1 id="crew-empty-title">У тебя ещё нет команды</h1>
          <p>Собери экипаж или присоединись по приглашению.</p>
          {workspace.canCreate && canJoin && <details className="crew-create">
            <summary className="button primary"><Icon name="plus" />Создать команду</summary>
            <TeamNameForm />
          </details>}
          {workspace.canCreate && !canJoin && !hasInvites &&
            <Link href="/account#telegram" className="button primary">Подключить ШУМа <Icon name="telegram" /></Link>}
          {hasInvites && <a className="button secondary" href="#crew-invites"><Icon name="inbox" />У меня есть приглашение</a>}
        </div>
      </section>
    </>
  );
}

export default async function TeamPage() {
  const { supabase } = await requirePlayer("/team");
  const [reply, eligibility] = await Promise.all([supabase.rpc("team_workspace"), supabase.rpc("telegram_team_allowed")]);
  const workspace = reply.data as Workspace | null;
  const canJoin = eligibility.data === true;
  return (
    <main className="crew-frame" id="main">
      {reply.error || !workspace ? (
        <><CrewHeader /><p className="empty-state" role="alert">Не удалось загрузить команду. Попробуйте ещё раз.</p></>
      ) : workspace.team ? (
        <CrewSheet team={workspace.team} />
      ) : <CrewEmpty workspace={workspace} canJoin={canJoin} />}
      {workspace && workspace.invites.length > 0 && (
        <section className="crew-invites" id="crew-invites" aria-label="Приглашения">
          {workspace.invites.map(({ id, teamName }) => (
            <article key={id} className="crew-invite">
              <header><Icon name="team" /><div><h2>Приглашение в команду</h2><p>{teamName}</p></div></header>
              {!workspace.team && !canJoin && <Link href="/account#telegram" className="button primary">
                Подключить ШУМа <Icon name="telegram" />
              </Link>}
              <InviteResponseForm inviteId={id} canAccept={!workspace.team && canJoin} />
            </article>
          ))}
        </section>
      )}
      <DemoRunSummary hideBeforeStart />
    </main>
  );
}
