import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { gameCover } from "@/lib/game-covers";
import { gameDate, gameTime, type Announcement, type LinkedGame } from "@/lib/game-registration";

export function LinkedGameLink({ game, linked, main }: {
  game: Announcement; linked: LinkedGame; main: boolean;
}) {
  return <Link className="linked-game" href={`/games/${linked.id}`}>
    <Image src={gameCover(linked).src} alt="" fill sizes="(max-width: 700px) 100vw, 560px" />
    <span>
      <small>{main ? "Основная игра" : "Приквел"} · <time dateTime={linked.startsAt}>
        {gameDate(game, linked.startsAt)}, {gameTime(game, linked.startsAt)}
      </time></small>
      <strong>{linked.title}</strong>
    </span>
    <ChevronRight aria-hidden="true" />
  </Link>;
}
