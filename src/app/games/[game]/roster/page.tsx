import { gamePreviews, RegisteredCrews } from "../registered-crews";
import { BackLink } from "@/components/back-link";
import { WorkspaceLink } from "@/components/workspace-transition";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { PlayerCard } from "@/components/player-card";
import { gameDate, gameTime, guestLabels, isGameId, type Announcement, type RosterWorkspace } from "@/lib/game-registration";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { playerHandle } from "@/lib/player-identity";
import { GuestResponse, RosterForm } from "./roster-forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Стартовый состав" };

function RosterError({ game, message }: { game: string; message: string }) {
  return <form className="games-load-error" action={`/games/${game}/roster`}>
    <p className="form-note error" role="alert">{message}</p>
    <button className="button secondary">Повторить загрузку</button>
  </form>;
}

export default async function RosterPage({ params, searchParams }: {
  params: Promise<{ game: string }>; searchParams: Promise<{ tab?: string }>;
}) {
  const [{ game: gameId }, query] = await Promise.all([params, searchParams]);
  if (!isGameId(gameId)) notFound();
  const { supabase } = await requirePlayer(`/games/${gameId}/roster`);
  const [announcement, result, crews] = await Promise.all([
    supabase.rpc("game_catalog", { game: gameId }), supabase.rpc("game_roster_workspace", { game: gameId }),
    supabase.rpc("game_crew_list", { game: gameId }),
  ]);
  const game = (announcement.data as Announcement[] | null)?.[0];
  if (!announcement.error && !game) notFound();

  const workspace = result.data as RosterWorkspace | null;
  const roster = workspace?.captainRoster;
  const previews = await gamePreviews(supabase, crews.data, roster);
  return (
    <main className="roster-frame frame lineup-screen" id="main">
      <header className="roster-top">
        <BackLink href={game ? `/games/${gameId}` : "/games"} parents={["/team", "/account/notifications"]} />
      </header>
      <div className="roster-intro">
        <h1>{roster?.lockedAt && game ? game.title : "Стартовый состав"}</h1>
        {game && <p>{!roster?.lockedAt && <span>{game.title} · </span>}
          <time dateTime={game.startsAt}>{gameDate(game)}, {gameTime(game)}</time>
        </p>}
      </div>
      {announcement.error || !game ? <RosterError game={gameId} message="Не удалось загрузить игру." />
        : result.error || !workspace ? (
        <RosterError game={gameId} message="Не удалось загрузить заявку." />
      ) : (
        <>
          {roster?.lockedAt ? <section className="roster-locked">
            <header><h2><Icon name="check" />Состав подтверждён</h2><p>{roster.teamName}</p></header>
            <ul>{roster.lineup.map(({ id, nickname, isGuest }) => (
              <li key={id} className="roster-player">{nickname ? <PlayerCard preview={previews[nickname]}
                player={{ nickname, avatarVersion: null }} role={isGuest ? "Гость" : null} /> : playerHandle(nickname)}</li>
            ))}</ul>
          </section> : roster && workspace.registrationOpen ?
            <RosterForm previews={previews} game={gameId} roster={roster} min={game.minPlayers} max={game.maxPlayers}
              initialView={query.tab === "guests" ? "guests" : "members"}
              deadline={game.registrationClosesAt}
              deadlineLabel={`${gameDate(game, game.registrationClosesAt)}, ${gameTime(game, game.registrationClosesAt)}`} />
          : !workspace.assignment && !workspace.guestInvites.length && (
            <p className="empty-state">{workspace.registrationOpen ? "Заявку подаёт капитан или заместитель. Гостевое приглашение появится здесь." : "Приём заявок завершён."}</p>
          )}
          {workspace.assignment && !roster?.lockedAt && <p className="roster-assignment"><Icon name="check" />
            <span>Вы в составе «{workspace.assignment.teamName}»{workspace.assignment.isGuest ? " · Гость" : ""}</span></p>}
          {workspace.assignment && (
            <WorkspaceLink href={`/games/${gameId}${game.phase === "finished" ? "/results" : game.hasRoom ? "/room" : ""}`} className="button primary roster-login">
              {game.phase === "finished" ? "Итоги игры" : game.hasRoom ? "Игровая комната" : "К игре"} <Icon name="arrow" /></WorkspaceLink>
          )}
          {workspace.guestInvites.map((invite) => (
            <article key={invite.teamId} className="crew-invite">
              <header><Icon name="team" /><div><h2>{invite.teamName}</h2><p>{invite.lockedAt ? "Состав утверждён"
                : invite.status === "accepted" ? "Вы подтвердили участие"
                  : invite.status === "pending" ? "Приглашение на игру" : guestLabels.declined}</p></div></header>
              {!invite.lockedAt && workspace.registrationOpen && !workspace.assignment && <GuestResponse game={gameId} team={invite.teamId} />}
            </article>
          ))}
        </>
      )}
      {game && <RegisteredCrews previews={previews} data={crews.data} retry={`/games/${gameId}/roster`} />}
    </main>
  );
}
