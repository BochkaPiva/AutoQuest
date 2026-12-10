"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Settings, UserRound } from "lucide-react";
import { Brand } from "./brand";
import { ThemeControl } from "./theme-control";
import { isEntryPath } from "@/lib/auth-destination";
import { isProfileV2, PlayerHeader } from "./player-shell";

export function SiteHeader() {
  const pathname = usePathname();
  if (isEntryPath(pathname) || pathname === "/demo" || /^\/games\/[^/]+\/room$/.test(pathname)) return null;
  const operations = pathname === "/operations" || pathname.startsWith("/operations/");
  const profile = pathname === "/account" || pathname.startsWith("/account/") || pathname.startsWith("/players/");
  const games = pathname === "/games" || pathname.startsWith("/games/");
  const guide = pathname === "/how-to-play" || pathname.startsWith("/how-to-play/");
  const playerTools = games || guide || profile || pathname === "/team" || pathname === "/rating";
  const hasMobileHeader = pathname === "/team" || pathname.startsWith("/games/") || operations || profile;

  return <>
    <header className={`site-header frame${hasMobileHeader ? " hide-mobile-header" : ""}`}>
      <Brand />
      <nav className="header-actions" aria-label="Навигация">
        <Link className="nav-guide" href="/games" aria-current={games ? "page" : undefined}>Игры</Link>
        <Link className="nav-guide" href="/rating" aria-current={pathname === "/rating" ? "page" : undefined}>Рейтинг</Link>
        <Link className="nav-guide" href="/team" aria-current={pathname === "/team" ? "page" : undefined}>Команда</Link>
        <Link className="nav-guide" href="/how-to-play" aria-current={guide ? "page" : undefined}>Как играть</Link>
        {playerTools && <div className="header-player-tools">
          <Link className="header-utility" aria-label="Уведомления" href="/account/notifications"><Bell aria-hidden="true" /></Link>
          <Link className="header-utility" aria-label="Настройки" href="/account/settings"><Settings aria-hidden="true" /></Link>
        </div>}
        <ThemeControl />
        <Link className="header-profile" href="/account" aria-label="Профиль"
          aria-current={profile || operations ? "page" : undefined}><UserRound aria-hidden="true" /><span>Профиль</span></Link>
      </nav>
    </header>
    {isProfileV2(pathname) && <PlayerHeader />}
  </>;
}
