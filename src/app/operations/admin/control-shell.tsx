import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ChevronRight, Flag, Inbox, LayoutGrid, LogOut, MapPin, MoreHorizontal, NotebookText, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { PlayerMark } from "@/components/player-mark";
import type { ReactNode } from "react";
import { ControlViewport } from "./control-interactions";
import "./command-desk.css";

export const controlPages = {
  overview: { title: "Обзор", icon: LayoutGrid }, cities: { title: "Города и роли", icon: MapPin },
  players: { title: "Игроки", icon: UserRound }, requests: { title: "Заявки экипажей", icon: Inbox },
  teams: { title: "Экипажи", icon: UsersRound }, games: { title: "Игры", icon: Flag },
  game_review: { title: "Модерация игр", icon: ShieldCheck }, history: { title: "Журнал", icon: NotebookText },
  menu: { title: "Меню", icon: MoreHorizontal },
};
export type ControlSection = keyof typeof controlPages;
export const controlRoot = "/operations/admin";

export function controlUrl(section: ControlSection, fields: Record<string, string | undefined> = {}) {
  const query = new URLSearchParams({ section });
  for (const [key, value] of Object.entries(fields)) if (value) query.set(key, value);
  return `${controlRoot}?${query}`;
}

const platform = ["overview", "cities", "players", "requests", "teams", "games"] as const;
const governance = ["game_review", "history"] as const;
const mobile = ["overview", "requests", "games", "menu"] as const;

export function ControlShell({ section, nickname, requests, reviews, detail, children }: {
  section: ControlSection; nickname: string | null; requests: number; reviews: number;
  detail?: { title: string; back: string }; children: ReactNode;
}) {
  function navLink(item: ControlSection) {
    const { title, icon: Icon } = controlPages[item];
    const count = item === "requests" ? requests : item === "game_review" ? reviews : 0;
    return <Link key={item} href={controlUrl(item)} aria-current={section === item ? "page" : undefined}>
      <Icon aria-hidden="true" /><span>{title}</span>{count > 0 && <small>{count}</small>}
    </Link>;
  }
  function brand() {
    return <Link className="control-brand" href={controlUrl("overview")} aria-label="MADZONE · Обзор">
      <Image src="/brand/lockup.webp" alt="MADZONE" width={154} height={22} />
    </Link>;
  }
  return <main className="control" id="main" data-detail={Boolean(detail)}>
    <ControlViewport detail={Boolean(detail)} />
    <aside className="control-rail">
      <div className="control-rail-brand">{brand()}<small>CONTROL</small></div>
      <div className="control-identity"><span>MZ</span><div><strong>Командование</strong><small>Владелец платформы</small></div></div>
      <nav aria-label="Разделы Командования">
        <p>Платформа</p>{platform.map(navLink)}
        <p>Контроль</p>{governance.map(navLink)}
      </nav>
      <div className="control-rail-footer"><p><ShieldCheck size={15} /> 2FA подключена</p>
        <Link href="/account/settings"><PlayerMark nickname={nickname} /><span><strong>{nickname && `@${nickname}`}</strong><small>Владелец</small></span><MoreHorizontal size={17} /></Link>
      </div>
    </aside>
    <header className="control-top">
      <nav className="control-crumb" aria-label="Контекст"><Link href={controlUrl("overview")}>Командование</Link><ChevronRight />
        <strong>{controlPages[section].title}</strong>
      </nav>
      <div className="control-session"><span><ShieldCheck />Защищённая сессия</span><Link href="/account"><LogOut />В платформу</Link></div>
      <div className="control-mobile-head">{detail ? <><Link href={detail.back} scroll={false} aria-label="Назад" className="control-icon"><ArrowLeft /></Link>
        <strong>{detail.title}</strong></> : brand()}
        <Link href={controlUrl("menu")} className="control-icon" aria-label="Меню Командования"><MoreHorizontal /></Link>
      </div>
    </header>
    <div className="control-body">{children}</div>
    {!detail && <nav className="control-bottom" aria-label="Быстрые разделы Командования">
      {mobile.map(item => {
        const { icon: Icon, title } = controlPages[item];
        const active = item === "menu" ? !mobile.some(entry => entry !== "menu" && entry === section) : item === section;
        return <Link key={item} href={controlUrl(item)} aria-current={active ? "page" : undefined}><Icon />{item === "requests" ? "Очередь" : title}</Link>;
      })}
    </nav>}
  </main>;
}

export function ControlMenu() {
  return <><PageHeading title="Командование" subtitle="Владелец платформы" />
    <nav className="control-menu" aria-label="Меню Командования">
      {[...platform, ...governance].map(item => {
        const { title, icon: Icon } = controlPages[item];
        return <Link key={item} href={controlUrl(item)}><Icon /><strong>{title}</strong><ChevronRight /></Link>;
      })}
    </nav>
    <div className="control-note"><strong>2FA подключена</strong><small>Защищённая сессия</small></div>
    <Link href="/account" className="control-exit"><LogOut />В платформу</Link>
  </>;
}

export function PageHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <header className="control-heading"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</header>;
}
