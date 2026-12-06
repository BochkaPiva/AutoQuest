"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

const items = [
  { href: "/games", icon: "game", label: "Игры" },
  { href: "/rating", icon: "rating", label: "Рейтинг" },
  { href: "/team", icon: "team", label: "Команда" },
  { href: "/account", icon: "profile", label: "Профиль" },
] as const;

export function BottomNavigation() {
  const pathname = usePathname();
  if (pathname === "/demo") return null;

  return <nav className="bottom-nav" aria-label="Разделы MADZONE">
    {items.map((item) => {
      const current = item.href === pathname || (item.href === "/account" && pathname === "/sign-in");
      return <Link key={item.href} href={item.href} aria-current={current ? "page" : undefined} data-section={item.icon}>
        <Icon name={item.icon} /><span>{item.label}</span>
      </Link>;
    })}
  </nav>;
}
