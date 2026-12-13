import { gameCover } from "@/lib/game-covers";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronDown, MapPin } from "lucide-react";
import { gameDate, gameTime, type Announcement } from "@/lib/game-registration";
import { loadMiniCatalog, readMiniSession } from "@/lib/telegram-mini-server";

function Fixture({ game }: { game: Announcement }) {
  return <li className="mini-fixture">
    <Image className="mini-fixture-cover" src={gameCover(game).src} alt="" width={64} height={48} />
    <div><h3>{game.title}</h3>
      <p>{game.gameKind === "prequel" && "Приквел · "}{game.city.name} · {gameDate(game)}, {gameTime(game)}</p>
      {game.mainGame && <p>К игре «{game.mainGame.title}»</p>}
    </div>
    {game.phase === "live" && <span className="mini-fixture-label">Идёт</span>}
  </li>;
}

function JoinedGame({ game, first }: { game: Announcement; first: boolean }) {
  return <article className="mini-live">
    <Image src={gameCover(game).src} alt="" fill sizes="(max-width: 720px) 100vw, 680px"
      loading={first ? "eager" : undefined} fetchPriority={first ? "high" : undefined} />
    <div className="mini-live-copy">
      <p className="mini-live-status"><i aria-hidden="true" />{game.gameKind === "prequel" ? "Приквел идёт" : "Игра идёт"}</p>
      <h2>{game.title}</h2>
      <p className="mini-live-city"><MapPin aria-hidden="true" />{game.city.name}</p>
      <Link href={`/mini-app/games/${game.id}`} className="button primary">
        Открыть комнату<ArrowRight aria-hidden="true" />
      </Link>
    </div>
  </article>;
}

export default async function MiniGames() {
  const session = await readMiniSession();
  const result = session ? await loadMiniCatalog(session) : null;
  const games = result?.status === "ok" ? result.catalog.games.filter(game => game.phase !== "finished") : [];
  const joined = result?.status === "ok" ? new Set(result.catalog.joined) : new Set<string>();
  const current = games.filter(game => game.phase === "live" && joined.has(game.id));
  const other = games.filter(game => !joined.has(game.id));
  const homeCity = result?.status === "ok" ? result.catalog.homeCity : null;
  const home = other.filter(game => game.city.slug === homeCity);
  const remote = other.filter(game => game.city.slug !== homeCity);

  return <main className="mini-frame mini-games" id="main">
    <header className="mini-header">
      <Image src="/brand/lockup.webp" className="mini-logo" width={151} height={34} priority alt="MADZONE" />
      <h1>Игры</h1>
    </header>
    {result?.status === "ok" ? <>
      {current.length ? <section className="mini-current" aria-label="Ваши активные игры">
        {current.map((game, index) => <JoinedGame game={game} first={index === 0} key={game.id} />)}
      </section> : <section className="mini-idle">
        <Image src="/images/shum.webp" alt="" width={100} height={80} />
        <div><h2>Пока нет активной игры</h2>
          <p>Когда начнётся игра с твоим экипажем, здесь появится вход в комнату.</p></div>
      </section>}
      <section className="mini-list" aria-labelledby="mini-fixtures">
        <h2 id="mini-fixtures">Афиша{home[0] ? ` · ${home[0].city.name}` : ""}</h2>
        {home.length ? <ul>{home.map(game => <Fixture game={game} key={game.id} />)}</ul>
          : <p className="mini-list-note">В твоём городе пока нет других игр.</p>}
        {!!remote.length && <details className="mini-other-cities">
          <summary><span>Другие города <small>{remote.length}</small></span><ChevronDown aria-hidden="true" /></summary>
          <ul>{remote.map(game => <Fixture game={game} key={game.id} />)}</ul>
        </details>}
      </section>
    </> : <section className="mini-idle">
      <Image src="/images/shum.webp" alt="" width={100} height={80} />
      <div><h2>{result?.status === "unavailable" ? "Афиша пока недоступна" : "Открой афишу из ШУМа"}</h2>
        <p>{result?.status === "unavailable" ? "Повтори загрузку, когда появится связь." : "Нужен подтверждённый профиль MADZONE."}</p>
        <Link className="mini-alt-link" href={result?.status === "unavailable" ? "/mini-app/games" : "/mini-app"} prefetch={false}>
          {result?.status === "unavailable" ? "Повторить загрузку" : "Вернуться ко входу"}
        </Link></div>
    </section>}
  </main>;
}
