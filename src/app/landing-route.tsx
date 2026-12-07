"use client";

import { useEffect, useRef, useState } from "react";

const steps = [
  { title: "Собери экипаж", description: "Выбери игру и собери команду.", label: "СТАРТ", point: [96, 428], text: [61, 460] },
  { title: "Разгадай локацию", description: "Реши задание и открой следующую точку.", label: "ЗАГАДКА", point: [305, 244], text: [203, 222] },
  { title: "Найди код", description: "Введи его в игровой комнате и продолжи маршрут.", label: "КОД", point: [477, 215], text: [494, 247] },
  { title: "Доберись до финиша", description: "Заверши задания и узнай результат экипажа.", label: "ФИНИШ", point: [514, 85], text: [532, 80] },
] as const;

const route = [
  "M96 428 192 357 250 391 322 301 305 244",
  "M305 244 403 182 477 215",
  "M477 215 545 145 514 85",
];

export function LandingRoute() {
  const [active, setActive] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const manualScroll = useRef<number | null>(null);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
    let frame = 0;

    function locate() {
      frame = 0;
      const rows = list.current?.children;
      if (!desktop.matches || !rows) return;
      if (manualScroll.current !== null && Math.abs(window.scrollY - manualScroll.current) < 70) return;
      manualScroll.current = null;
      const first = rows[0].getBoundingClientRect();
      const last = rows[rows.length - 1].getBoundingClientRect();
      if (first.top >= window.innerHeight || last.bottom <= 0) return;
      const trigger = window.innerHeight * .74;
      let step = 0;
      for (let index = 1; index < rows.length; index += 1) {
        if (rows[index].getBoundingClientRect().top <= trigger) step = index;
      }
      setActive(step);
    }

    function queue() {
      if (!frame && desktop.matches) frame = requestAnimationFrame(locate);
    }

    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, []);

  return <div className="landing-route-layout">
    <ol ref={list} className="landing-steps">
      {steps.map(({ title, description }, index) => (
        <li key={title}>
          <button type="button" aria-pressed={active === index} aria-controls="landing-route-map"
            onClick={() => { manualScroll.current = window.scrollY; setActive(index); }}>
            <span className="landing-step-number">0{index + 1}</span>
            <span><strong>{title}</strong><small>{description}</small></span>
          </button>
        </li>
      ))}
    </ol>
    <figure className="landing-map" id="landing-route-map">
      <svg viewBox="0 0 640 500" role="img" aria-label="Условная схема пути от старта к загадке, коду и финишу">
        <g fill="none" stroke="#31383b" strokeWidth="2">
          <path d="M-26 75 250 30 380 160 690 135M-40 165 195 137 342 306 665 273M-24 256 193 237 290 360 660 328M-10 349 182 332 289 472 684 440M48-28 236 191 419 377 610 524M175-34 334 121 520 293 685 465M356-18 491 117 659 242M-34 477 96 359 290 200 466-24M116 529 222 410 418 345 616 170M123 71-23 193M378 524 521 420 691 378" />
          <path d="M-25 434 95 322 306 181 506 3M242-15 357 109 582 381 674 482" strokeWidth="6" />
          <path d="M-18 188C131 110 223 171 329 113S505 53 671 62" stroke="#272d2f" strokeWidth="22" />
        </g>
        {route.map((path, index) => <path className="landing-map-segment" key={path} d={path}
          pathLength="100" data-visible={active === null || active > index} />)}
        {steps.map(({ label, point: [x, y], text: [left, top] }, index) => (
          <g className="landing-map-stop" key={label} data-current={active === index}
            data-reached={active === null || active >= index}>
            <circle cx={x} cy={y} r={index === 3 ? 11 : 8} />
            <text x={left} y={top}>{label}</text>
          </g>
        ))}
      </svg>
      <p className="landing-map-label">Маршрут / Пример</p>
      <figcaption>Схема, не реальная карта</figcaption>
    </figure>
  </div>;
}
