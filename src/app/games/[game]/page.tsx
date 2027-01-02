import { gamePreviews, RegisteredCrews } from "./registered-crews";
import { PosterHero } from "../poster";
import { gameCover } from "@/lib/game-covers";
import Image from "next/image";
import { BackLink } from "@/components/back-link";
import { WorkspaceLink } from "@/components/workspace-transition";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { GamePreparation } from "@/components/game-preparation";
import { LinkedGameLink } from "@/components/linked-game";
import { demoDuration, demoGameTitle, demoTasks } from "@/lib/demo-stages";
import { gameDate, gameTime, isGameId, type Announcement, type RosterWorkspace } from "@/lib/game-registration";
import { requirePlayer } from "@/lib/supabase/profile-session";

export const dynamic = "force-dynamic";

export default async function GameAnnouncement({ params }: { params: Promise<{ game: string }> }) {
  const { game: gameId } = await params;
  const demo = gameId === "demo";
  if (!demo && !isGameId(gameId)) notFound();

  const { supabase } = await requirePlayer(`/games/${gameId}`);
  const [response, detailsResponse, roster, crews] = demo ? [null, null, null, null] : await Promise.all([
    supabase.rpc("game_catalog", { game: gameId }), supabase.rpc("game_announcement_details", { game: gameId }),
    supabase.rpc("game_roster_workspace", { game: gameId }), supabase.rpc("game_crew_list", { game: gameId }),
  ]);
  if (response?.error) return <main className="frame inner game-page-error" id="main">
    <BackLink href="/games" />
    <h1>Анонс игры</h1>
    <form className="games-load-error" action={`/games/${gameId}`}>
      <p className="form-note error" role="alert">Не удалось загрузить анонс.</p>
      <button className="button secondary">Повторить загрузку</button>
    </form>
  </main>;
  const game = (response?.data as Announcement[] | undefined)?.[0];
  if (!demo && !game) notFound();
  const previews = await gamePreviews(supabase, crews?.data ?? null);
  const details = detailsResponse?.data as {
    duration: number; stages: number; territory?: string | null; equipment?: string | null; lateBonuses?: boolean;
  } | null;
  const workspace = roster?.data as RosterWorkspace | null;
  const action = demo ? { href: "/demo", label: "Начать демо" }
    : game?.phase === "finished" && workspace?.assignment ? { href: `/games/${gameId}/results`, label: "Итоги игры" }
    : game?.phase === "live" && game.hasRoom && workspace?.assignment ? { href: `/games/${gameId}/room`, label: "Игровая комната" }
    : workspace && (game?.phase === "finished" || (game?.phase === "live" && !workspace.captainRoster?.lockedAt))
      ? { href: "/games", label: "К афише" }
      : { href: `/games/${gameId}/roster`, label: game?.registrationOpen && workspace?.captainRoster && !workspace.captainRoster.hasDraft
        ? "Подать заявку" : "Стартовый состав" };
  const point = game?.meetingPoint;
  const map = point && point.lat !== null && point.lng !== null
    ? `https://yandex.ru/maps/?${new URLSearchParams({ pt: `${point.lng},${point.lat}`, z: "16" })}` : null;
  const title = game?.title ?? demoGameTitle;
  const kind = demo ? "Демо-маршрут" : game?.gameKind === "prequel" ? "Приквел"
    : game?.prequels?.length ? "Основная игра" : game?.ranked ? "Зачётный автоквест" : "Автоквест";
  const related = game?.mainGame ? [game.mainGame] : game?.prequels ?? [];

  return (
    <main className="announcement frame" id="main">
      <PosterHero>
        <Image src={game ? gameCover(game).src : "/images/factory-7.webp"} alt="" fill
          sizes="(max-width: 850px) 100vw, (max-width: 1280px) 60vw, 740px" preload />
        <div className="announcement-top">
          <BackLink className="announcement-back" href="/games" parents={["/team", "/account/notifications", "/operations/builder", "/operations/admin", ...related.map(item => `/games/${item.id}`)]} />
        </div>
        <div className="announcement-title announcement-mobile-title">
          <span>{kind}</span>
          <h1>{title}</h1>
        </div>
      </PosterHero>
      <div className="announcement-content">
        <div className="announcement-title announcement-desktop-title"><span>{kind}</span><h1>{title}</h1></div>
        {game && <p className="announcement-status" data-open={game.registrationOpen && (!game.phase || game.phase === "upcoming") || undefined}>
          {game.phase === "live" ? "Игра идёт" : game.phase === "finished" ? "Игра завершена"
            : game.registrationOpen ? "Регистрация открыта" : "Регистрация завершена"}
          <span>{game.city.name}</span>
        </p>}
        <p className="announcement-summary">{game?.summary || (demo ? "Индустриальный квест по ночному городу." : "")}</p>
        {game && related.length > 0 && <div className="announcement-related">
          {related.map(other => <LinkedGameLink key={other.id} game={game} linked={other} main={!!game.mainGame} />)}
          <p>На каждую игру нужна отдельная заявка.</p>
        </div>}
        <ul className="announcement-facts">
          {game ? <>
            <li><Icon name="calendar" /><span><time dateTime={game.startsAt}>{gameDate(game)}</time><small>Дата и время</small></span><strong>{gameTime(game)}</strong></li>
            {point && <li><Icon name="pin" /><span>Точка сбора<small>{point.label}</small></span>
              {map && <a className="icon-button" href={map} target="_blank" rel="noopener noreferrer" aria-label="Открыть точку сбора"><Icon name="forward" /></a>}</li>}
            {details && <li><Icon name="clock" /><span>{details.duration} мин<small>Лимит игры</small></span><strong>Этапов: {details.stages}</strong></li>}
            <li><Icon name="team" /><span>Экипаж</span><strong>{game.minPlayers === game.maxPlayers ? game.maxPlayers : `${game.minPlayers}–${game.maxPlayers}`}</strong></li>
          </> : <>
            <li><Icon name="clock" />{demoDuration / 60_000} мин</li>
            <li><Icon name="flag" />Этапов: {demoTasks.length}</li>
          </>}
        </ul>
        <GamePreparation territory={details?.territory} equipment={details?.equipment} />
        <details className="announcement-rules">
          <summary><Icon name="flag" />Правила и безопасность<Icon name="forward" /></summary>
          <p>Соблюдайте правила дорожного движения. Открывайте задания и вводите коды на остановке или передайте телефон штурману. Используйте только доступные участникам площадки.</p>
          {details?.lateBonuses && <p>Бонусные коды с открытых этапов можно вводить до завершения игры.</p>}
        </details>
        {game?.phase === "live" && workspace && !workspace.assignment &&
          <p className="form-note">Комната открыта участникам утверждённого состава.</p>}
        <WorkspaceLink className="button primary announcement-action" href={action.href}>
          {action.label}<Icon name="arrow" />
        </WorkspaceLink>
        {game && <RegisteredCrews previews={previews} data={crews?.data ?? null} retry={`/games/${gameId}`} />}
      </div>
    </main>
  );
}
