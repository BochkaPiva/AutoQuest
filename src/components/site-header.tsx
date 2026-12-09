"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brand } from "./brand";
import { ThemeControl } from "./theme-control";
import { isEntryPath } from "@/lib/auth-destination";
import { isProfileV2, PlayerHeader } from "./player-shell";

export function SiteHeader() {
  const pathname = usePathname();
  if (isProfileV2(pathname)) return <PlayerHeader />;
  if (isEntryPath(pathname) || pathname === "/demo" || /^\/games\/[^/]+\/room$/.test(pathname)) return null;
  const operations = pathname === "/operations" || pathname.startsWith("/operations/");
  const profile = pathname === "/account" || pathname.startsWith("/account/") || pathname.startsWith("/players/");
  const hasMobileHeader = pathname === "/team" || pathname.startsWith("/games/") || operations || profile;

  return (
    <header className={`site-header frame${hasMobileHeader ? " hide-mobile-header" : ""}`}>
      <Brand />
      <nav className="header-actions" aria-label="Навигация">
        <Link className="nav-guide" href="/games" aria-current={pathname === "/games" || pathname.startsWith("/games/") ? "page" : undefined}>Игры</Link>
        <Link className="nav-guide" href="/rating" aria-current={pathname === "/rating" ? "page" : undefined}>Рейтинг</Link>
        <Link className="nav-guide" href="/team" aria-current={pathname === "/team" ? "page" : undefined}>Команда</Link>
        <Link className="nav-guide" href="/how-to-play" aria-current={pathname === "/how-to-play" || pathname.startsWith("/how-to-play/") ? "page" : undefined}>Как играть</Link>
        <ThemeControl />
        <Link className="header-login header-profile" href="/account"
          aria-current={profile || operations ? "page" : undefined}>Профиль</Link>
      </nav>
    </header>
  );
}
