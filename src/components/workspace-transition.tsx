"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useTransition,
  type ComponentProps, type ReactNode,
} from "react";
import { workspaceFor } from "@/lib/workspace-path";
import { coverSweep, revealSweep, shiftProgress, shiftTiming } from "./z-sweep";
import { WorkspaceLoadingSignal } from "./workspace-loading";

type Navigate = (anchor: HTMLAnchorElement, resume: boolean) => boolean;
const WorkspaceContext = createContext<Navigate | null>(null);

export function WorkspaceLink({ resume = false, onNavigate, ...props }: ComponentProps<typeof Link> & { resume?: boolean }) {
  const navigate = useContext(WorkspaceContext);
  const anchor = useRef<HTMLAnchorElement>(null);
  return <Link {...props} ref={anchor} data-workspace-link="" onNavigate={event => {
    let blocked = false;
    onNavigate?.({ preventDefault() { blocked = true; event.preventDefault(); } });
    if (!blocked && anchor.current && navigate?.(anchor.current, resume)) event.preventDefault();
  }} />;
}

export function AuthWorkspaceArrival({ href }: { href: string }) {
  const navigate = useContext(WorkspaceContext);
  const anchor = useRef<HTMLAnchorElement>(null);
  const started = useRef(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (started.current || !anchor.current) return;
      started.current = true;
      navigate?.(anchor.current, false);
    });
    return () => cancelAnimationFrame(frame);
  }, [navigate]);
  return <Link ref={anchor} className="button secondary" href={href}>Открыть MADZONE</Link>;
}

function scrollContainer() {
  const content = document.querySelector<HTMLElement>(".app-content");
  return content && getComputedStyle(content).overflowY === "auto" ? content : window;
}

function focusWorkspace() {
  const main = document.querySelector<HTMLElement>("#main");
  if (!main || main.hasAttribute("data-workspace-loading") || main.querySelector(".loading-skeleton")) return false;
  const heading = [...main.querySelectorAll<HTMLElement>("h1,[data-workspace-heading]")]
    .find(element => element.getClientRects().length > 0) ?? main;
  if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  return document.activeElement === heading;
}

type Shift = {
  source: string;
  destination: URL;
  stop: (reason?: string) => void;
  arrived?: boolean;
};

const reducedMotion = "(prefers-reduced-motion: reduce)";
const slowMessage = "Пространство ещё загружается…";

