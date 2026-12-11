"use client";

import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import styles from "./rating.module.css";

const subscribe = () => () => {};

export function SeasonPicker({ picked, label, seasons }: {
  picked: string; label: string; seasons: { date: string; label: string; href: string }[];
}) {
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const optionsId = useId();

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (menu.current && !event.composedPath().includes(menu.current)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return <div className={styles.seasonPicker} ref={menu} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (open && event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <button ref={trigger} type="button" className={styles.seasonTrigger} aria-label={`Выбрать сезон. Сейчас ${label}`}
      aria-controls={optionsId} aria-expanded={open} disabled={!ready} onClick={() => setOpen(current => !current)}>
      {label}<ChevronDown aria-hidden="true" />
    </button>
    <ul className={styles.seasonOptions} id={optionsId} role="list" aria-label="Сезоны" hidden={!open}>
      {seasons.map(season => <li key={season.date}>
        <Link href={season.href} scroll={false} aria-current={season.date === picked ? "page" : undefined}
          onNavigate={() => {
            setOpen(false);
            trigger.current?.focus({ preventScroll: true });
          }}>
          {season.label}{season.date === picked && <Check aria-hidden="true" />}
        </Link>
      </li>)}
    </ul>
  </div>;
}
