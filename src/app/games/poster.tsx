"use client";

import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";

let origin: { path: string; rect: DOMRect; time: number; image?: string; started?: number } | undefined;

function motionEnabled() {
  return !document.documentElement.hasAttribute("data-economy") &&
    window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
}

// Reuse the poster the browser already has while the announcement streams in.
export function rememberPoster(event: MouseEvent) {
  origin = undefined;
  if (event.button || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey ||
      !(event.target instanceof Element) || !motionEnabled()) return;
  const link = event.target.closest<HTMLAnchorElement>(".game-card a");
  const rect = link?.closest(".game-card")?.getBoundingClientRect();
  if (rect && link && rect.bottom > 0 && rect.top < innerHeight) {
    const img = link.closest(".game-card")?.querySelector("img");
    origin = { path: link.pathname, rect, time: performance.now(), image: img?.complete ? img.currentSrc : undefined };
  }
}

export function PosterHero({ children, pending }: { children: ReactNode; pending?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const from = origin;
    if (!pending) origin = undefined;
    const hero = ref.current;
    if (!hero?.animate || from?.path !== location.pathname || performance.now() - from.time > 900 ||
        !motionEnabled()) return;

    if (from.image) {
      hero.style.backgroundImage = `url(${JSON.stringify(from.image)})`;
      hero.style.backgroundSize = "cover";
      hero.style.backgroundPosition = "59% 43%";
    }
    const now = performance.now();
    from.started ??= now;
    const elapsed = now - from.started;
    if (elapsed >= 300) return;
    const to = hero.getBoundingClientRect();
    if (!to.width || !to.height || to.bottom <= 0 || to.top >= innerHeight) return;
    const start = from.rect;
    const scale = Math.max(start.width / to.width, start.height / to.height);
    const x = start.left + start.width / 2 - to.left - to.width / 2;
    const y = start.top + start.height / 2 - to.top - to.height / 2;
    const dx = (to.width - start.width / scale) / 2;
    const dy = (to.height - start.height / scale) / 2;
    const animation = hero.animate([
      { transform: `translate(${x}px,${y}px) scale(${scale})`, clipPath: `inset(${dy}px ${dx}px round 20px)` },
      { transform: "none", clipPath: "inset(0px 0px round 0px)" },
    ], { duration: 300, delay: -elapsed, easing: "cubic-bezier(.2,.8,.2,1)" });
    const text = Array.from(hero.querySelectorAll<HTMLElement>(":scope > div"), el => el.animate(
      [{ opacity: 0 }, { opacity: 1 }], { delay: 85 - elapsed, duration: 170, fill: "backwards" },
    ));
    return () => {
      animation.cancel();
      text.forEach(item => item.cancel());
    };
  }, [pending]);
  return <header ref={ref} className="announcement-hero">{children}</header>;
}
