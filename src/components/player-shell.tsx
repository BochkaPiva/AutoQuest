"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, Settings } from "lucide-react";
import { NotificationPanel } from "./notification-panel";
import { WorkspaceLink } from "./workspace-transition";

export const playerSections = [
  { href: "/games", icon: "game", label: "Игры" },
  { href: "/rating", icon: "rating", label: "Рейтинг" },
  { href: "/team", icon: "team", label: "Команда" },
  { href: "/account", icon: "profile", label: "Профиль" },
] as const;

export function isProfileV2(pathname: string) {
  return /^\/account(?:\/(edit|settings|notifications|shum|security|delete))?$/.test(pathname) || pathname.startsWith("/players/");
}

export function PlayerBrand() {
  return <Link className="player-shell-brand" href="/games" aria-label="MADZONE, афиша игр">
    <Image src="/brand/lockup.webp" alt="" width={151} height={19} />
  </Link>;
}

export function PlayerHeader() {
  const pathname = usePathname();
  return <header className="player-shell-header" aria-label="Профиль и настройки">
    {pathname === "/account" ? <PlayerBrand /> :
      pathname === "/account/settings" ? <WorkspaceLink className="player-shell-back" href="/account">
        <ChevronLeft aria-hidden="true" />Профиль</WorkspaceLink> :
      pathname === "/account/security" ? <Link className="player-shell-back" href="/account/settings">
        <ChevronLeft aria-hidden="true" />Настройки</Link> :
      pathname === "/account/delete" ? <Link className="player-shell-back" href="/account/security">
        <ChevronLeft aria-hidden="true" />Безопасность</Link> :
      <Link className="player-shell-back" href="/account"><ChevronLeft aria-hidden="true" />Профиль</Link>}
    <div className="player-shell-actions">
      <NotificationPanel className="player-shell-icon" />
      {pathname === "/account" && <WorkspaceLink className="player-shell-icon" aria-label="Настройки"
        href="/account/settings"><Settings aria-hidden="true" /></WorkspaceLink>}
    </div>
  </header>;
}
