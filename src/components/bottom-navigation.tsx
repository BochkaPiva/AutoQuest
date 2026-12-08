"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";
import { isEntryPath } from "@/lib/auth-destination";

const items = [
  { href: "/games", icon: "game", label: "Игры" },
  { href: "/rating", icon: "rating", label: "Рейтинг" },
  { href: "/team", icon: "team", label: "Команда" },
  { href: "/account", icon: "profile", label: "Профиль" },
] as const;

function PendingIndicator() {
  const { pending } = useLinkStatus();
  return pending ? <span className="bottom-nav-pending" aria-hidden="true" /> : null;
}

export function BottomNavigation() {
  const pathname = usePathname();
  if (isEntryPath(pathname) || pathname === "/demo" || /^\/games\/[^/]+\/room$/.test(pathname)
    || /^\/account\/(edit|settings|arsenal)$/.test(pathname) || pathname.startsWith("/players/")
    || pathname.startsWith("/operations/builder/")) return null;

  return <nav className="bottom-nav" aria-label="Разделы MADZONE">
    {items.map((item) => {
      const current = item.href === pathname || pathname.startsWith(item.href + "/")
        || (item.href === "/games" && pathname === "/how-to-play")
        || (item.href === "/account" && (pathname === "/operations" || pathname.startsWith("/operations/")));
      return <Link key={item.href} href={item.href} aria-current={current ? "page" : undefined} data-section={item.icon}>
        <Icon name={item.icon} /><span>{item.label}</span><PendingIndicator />
      </Link>;
    })}
  </nav>;
}
