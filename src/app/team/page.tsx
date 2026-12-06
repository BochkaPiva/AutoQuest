import type { Metadata } from "next";
import Link from "next/link";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { Icon } from "@/components/icons";
import { serverSupabase } from "@/lib/supabase/server";
import { InvitePlayerForm, InviteResponseForm, TeamNameForm } from "./team-forms";

export const metadata: Metadata = { title: "Команда" };
export const dynamic = "force-dynamic";

type Workspace = {
  hasProfile: boolean;
  canCreate: boolean;
  team: {
    name: string;
    isCaptain: boolean;
    members: { nickname: string; isCaptain: boolean | null }[];
  } | null;
  invites: { id: string; teamName: string }[];
};

async function TeamWorkspace() {
  const supabase = await serverSupabase();
  const session = await supabase?.auth.getClaims();
  if (!supabase || !session?.data?.claims.sub) {
    return (
      <>
        <section className="club-panel team-access" aria-labelledby="team-access-title">
          <div className="team-members">
            <span className="demo-run-icon" aria-hidden="true"><Icon name="team" /></span>
            <div>
              <h2 id="team-access-title">Основной экипаж</h2>
              <p>{supabase ? "Войдите, чтобы открыть состав и приглашения." : "Команды пока недоступны."}</p>
            </div>
          </div>
          {supabase && <Link href="/sign-in" className="button primary">Войти</Link>}
        </section>
        <DemoRunSummary />
      </>
    );
  }

  const { data, error } = await supabase.rpc("team_workspace");
  const workspace = data as Workspace | null;
  if (error || !workspace) return <p className="club-panel form-note" role="alert">Не удалось загрузить команду. Откройте страницу ещё раз.</p>;

  const { team, invites, canCreate, hasProfile } = workspace;
  return (
    <>
      {team ? (
        <section className="club-panel team-sheet" aria-labelledby="roster-title">
          <header className="team-members">
            <span className="demo-run-icon" aria-hidden="true"><Icon name="team" /></span>
            <div>
              <h2 id="roster-title">{team.name}</h2>
              <p>Основной экипаж</p>
            </div>
          </header>
          <ul className="team-roster" aria-label="Состав">
            {team.members.map(({ nickname, isCaptain }) => (
              <li key={nickname}><strong>{nickname}</strong>{isCaptain && <span>Вожак экипажа</span>}</li>
            ))}
          </ul>
          {team.isCaptain && <InvitePlayerForm />}
        </section>
      ) : (!hasProfile || canCreate || !invites.length) && (
        <section className="club-panel team-access" aria-labelledby="team-access-title">
          <h2 id="team-access-title">{canCreate && hasProfile ? "Новый экипаж" : "Основной экипаж"}</h2>
          {!hasProfile ? <Link href="/account" className="button secondary">Указать никнейм</Link>
            : canCreate ? <TeamNameForm />
              : <p>Капитан может пригласить вас по никнейму.</p>}
        </section>
      )}
      {invites.length > 0 && (
        <section className="club-panel team-sheet" aria-labelledby="invites-title">
          <h2 id="invites-title">Приглашения</h2>
          <ul className="team-invites">
            {invites.map(({ id, teamName }) => (
              <li key={id}><strong>{teamName}</strong><InviteResponseForm inviteId={id} canAccept={!team} /></li>
            ))}
          </ul>
        </section>
      )}
      <DemoRunSummary hideBeforeStart />
    </>
  );
}

export default function TeamPage() {
  return (
    <main className="frame inner club-frame" id="main">
      <header className="section-heading"><h1>Команда</h1></header>
      <TeamWorkspace />
    </main>
  );
}
