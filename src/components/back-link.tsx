"use client";

import Link from "next/link";
import { restorePosition, scrollContainer } from "./navigation-scroll";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { signInUrl } from "@/lib/auth-destination";
import { workspaceFor } from "@/lib/workspace-path";
import { WorkspaceLink } from "./workspace-transition";

type Origin = { target: string; path: string; href: string; top: number };
const Origins = createContext<Origin[]>([]);

function returnAddress(path: string) {
  // Preserve only the login method and a validated destination when reading legal documents.
  if (path === "/sign-in") {
    const params = new URLSearchParams(location.search);
    const method = params.get("method") ?? "";
    const base = params.has("next") ? signInUrl(params.get("next")) : path;
    return ["login", "signup", "email", "recover"].includes(method)
      ? base + (params.has("next") ? "&" : "?") + "method=" + method : base;
  }
  const filters = /^\/(games|rating|team|operations)(\/|$)/.test(path) || path === "/account/arsenal";
  return path + (filters ? location.search : "") + location.hash;
}

// Keep list filters and scroll in this tab only. A direct visit uses the page's explicit parent.
export function ReturnNavigation({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [origins, setOrigins] = useState<Origin[]>([]);
  const restore = useRef<Origin | null>(null);

  useEffect(() => {
    function remember(event: MouseEvent) {
      if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target || link.hasAttribute("download") || link.origin !== location.origin) return;
      const path = location.pathname;
      const target = link.pathname;
      if (target === path) return;
      restore.current = null;
      if (link.hasAttribute("data-return")) {
        const origin = origins.find(entry => entry.target === path);
        if (origin && origin.href === target + link.search + link.hash) restore.current = origin;
        return;
      }
      if (!(path === "/sign-in" && target.startsWith("/legal/")) &&
          !/^\/(account|games|team|rating|operations|how-to-play|players)(\/|$)/.test(path)) return;
      if (!/^\/(account|games|team|operations|how-to-play|players|legal|demo)(\/|$)/.test(target)) return;
      // Top-level tabs start a new branch. A player's name in the standings is a detail link.
      if (target === "/account" && link.closest("nav")) {
        setOrigins([]);
        return;
      }
      const view = scrollContainer();
      const origin = { target, path, href: returnAddress(path), top: view instanceof HTMLElement ? view.scrollTop : view.scrollY };
      setOrigins(previous => {
        // Reopening an ancestor via a shortcut should not create a two-page loop.
        const current = previous.findIndex(entry => entry.target === path);
        const trail = previous.slice(0, current + 1);
        const ancestor = trail.findIndex(entry => entry.path === target);
        return ancestor >= 0 ? trail.slice(0, ancestor) : [...trail.slice(-15), origin];
      });
    }
    document.addEventListener("click", remember, true);
    return () => document.removeEventListener("click", remember, true);
  }, [origins]);

  useLayoutEffect(() => {
    const origin = restore.current;
    restore.current = null;
    if (!origin || origin.path !== pathname) return;
    return restorePosition(origin.top);
  }, [pathname]);

  return <Origins value={origins}>{children}</Origins>;
}

function useOrigin() {
  const pathname = usePathname();
  return useContext(Origins).find(entry => entry.target === pathname);
}

export function useParentPath() {
  return useOrigin()?.path;
}

export function BackLink({ href, parents = [], workspace = false, scroll, className = "", label, title, fromWorkspace }: {
  href: string; parents?: string[]; workspace?: boolean; scroll?: boolean; className?: string; label?: string; title?: string;
  fromWorkspace?: "platform" | "room";
}) {
  const origin = useOrigin();
  const matched = origin && (origin.path === href || parents.includes(origin.path) ||
    (fromWorkspace && workspaceFor(origin.path) === fromWorkspace));
  const saved = matched ? origin.href : href;
  const Anchor = workspace ? WorkspaceLink : Link;
  return <Anchor href={saved} data-return="" scroll={scroll} className={`mz-back ${className}`} aria-label={label}>
    <ArrowLeft size={17} aria-hidden="true" />Назад{title && <span>/ {title}</span>}
  </Anchor>;
}
