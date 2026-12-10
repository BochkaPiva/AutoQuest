"use client";

import Link from "next/link";
import { ArrowDownToLine, Check, ChevronDown, CircleHelp, MapPin, Search, X } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import styles from "./rating.module.css";

function RatingSheet({ label, button, title, children, className, onClose }: {
  label: string;
  button: ReactNode;
  title: string;
  children: ReactNode;
  className: string;
  onClose?: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  return <>
    <button className={className} type="button" aria-label={label} aria-haspopup="dialog" aria-controls={id} ref={trigger}
      onClick={() => {
        dialog.current?.showModal();
        heading.current?.focus({ preventScroll: true });
      }}>{button}</button>
    <dialog className={styles.sheet} ref={dialog} id={id} aria-labelledby={`${id}-heading`}
      onClose={() => {
        onClose?.();
        trigger.current?.focus({ preventScroll: true });
      }}
      onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}>
      <div className={styles.sheetBody}>
        <header className={styles.sheetHeader}>
          <h2 id={`${id}-heading`} ref={heading} tabIndex={-1}>{title}</h2>
          <button type="button" className={styles.iconButton} aria-label="Закрыть" onClick={() => dialog.current?.close()}>
            <X aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  </>;
}

type CityOption = { slug: string | null; label: string; href: string; home?: boolean };

function citySearch(value: string) {
  return value.trim().toLocaleLowerCase("ru").replace(/ё/g, "е");
}

export function OwnStandingJump() {
  return <button className={styles.iconButton} type="button" aria-label="Перейти к своей позиции" onClick={() => {
    const row = document.getElementById("crew-position");
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }}><ArrowDownToLine aria-hidden="true" /></button>;
}

export function RatingControls({ city, cities }: { city: string | null; cities: CityOption[] }) {
  const [query, setQuery] = useState("");
  const selected = cities.find(option => option.slug === city) ?? cities[0];
  const needle = citySearch(query);
  const matches = cities.filter(option => citySearch(option.label).includes(needle));

  return <div className={styles.scope}>
    <RatingSheet label={`Город рейтинга. Сейчас ${selected.label}`} title="Город рейтинга" className={styles.cityButton}
      button={<><MapPin aria-hidden="true" /><span>{selected.label}</span><ChevronDown aria-hidden="true" /></>}
      onClose={() => setQuery("")}>
      <label className={styles.citySearch}>
        <Search aria-hidden="true" />
        <input type="search" autoComplete="off" aria-label="Найти город" placeholder="Найти город" value={query}
          onChange={event => setQuery(event.target.value)} />
      </label>
      {matches.length ? <ul className={styles.cityOptions} aria-label="Города">
        {matches.map(option => <li key={option.slug ?? "all"}>
          <Link href={option.href} scroll={false} aria-current={option.slug === city ? "page" : undefined}
            onClick={event => {
              if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) event.currentTarget.closest("dialog")?.close();
            }}>
            <span>{option.label}{option.home && <small>Твой город</small>}</span>
            {option.slug === city && <Check aria-hidden="true" />}
          </Link>
        </li>)}
      </ul> : <p className={styles.noCities} role="status">Город не найден</p>}
    </RatingSheet>
    <RatingSheet label="Правила зачёта" title="Правила зачёта" className={styles.iconButton}
      button={<CircleHelp aria-hidden="true" />}>
      <div className={styles.rules}>
        <p>Результаты появляются после утверждения итогов зачётных игр. Город определяется по месту проведения игры.</p>
        <p>Экипажи получают 10 очков за первое место, 7 за второе, 5 за третье и 3 за четвёртое. Остальные финишировавшие получают 1 очко.</p>
        <p>При равном результате участники делят место.</p>
        <Link className="button secondary" href="/how-to-play/results">Как подводят итоги</Link>
      </div>
    </RatingSheet>
  </div>;
}
