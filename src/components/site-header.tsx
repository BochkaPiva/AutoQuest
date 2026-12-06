"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brand } from "./brand";
import { ThemeControl } from "./theme-control";

export function SiteHeader() {
  const pathname = usePathname();
  if (pathname === "/demo") return null;
  const isHome = pathname === "/";

  return (
    <header className="site-header frame">
      <Brand />
      <nav className="header-actions" aria-label="Навигация">
        <Link className="nav-guide" href="/games" aria-current={pathname === "/games" ? "page" : undefined}>Игры</Link>
        <Link className="nav-guide" href="/rating" aria-current={pathname === "/rating" ? "page" : undefined}>Рейтинг</Link>
        <Link className="nav-guide" href="/team" aria-current={pathname === "/team" ? "page" : undefined}>Команда</Link>
        <Link className="nav-guide" href="/#game">Как играть</Link>
        <ThemeControl />
        {isHome
          ? <Link className="header-login" href="/sign-in">Войти</Link>
          : <Link className="header-login header-profile" href="/account"
              aria-current={pathname === "/account" ? "page" : undefined}>Профиль</Link>}
      </nav>
    </header>
  );
}