export function WorkspaceTransition({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, beginNavigation] = useTransition();
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const cover = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const logo = useRef<HTMLSpanElement>(null);
  const shift = useRef<Shift | null>(null);
  const awaiting = useRef(false);
  const focusOnArrival = useRef<string | null>(null);
  const cancelFocus = useRef<(() => void) | null>(null);
  const retreat = useRef<{ href: string; top: number } | null>(null);
  const previous = useRef(pathname);
  const nextScroll = useRef<number | null>(null);

  const focusWhenReady = useCallback(() => {
    cancelFocus.current?.();
    const app = document.querySelector(".app-content");
    if (!app || focusWorkspace()) return;
    const observer = new MutationObserver(() => { if (focusWorkspace()) clear(); });
    const timer = window.setTimeout(clear, 8000);
    function clear() {
      observer.disconnect();
      window.clearTimeout(timer);
      cancelFocus.current = null;
    }
    cancelFocus.current = clear;
    observer.observe(app, { childList: true, subtree: true });
  }, []);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    if (from === pathname) return;
    cancelFocus.current?.();
    const focusHere = focusOnArrival.current === pathname;
    focusOnArrival.current = null;
    delete document.documentElement.dataset.mzOutgoing;
    const current = shift.current;
    if (current) {
      if (pathname === current.destination.pathname) current.arrived = true;
      else if (pathname !== current.source) current.stop();
    }
    if (nextScroll.current !== null) {
      scrollContainer().scrollTo({ top: nextScroll.current, behavior: "instant" });
      nextScroll.current = null;
    }
    if (!workspaceFor(pathname)) retreat.current = null;
    if (focusHere && !current) {
      const frame = requestAnimationFrame(focusWhenReady);
      return () => cancelAnimationFrame(frame);
    }
    if (current || awaiting.current || matchMedia(reducedMotion).matches ||
      workspaceFor(from) !== workspaceFor(pathname) || !workspaceFor(pathname)) return;
    const main = document.querySelector<HTMLElement>("#main");
    const tabs = ["/games", "/team", "/rating", "/account"];
    const peer = tabs.includes(from) && tabs.includes(pathname);
    const back = pathname.split("/").length < from.split("/").length;
    const animation = main?.animate([
      { opacity: peer ? .86 : .82, translate: peer ? "0 0" : `${back ? -8 : 8}px 0` },
      { opacity: 1, translate: "0 0" },
    ], { duration: peer ? 180 : 205, easing: "cubic-bezier(.22, 1, .36, 1)" });
    return () => animation?.cancel();
  }, [pathname, focusWhenReady]);

  useEffect(() => {
    if (!pending && awaiting.current) {
      awaiting.current = false;
      const clear = window.setTimeout(() => {
        delete document.documentElement.dataset.mzOutgoing;
        setNotice(current => current?.text === slowMessage ? null : current);
      }, 0);
      return () => window.clearTimeout(clear);
    }
  }, [pending, pathname]);

  useEffect(() => {
    const stop = () => {
      shift.current?.stop();
      focusOnArrival.current = null;
      cancelFocus.current?.();
      delete document.documentElement.dataset.mzOutgoing;
    };
    window.addEventListener("popstate", stop);
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("popstate", stop);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, []);

  const navigate: Navigate = (anchor, resume) => {
    if (shift.current || awaiting.current) return true;
    const original = new URL(anchor.href);
    const start = workspaceFor(pathname);
    const end = workspaceFor(original.pathname);
    const authArrival = pathname === "/auth/complete";
    if (original.origin !== location.origin || (!start && !authArrival) || (!end && !authArrival) || (start && start === end)) return false;
    const remembered = resume && end === "platform" ? retreat.current : null;
    const destination = remembered ? new URL(remembered.href, location.origin) : original;
    if (!navigator.onLine) {
      setNotice({ text: "Нет связи. Повтори переход после подключения.", error: true });
      return true;
    }
    if (start === "platform" && end !== "room" && end !== "settings") {
      const scroll = scrollContainer();
      retreat.current = { href: location.pathname + location.search + location.hash,
        top: scroll instanceof HTMLElement ? scroll.scrollTop : scroll.scrollY };
    }

    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(3250)]);
    let allowed = end === "platform" || (authArrival && !end);
    let state: "cover" | "brand" | "reveal" = "cover";
    let committed = false;
    let frame = 0;
    let watchdog = 0;
    let epoch = performance.now();
    let brandOpacity = 0;
    const sheet = cover.current;
    const mark = logo.current;
    const drawing = canvas.current;
    const context = drawing?.getContext("2d");
    const motion = matchMedia(reducedMotion);
    const button = anchor.getBoundingClientRect();
    const radius = Number.parseFloat(getComputedStyle(anchor).borderTopLeftRadius) || 5;
    const color = getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim();
    const animate = !motion.matches && Boolean(sheet && mark && drawing && context?.roundRect);
    const app = document.querySelector<HTMLElement>(".app-content");
    const nav = document.querySelector<HTMLElement>("body > .bottom-nav");
    const skip = document.querySelector<HTMLElement>(".skip-link");

    function unlock() {
      if (app) app.inert = false;
      if (nav) nav.inert = false;
      if (skip) skip.inert = false;
      delete anchor.dataset.workspacePress;
      document.documentElement.removeAttribute("data-mz-shifting");
    }

    function stop(reason?: string) {
      if (shift.current !== operation) return;
      shift.current = null;
      controller.abort();
      window.cancelAnimationFrame(frame);
      window.clearTimeout(watchdog);
      window.removeEventListener("resize", viewportChanged);
      window.visualViewport?.removeEventListener("resize", viewportChanged);
      motion.removeEventListener("change", motionChanged);
      document.removeEventListener("keydown", cancel);
      document.removeEventListener("visibilitychange", visibility);
      if (sheet) {
        if (!sheet.hidden) sheet.hidden = true;
        delete sheet.dataset.phase;
      }
      if (mark) mark.style.opacity = "0";
      unlock();
      if (animate && committed && !operation.arrived && awaiting.current && location.pathname === operation.source) {
        document.documentElement.dataset.mzOutgoing = "";
      } else {
        delete document.documentElement.dataset.mzOutgoing;
      }
      if (!committed) nextScroll.current = null;
      if (committed && operation.arrived) focusWhenReady();
      else if (!committed) anchor.focus({ preventScroll: true });
      if (reason) setNotice({ text: reason, error: true });
      else if (committed && !operation.arrived && awaiting.current) setNotice({ text: slowMessage });
      else setNotice(null);
    }

    const operation: Shift = { source: pathname, destination, stop };
    shift.current = operation;

    function commit() {
      if (committed || !allowed || shift.current !== operation) return;
      committed = true;
      if (remembered) nextScroll.current = remembered.top;
      awaiting.current = true;
      focusOnArrival.current = destination.pathname;
      const href = destination.pathname + destination.search + destination.hash;
      beginNavigation(() => authArrival ? router.replace(href) : router.push(href, { scroll: !remembered }));
    }

    function cancel(event: KeyboardEvent) {
      if (event.key === "Escape") stop();
    }

    function visibility() { if (document.hidden) stop(); }
    function motionChanged() { if (motion.matches) { commit(); stop(); } }

    let width = 0, height = 0;
    function sizeCanvas() {
      if (!sheet || !drawing || !context) return;
      width = sheet.clientWidth;
      height = sheet.clientHeight;
      const density = Math.min(1.75, window.devicePixelRatio || 1, Math.sqrt(3_200_000 / Math.max(1, width * height)));
      drawing.width = Math.ceil(width * density);
      drawing.height = Math.ceil(height * density);
      context.setTransform(drawing.width / Math.max(1, width), 0, 0, drawing.height / Math.max(1, height), 0, 0);
    }
    function viewportChanged() {
      if (sheet && width === sheet.clientWidth && height === sheet.clientHeight) return;
      if (allowed) commit();
      stop();
    }
    function paint(now: number) {
      if (shift.current !== operation || !context || !mark || !sheet) return;
      const elapsed = now - epoch;
      const geometry = { width, height, button, radius, reverse: end === "platform" };
      context.clearRect(0, 0, width, height);
      context.fillStyle = color;
      context.strokeStyle = color;
      if (state === "cover") {
        const progress = shiftProgress(elapsed - shiftTiming.press, shiftTiming.cover);
        if (elapsed >= shiftTiming.press) coverSweep(context, geometry, progress);
        if (progress === 1) {
          state = "brand";
          sheet.dataset.phase = "covered";
          epoch = now;
          commit();
        }
      } else if (state === "brand") {
        context.fillRect(0, 0, width, height);
        const progress = shiftProgress(elapsed, shiftTiming.brand);
        brandOpacity = 1 - (1 - progress) ** 3;
        mark.style.opacity = String(brandOpacity);
        mark.style.scale = String(.9 + .16 * progress);
        if (elapsed >= shiftTiming.brand && (operation.arrived || elapsed >= shiftTiming.wait)) {
          if (!operation.arrived) {
            document.documentElement.dataset.mzOutgoing = "";
            if (committed) setNotice({ text: slowMessage });
          }
          state = "reveal";
          sheet.dataset.phase = "revealing";
          epoch = now;
        }
      } else {
        const progress = shiftProgress(elapsed, shiftTiming.reveal);
        revealSweep(context, geometry, progress);
        mark.style.opacity = String(brandOpacity * (1 - shiftProgress(progress, .43)));
        if (progress === 1) {
          if (!allowed) {
            if (sheet) sheet.hidden = true;
            unlock();
            setNotice({ text: "Проверяем доступ…" });
          } else {
            commit();
            stop();
          }
          return;
        }
      }
      frame = requestAnimationFrame(paint);
    }

    setNotice(null);
    watchdog = window.setTimeout(() => {
      stop(committed ? undefined : "Не удалось открыть пространство. Попробуй ещё раз.");
    }, 3650);
    document.addEventListener("keydown", cancel);
    document.addEventListener("visibilitychange", visibility);
    motion.addEventListener("change", motionChanged);
    if (animate && sheet) {
      sheet.hidden = false;
      sheet.dataset.phase = "covering";
      document.documentElement.dataset.mzShifting = "";
      anchor.dataset.workspacePress = "";
      if (app) app.inert = true;
      if (nav) nav.inert = true;
      if (skip) skip.inert = true;
      sizeCanvas();
      window.addEventListener("resize", viewportChanged);
      window.visualViewport?.addEventListener("resize", viewportChanged);
      frame = requestAnimationFrame(paint);
    } else if (allowed) {
      commit();
      stop();
    }

    if (!allowed) {
      void fetch(`/api/workspace-access?path=${encodeURIComponent(destination.pathname)}`, { cache: "no-store", signal })
        .then(response => {
          if (shift.current !== operation) return;
          if (!response.ok) {
            stop(response.status === 401 ? "Войди снова, чтобы открыть это пространство."
              : response.status === 403 ? "У тебя нет доступа к этому пространству."
                : "Не удалось проверить доступ. Попробуй ещё раз.");
            return;
          }
          allowed = true;
          if (!animate || sheet?.hidden || state === "brand") {
            commit();
            if (!animate || sheet?.hidden) stop();
          }
        }).catch(() => {
          if (shift.current === operation) stop("Не удалось проверить доступ. Проверь связь и повтори.");
        });
    }
    return true;
  };

  return <WorkspaceContext value={navigate}>
    {children}
    <div ref={cover} className="workspace-shift" hidden aria-hidden="true">
      <canvas ref={canvas} />
      <span ref={logo} className="workspace-shift-mark"><Image src="/brand/lockup-mono.webp" alt="" width={284} height={35} loading="eager" /></span>
    </div>
    <div role="status" className={notice?.text === slowMessage ? "workspace-loading" : notice ? "workspace-notice" : "visually-hidden"}
      data-error={notice?.error || undefined}>
      {notice?.text === slowMessage ? <WorkspaceLoadingSignal message={notice.text} /> : <>
        {notice?.text}
        {notice?.error && <button type="button" className="icon-button" aria-label="Закрыть сообщение"
          onClick={() => setNotice(null)}>×</button>}
      </>}
    </div>
  </WorkspaceContext>;
}
