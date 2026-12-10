"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings, UserRound } from "lucide-react";
import { Brand } from "./brand";
import { ThemeControl } from "./theme-control";
import { isEntryPath } from "@/lib/auth-destination";
import { isProfileV2, PlayerHeader } from "./player-shell";
import { workspaceFor } from "@/lib/workspace-path";
import { NotificationPanel } from "./notification-panel";

export function SiteHeader() {
  const pathname = usePathname();
  const space = workspaceFor(pathname);
  if (isEntryPath(pathname) || pathname === "/demo" || (space && space !== "platform")) return null;
  const profile = pathname === "/account" || pathname.startsWith("/account/") || pathname.startsWith("/players/");
  const games = pathname === "/games" || pathname.startsWith("/games/");
  const guide = pathname === "/how-to-play" || pathname.startsWith("/how-to-play/");
  const playerTools = games || guide || profile || pathname === "/team" || pathname === "/rating";
  const hasMobileHeader = pathname === "/team" || pathname.startsWith("/games/") || profile;

  return <>
    <header className={`site-header frame${hasMobileHeader ? " hide-mobile-header" : ""}`}>
      <Brand />
      <nav className="header-actions" aria-label="Навигация">
        <Link className="nav-guide" href="/games" aria-current={games ? "page" : undefined}>Игры</Link>
        <Link className="nav-guide" href="/rating" aria-current={pathname === "/rating" ? "page" : undefined}>Рейтинг</Link>
        <Link className="nav-guide" href="/team" aria-current={pathname === "/team" ? "page" : undefined}>Команда</Link>
        <Link className="nav-guide" href="/how-to-play" aria-current={guide ? "page" : undefined}>Как играть</Link>
        {playerTools && <div className="header-player-tools">
          <NotificationPanel className="header-utility" />
          <Link className="header-utility" aria-label="Настройки" href="/account/settings"><Settings aria-hidden="true" /></Link>
        </div>}
        <ThemeControl />
        <Link className="header-profile" href="/account" aria-label="Профиль"
          aria-current={profile ? "page" : undefined}><UserRound aria-hidden="true" /><span>Профиль</span></Link>
      </nav>
    </header>
    {isProfileV2(pathname) && <PlayerHeader />}
  </>;
}
