"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

function HeroPhoto({ desktop, mobile }: { desktop: string; mobile: string }) {
  return <picture className="landing-hero-photo">
    <source media="(min-width: 900px)" srcSet={desktop} sizes="100vw" />
    <img src="/images/landing-hero-mobile.webp" srcSet={mobile} sizes="100vw" alt="" width={940} height={1670}
      loading="eager" fetchPriority="high" decoding="async" onError={event => { event.currentTarget.hidden = true; }} />
  </picture>;
}

function HeroLayer({ layer, onLoad }: { layer: "plate" | "near"; onLoad: () => void }) {
  const image = `/images/landing-${layer}`;
  return <picture className={`landing-hero-${layer}`}>
    <source media="(min-width: 900px) and (hover: hover) and (prefers-reduced-motion: no-preference)"
      srcSet={`${image}-960.webp 960w, ${image}-1664.webp 1664w`} sizes="100vw" />
    <img alt="" width={1664} height={936} decoding="async" fetchPriority="low" onLoad={onLoad} />
  </picture>;
}

export function LandingHero({ desktop, mobile, children }: { desktop: string; mobile: string; children: ReactNode }) {
  const hero = useRef<HTMLElement>(null);
  const [requested, setRequested] = useState(false);
  const [loaded, setLoaded] = useState(0);

  useEffect(() => {
    const element = hero.current;
    if (!element || (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2)) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pointer = window.matchMedia("(min-width: 900px) and (hover: hover) and (pointer: fine)");
    let active = true;
    let frame = 0;
    let targetX = 0;
    let targetY = 0;
    let targetScroll = 0;
    let x = 0;
    let y = 0;
    let scroll = 0;

    function animate() {
      frame = 0;
      if (!element || preference.matches || !active) return;
      x += (targetX - x) * .16;
      y += (targetY - y) * .16;
      scroll += (targetScroll - scroll) * .18;
      element.style.setProperty("--hero-x", `${x.toFixed(2)}px`);
      element.style.setProperty("--hero-y", `${y.toFixed(2)}px`);
      element.style.setProperty("--hero-scroll", scroll.toFixed(3));
      if (Math.abs(targetX - x) + Math.abs(targetY - y) > .05 || Math.abs(targetScroll - scroll) > .002) schedule();
    }

    function schedule() {
      if (!frame && active && !preference.matches) frame = requestAnimationFrame(animate);
    }

    function move(event: PointerEvent) {
      if (!element || !pointer.matches || preference.matches || event.pointerType === "touch") return;
      setRequested(true);
      const bounds = element.getBoundingClientRect();
      targetX = ((event.clientX - bounds.left) / bounds.width - .5) * 40;
      targetY = ((event.clientY - bounds.top) / bounds.height - .5) * 32;
      schedule();
    }

    function center() {
      targetX = 0;
      targetY = 0;
      schedule();
    }

    function onScroll() {
      if (!element || !active) return;
      const bounds = element.getBoundingClientRect();
      targetScroll = Math.min(1, Math.max(0, -bounds.top / bounds.height));
      if (targetScroll > .025 && pointer.matches && !preference.matches) setRequested(true);
      schedule();
    }

    const visibility = new IntersectionObserver(([entry]) => {
      active = entry.isIntersecting;
      if (active) onScroll();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    });
    visibility.observe(element);
    preference.addEventListener("change", onScroll);
    element.addEventListener("pointermove", move, { passive: true });
    element.addEventListener("pointerleave", center);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      preference.removeEventListener("change", onScroll);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", center);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return <section ref={hero} className="landing-hero" aria-labelledby="landing-title" data-layered={loaded === 3}>
    <HeroPhoto desktop={desktop} mobile={mobile} />
    {requested && <>
      <HeroLayer layer="plate" onLoad={() => setLoaded(previous => previous | 1)} />
      <HeroLayer layer="near" onLoad={() => setLoaded(previous => previous | 2)} />
    </>}
    {children}
  </section>;
}

export function LandingStory({ photo, children }: { photo: string; children: ReactNode }) {
  const story = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = story.current;
    if (!section || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        section.dataset.revealed = "true";
        observer.disconnect();
      } else {
        section.dataset.revealed = "false";
      }
    }, { threshold: .12 });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return <section ref={story} className="landing-city" id="city" aria-labelledby="city-title">
    <div className="landing-city-photo" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- Prebuilt same-origin photograph. */}
      <img src="/images/landing-crew.webp" srcSet={photo} sizes="(width < 900px) 100vw, 75vw"
        alt="" width={1600} height={900} loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }} />
    </div>
    {children}
  </section>;
}
