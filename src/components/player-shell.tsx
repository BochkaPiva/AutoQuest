"use client";

import { BackLink, useParentPath } from "./back-link";

export const playerSections = [
  { href: "/games", icon: "game", label: "Игры" },
  { href: "/rating", icon: "rating", label: "Рейтинг" },
  { href: "/team", icon: "team", label: "Команда" },
  { href: "/account", icon: "profile", label: "Профиль" },
] as const;

export function isProfileV2(pathname: string) {
  return /^\/account(?:\/(edit|arsenal|settings|notifications|shum|security|password|delete))?$/.test(pathname) || pathname.startsWith("/players/");
}

function ProfileBack({ path }: { path: string }) {
  const parent = useParentPath();
  switch (path) {
    case "/account": return parent === "/rating" ? <BackLink href="/rating" /> : null;
    case "/account/arsenal": return <BackLink href="/account" parents={["/team"]} />;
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

export function ProfileReturn({ path }: { path: string }) {
  return <div className="profile-return"><ProfileBack path={path} /></div>;
}
