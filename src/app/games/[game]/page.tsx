import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { ThemeControl } from "@/components/theme-control";
import { demoDuration, demoGameTitle, demoTasks } from "@/lib/demo-stages";
import { gameDate, gameTime, isGameId, type Announcement } from "@/lib/game-registration";
import { requirePlayer } from "@/lib/supabase/profile-session";

export const dynamic = "force-dynamic";

export default async function GameAnnouncement({ params }: { params: Promise<{ game: string }> }) {
  const { game: gameId } = await params;
  const demo = gameId === "demo";
  if (!demo && !isGameId(gameId)) notFound();

  const { supabase } = await requirePlayer(`/games/${gameId}`);
  const response = demo ? null : await supabase.rpc("game_catalog", { game: gameId });
  if (response?.error) return <main className="frame inner" id="main"><p className="empty-state" role="alert">Не удалось загрузить игру.</p></main>;
  const game = (response?.data as Announcement[] | undefined)?.[0];
  if (!demo && !game) notFound();

  return (
    <main className="announcement" id="main">
      <header className="announcement-hero">
        <Image src="/images/announcement-night.webp" alt="" fill
          sizes="(max-width: 700px) 100vw, 680px" preload />
        <div className="announcement-top">
          <Link className="announcement-back icon-button" aria-label="К играм" href="/games"><Icon name="back" /></Link>
          <span className="mobile-theme"><ThemeControl /></span>
        </div>
        <div className="announcement-title">
          <span>{demo ? "Демо-маршрут" : "Автоквест"}</span>
          <h1>{game?.title ?? demoGameTitle}</h1>
        </div>
      </header>
      <div className="announcement-content">
        <p className="announcement-summary">{game?.summary || (demo ? "Индустриальный квест по ночному городу." : "")}</p>
        <ul className="announcement-facts">
          {game ? <>
            <li><Icon name="calendar" /><time dateTime={game.startsAt}>{gameDate(game)}</time></li>
            <li><Icon name="clock" /><time dateTime={game.startsAt}>{gameTime(game)}</time></li>
            <li className="fact-wide"><Icon name="pin" /><span>{game.city.name}{game.meetingPoint && <small>Сбор · {game.meetingPoint.label}</small>}</span></li>
            <li className="fact-wide"><Icon name="team" /><span>{game.minPlayers === game.maxPlayers ? game.maxPlayers : `${game.minPlayers}–${game.maxPlayers}`} игроков в экипаже</span></li>
          </> : <>
            <li><Icon name="clock" />{demoDuration / 60_000} мин</li>
            <li><Icon name="flag" />Этапов: {demoTasks.length}</li>
          </>}
        </ul>
        <Link className="button primary announcement-action"
          href={demo ? "/demo" : `/games/${gameId}/${game?.hasRoom && game.phase === "live" ? "room" : "roster"}`}>
          {demo ? "Начать демо" : game?.hasRoom && game.phase === "live" ? "Игровая комната"
            : game?.registrationOpen ? "Подать заявку" : "Стартовый состав"}<Icon name="arrow" />
        </Link>
      </div>
    </main>
  );
}
