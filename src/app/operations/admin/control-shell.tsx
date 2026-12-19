import Image from "next/image";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { Bell, ChevronRight, Flag, Inbox, LayoutGrid, MapPin, MoreHorizontal, NotebookText, Route, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { commandNotificationsPath } from "@/lib/command-notifications";
import { WorkspaceLink } from "@/components/workspace-transition";
import { WorkspaceExit } from "@/components/workspace-exit";
import type { CSSProperties, ReactNode } from "react";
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

const mobile = ["overview", "requests", "games", "menu"] as const;

export function ControlShell({ section, requests, reviews, detail, children }: {
  section: ControlSection; nickname: string | null; requests: number; reviews: number;
  detail?: { title: string; back: string }; children: ReactNode;
}) {
  const activeTab = section === "game_review" ? "requests" : mobile.find(item => item === section) ?? "menu";
  const selectedTab = mobile.indexOf(activeTab);
  function navLink(item: typeof mobile[number]) {
    const { title, icon: Icon } = controlPages[item];
    const count = item === "requests" ? requests + reviews : 0;
    return <Link key={item} href={controlUrl(item)} aria-current={activeTab === item ? "page" : undefined}>
      <Icon aria-hidden="true" /><span>{item === "requests" ? "Очередь" : title}</span>{count > 0 && <small>{count}</small>}
    </Link>;
  }
  function brand() {
    return <Link className="control-brand" href={controlUrl("overview")} aria-label="MADZONE · Обзор">
      <Image src="/brand/lockup.webp" alt="MADZONE" width={154} height={22} />
    </Link>;
  }
  return <main className="control control-workspace" id="main" data-detail={Boolean(detail)}>
    <ControlViewport detail={Boolean(detail)} />
    <aside className="control-rail">
      <nav aria-label="Разделы Командования">
        {mobile.map(navLink)}
      </nav>
    </aside>
    <header className="control-top">
      <div className="control-top-identity">
        {detail ? <><BackLink href={detail.back} parents={["/operations/admin"]} scroll={false} />
          <strong>{detail.title}</strong></> : section !== activeTab ? <BackLink href={controlUrl(activeTab)} /> : brand()}
      </div>
      <WorkspaceExit />
    </header>
    <div className="control-body">{children}</div>
    {!detail && <nav className="control-bottom" aria-label="Быстрые разделы Командования"
      style={{ "--active-tab": selectedTab } as CSSProperties}>
      <span className="workspace-tab-slider" aria-hidden="true" />
      {mobile.map(navLink)}
    </nav>}
  </main>;
}

export function ControlMenu() {
  function links(items: ControlSection[]) {
    return items.map(item => {
      const { title, icon: Icon } = controlPages[item];
      return <Link key={item} href={controlUrl(item)}><Icon aria-hidden="true" /><strong>{title}</strong><ChevronRight aria-hidden="true" /></Link>;
    });
  }
  return <><PageHeading title="Командование" />
    <nav className="control-menu" aria-label="Меню Командования">
      <section><h2>Платформа</h2><div>{links(["cities", "players", "teams"])}</div></section>
      <section><h2>Игры и заявки</h2><div>
        <WorkspaceLink href="/operations/builder"><Route aria-hidden="true" /><strong>Конструктор игр</strong><ChevronRight aria-hidden="true" /></WorkspaceLink>
        <Link href="/operations/admin?section=locations"><MapPin aria-hidden="true" /><strong>База локаций</strong><ChevronRight aria-hidden="true" /></Link>
        {links(["game_review", "requests"])}
      </div></section>
      <section><h2>Связь и журнал</h2><div>
        <Link href={commandNotificationsPath}><Bell aria-hidden="true" /><strong>Уведомления</strong><ChevronRight aria-hidden="true" /></Link>
        {links(["history"])}
      </div></section>
    </nav>
  </>;
}

export function PageHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <header className="control-heading"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</header>;
}
