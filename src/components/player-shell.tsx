"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings } from "lucide-react";
import { BackLink, useParentPath } from "./back-link";
import { NotificationPanel } from "./notification-panel";
import { WorkspaceLink } from "./workspace-transition";

export const playerSections = [
  { href: "/games", icon: "game", label: "Игры" },
  { href: "/rating", icon: "rating", label: "Рейтинг" },
  { href: "/team", icon: "team", label: "Команда" },
  { href: "/account", icon: "profile", label: "Профиль" },
] as const;

export function isProfileV2(pathname: string) {
  return /^\/account(?:\/(edit|settings|notifications|shum|security|password|delete))?$/.test(pathname) || pathname.startsWith("/players/");
}

export function PlayerBrand() {
  return <Link className="player-shell-brand" href="/games" aria-label="MADZONE, афиша игр">
    <Image src="/brand/lockup.webp" alt="" width={151} height={19} />
  </Link>;
}

function ProfileBack({ path }: { path: string }) {
  const parent = useParentPath();
  switch (path) {
    case "/account": return parent === "/rating" ? <BackLink href="/rating" /> : <PlayerBrand />;
    case "/account/settings": return <BackLink href="/account" workspace />;
    case "/account/edit": return <BackLink href="/account" parents={["/account/settings"]} />;
    case "/account/notifications": return <BackLink href="/account/settings" fromWorkspace="platform" />;
    case "/account/security": return <BackLink href="/account/settings" />;
    case "/account/password":
    case "/account/delete": return <BackLink href="/account/security" />;
    case "/account/shum": return <BackLink href="/account" parents={["/account/notifications", "/team"]} fromWorkspace="room" />;
    default: return <BackLink href="/team" parents={["/rating", "/account"]} />;
  }
}

export function PlayerHeader() {
  const pathname = usePathname();
  return <header className="player-shell-header" aria-label="Профиль и настройки">
    <ProfileBack path={pathname} />
    <div className="player-shell-actions">
      <NotificationPanel className="player-shell-icon" />
      {pathname === "/account" && <WorkspaceLink className="player-shell-icon" aria-label="Настройки"
        href="/account/settings"><Settings aria-hidden="true" /></WorkspaceLink>}
    </div>
  </header>;
}
