import Image from "next/image";
import Link from "next/link";
import type { GameKind, LinkedGame } from "@/lib/game-registration";
import { Icon } from "./icons";

export type GameStatus = "open" | "closed" | "registered" | "soon" | "active" | "finished" | "demo" | "preview";

const statusNames: Record<GameStatus, string> = {
  open: "Регистрация открыта",
  closed: "Регистрация завершена",
  registered: "Вы в составе",
  soon: "Скоро старт",
  active: "В игре",
  finished: "Завершена",
  demo: "Демо",
  preview: "Предпросмотр",
};

export function GameCard({ title, status, image, href, date, time, location, teams, taskCount, action, summary, gameKind, mainGame }: {
  gameKind?: GameKind;
  mainGame?: LinkedGame | null;
  title: string;
  status?: GameStatus;
  image: string;
  href: string;
  summary?: string;
  date?: string;
  time?: string;
  location?: string;
  teams?: { registered: number; capacity: number };
  taskCount?: number;
  action?: string;
}) {
  return <article className="game-card" data-status={status} data-kind={gameKind}
    data-action={action ? true : undefined} aria-label={title}>
    <Image src={image} alt="" fill sizes="(max-width: 700px) 100vw, (max-width: 1280px) 50vw, 590px" />
    <div className="game-card-content">
      <div className="game-card-labels"><span className="game-type">{gameKind === "prequel" ? "Приквел" : gameKind === "main" ? "Основная игра" : "Автоквест"}</span>{status && <span className="game-status">{statusNames[status]}</span>}</div>
      {status === "preview" && mainGame && <p>К игре «{mainGame.title}»</p>}
      <h2>{title}</h2>
      {(date || time || location || teams || taskCount !== undefined) && <ul className="game-card-meta">
        {location && <li><Icon name="pin" />{location}</li>}
        {date && <li><Icon name="calendar" />{date}</li>}
        {time && <li><Icon name="clock" />{time}</li>}
        {teams && <li><Icon name="team" />Команды: {teams.registered} / {teams.capacity}</li>}
        {taskCount !== undefined && <li><Icon name="flag" />Заданий: {taskCount}</li>}
      </ul>}
      {summary && <p>{summary}</p>}
      <Link href={href} prefetch={false} className="button primary" aria-label={action ?? `Подробнее об игре «${title}»`}>
        <span>{action ?? "Подробнее"}</span><Icon name="arrow" />
      </Link>
    </div>
  </article>;
}
