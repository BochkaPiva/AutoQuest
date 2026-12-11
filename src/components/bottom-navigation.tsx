"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isEntryPath } from "@/lib/auth-destination";
import { House, Trophy, UserRound, UsersRound } from "lucide-react";
import { playerSections } from "./player-shell";
import { workspaceFor } from "@/lib/workspace-path";
import { useLayoutEffect, useRef, type CSSProperties } from "react";

const icons = { game: House, rating: Trophy, team: UsersRound, profile: UserRound };

function tabScrollContainer() {
  const content = document.querySelector<HTMLElement>(".app-content");
  return content && getComputedStyle(content).overflowY === "auto" ? content : window;
}

export function BottomNavigation() {
  const pathname = usePathname();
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
  const space = workspaceFor(pathname);
  if (isEntryPath(pathname) || pathname === "/demo" || pathname === "/account/arsenal" ||
    (space && space !== "platform" && space !== "settings")) return null;

  const selected = playerSections.findIndex((item) =>
    item.href === pathname || pathname.startsWith(item.href + "/")
        || (item.href === "/games" && (pathname === "/how-to-play" || pathname.startsWith("/how-to-play/")))
        || (item.href === "/account" && pathname.startsWith("/players/")));
  return <nav className="bottom-nav bottom-nav-v2"
    aria-label="Разделы MADZONE" style={{ "--active-tab": Math.max(selected, 0) } as CSSProperties}>
    <span className="bottom-nav-slider" aria-hidden="true" hidden={selected < 0} />
    {playerSections.map((item, index) => {
      const SectionIcon = icons[item.icon];
      const current = selected === index;
      return <Link key={item.href} href={item.href} aria-current={current ? "page" : undefined} data-section={item.icon}
        scroll={false} onNavigate={event => {
          if (item.href === pathname) { event.preventDefault(); return; }
          if (playerSections.some((section) => section.href === pathname)) {
            const scroll = tabScrollContainer();
            positions.current.set(pathname, scroll instanceof HTMLElement ? scroll.scrollTop : scroll.scrollY);
          }
          tabDestination.current = item.href;
        }}>
        <SectionIcon aria-hidden="true" /><span>{item.label}</span>
      </Link>;
    })}
  </nav>;
}
