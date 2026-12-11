"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings, UserRound } from "lucide-react";
import { Brand } from "./brand";
import { isEntryPath } from "@/lib/auth-destination";
import { isProfileV2, PlayerHeader } from "./player-shell";
import { workspaceFor } from "@/lib/workspace-path";
import { NotificationPanel } from "./notification-panel";
import { WorkspaceLink } from "./workspace-transition";

export function SiteHeader() {
  const pathname = usePathname();
  const space = workspaceFor(pathname);
  if (isEntryPath(pathname) || pathname === "/demo" || (space && space !== "platform" && space !== "settings")) return null;
  const profile = pathname === "/account" || pathname.startsWith("/account/") || pathname.startsWith("/players/");
  const games = pathname === "/games" || pathname.startsWith("/games/");
  const guide = pathname === "/how-to-play" || pathname.startsWith("/how-to-play/");
  const team = pathname === "/team" || pathname.startsWith("/team/");
  const playerTools = games || guide || profile || team || pathname === "/rating";
  const hasMobileHeader = team || pathname.startsWith("/games/") || profile;
  const ProfileLink = space === "settings" ? WorkspaceLink : Link;

  return <>
    <header className={`site-header frame${hasMobileHeader ? " hide-mobile-header" : ""}`}>
      <Brand />
      <nav className="header-actions" aria-label="Навигация">
        <Link className="nav-guide" href="/games" aria-current={games ? "page" : undefined}>Игры</Link>
        <Link className="nav-guide" href="/rating" aria-current={pathname === "/rating" ? "page" : undefined}>Рейтинг</Link>
        <Link className="nav-guide" href="/team" aria-current={team ? "page" : undefined}>Команда</Link>
        <Link className="nav-guide" href="/how-to-play" aria-current={guide ? "page" : undefined}>Как играть</Link>
        {playerTools && <div className="header-player-tools">
          <NotificationPanel className="header-utility" />
          {pathname === "/account" && <WorkspaceLink className="header-utility" aria-label="Настройки"
            href="/account/settings"><Settings aria-hidden="true" /></WorkspaceLink>}
        </div>}
        <ProfileLink className="header-profile" href="/account" aria-label="Профиль"
          aria-current={profile ? "page" : undefined}><UserRound aria-hidden="true" /><span>Профиль</span></ProfileLink>
      </nav>
    </header>
    {isProfileV2(pathname) && <PlayerHeader />}
  </>;
}
