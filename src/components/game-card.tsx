import Image from "next/image";
import Link from "next/link";
import { Icon } from "./icons";

export type GameStatus = "open" | "closed" | "registered" | "soon" | "active" | "finished" | "demo";

const statusNames: Record<GameStatus, string> = {
  open: "Регистрация открыта",
  closed: "Регистрация завершена",
  registered: "Вы в составе",
  soon: "Скоро старт",
  active: "В игре",
  finished: "Завершена",
  demo: "Демо",
};

export function GameCard({ title, status, image, href, date, time, teams, taskCount, action = "Подробнее" }: {
  title: string;
  status: GameStatus;
  image?: string;
  href: string;
  date?: string;
  time?: string;
  teams?: { registered: number; capacity: number };
  taskCount?: number;
  action?: string;
}) {
  return <article className="game-card" data-status={status} aria-label={title}>
    {image && <Image src={image} alt="" fill sizes="(max-width: 700px) 100vw, 580px" />}
    <div className="game-card-content">
      <div className="game-card-labels"><span className="game-type">Автоквест</span><span className="game-status">{statusNames[status]}</span></div>
      <h2>{title}</h2>
      {(date || time || teams || taskCount !== undefined) && <ul className="game-card-meta">
        {date && <li><Icon name="calendar" />{date}</li>}
        {time && <li><Icon name="clock" />{time}</li>}
        {teams && <li><Icon name="team" />Команды: {teams.registered} / {teams.capacity}</li>}
        {taskCount !== undefined && <li><Icon name="flag" />Заданий: {taskCount}</li>}
      </ul>}
      <Link href={href} className="button primary">{action}<Icon name="arrow" /></Link>
    </div>
  </article>;
}

export function GameCardSkeleton() {
  return <div className="game-card-skeleton" role="status">Загружаем игры…</div>;
}
