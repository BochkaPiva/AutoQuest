"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";
import { isEntryPath } from "@/lib/auth-destination";
import { House, Settings, Trophy, UserRound, UsersRound } from "lucide-react";
import { isProfileV2, PlayerBrand, playerSections } from "./player-shell";
import { useLayoutEffect, useRef, type CSSProperties } from "react";

const icons = { game: House, rating: Trophy, team: UsersRound, profile: UserRound };

function tabScrollContainer() {
  const content = document.querySelector<HTMLElement>(".app-content");
  return content && getComputedStyle(content).overflowY === "auto" ? content : window;
}

function PendingIndicator() {
  const { pending } = useLinkStatus();
  return pending ? <span className="bottom-nav-pending" aria-hidden="true" /> : null;
}

export function BottomNavigation() {
  const pathname = usePathname();
  const profileV2 = isProfileV2(pathname);
  const positions = useRef(new Map<string, number>());
  const tabDestination = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (tabDestination.current !== pathname) return;
    tabDestination.current = null;
    const position = positions.current.get(pathname) ?? 0;
    const restore = () => tabScrollContainer().scrollTo({ top: position, behavior: "instant" });
    const content = document.querySelector(".app-content");
    restore();
    if (!position || !content?.querySelector(".loading-skeleton")) return;
    const observer = new MutationObserver(() => {
      if (content.querySelector(".loading-skeleton")) return;
      restore();
      observer.disconnect();
    });
    observer.observe(content, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname]);
  if (isEntryPath(pathname) || pathname === "/demo" || /^\/games\/[^/]+\/room$/.test(pathname)
    || pathname === "/account/arsenal"
    || pathname.startsWith("/operations/builder/")) return null;

  const selected = playerSections.findIndex((item) =>
    item.href === pathname || pathname.startsWith(item.href + "/")
        || (item.href === "/games" && (pathname === "/how-to-play" || pathname.startsWith("/how-to-play/")))
        || (item.href === "/account" && (pathname.startsWith("/players/") || pathname === "/operations" || pathname.startsWith("/operations/"))));
  const designV2 = profileV2 || pathname === "/games" || pathname === "/team" || pathname === "/rating";
  return <nav className={`bottom-nav${designV2 ? " bottom-nav-v2" : ""}${profileV2 ? " player-sidebar" : ""}`}
    aria-label="Разделы MADZONE" style={{ "--active-tab": Math.max(selected, 0) } as CSSProperties}>
    {profileV2 && <PlayerBrand />}
    <span className="bottom-nav-slider" aria-hidden="true" hidden={!designV2 || selected < 0} />
    {playerSections.map((item, index) => {
      const SectionIcon = icons[item.icon];
      const current = selected === index;
      return <Link key={item.href} href={item.href} aria-current={current ? "page" : undefined} data-section={item.icon}
        scroll={designV2 ? false : undefined} onNavigate={() => {
          if (!designV2 || item.href === pathname) return;
          if (playerSections.some((section) => section.href === pathname)) {
            const scroll = tabScrollContainer();
            positions.current.set(pathname, scroll instanceof HTMLElement ? scroll.scrollTop : scroll.scrollY);
          }
          tabDestination.current = item.href;
        }}>
        {designV2 ? <SectionIcon aria-hidden="true" /> : <Icon name={item.icon} />}<span>{item.label}</span><PendingIndicator />
      </Link>;
    })}
    {profileV2 && <Link className="player-sidebar-settings" href="/account/settings"><Settings aria-hidden="true" />Настройки</Link>}
  </nav>;
}
