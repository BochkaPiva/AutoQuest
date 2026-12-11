"use client";

import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import styles from "./rating.module.css";

export function SeasonPicker({ picked, label, seasons }: {
  picked: string; label: string; seasons: { date: string; label: string; href: string }[];
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const optionsId = useId();

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (menu.current?.open && !event.composedPath().includes(menu.current)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  return <details className={styles.seasonPicker} ref={menu} onBlur={event => {
    if (menu.current?.open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) menu.current.open = false;
  }} onKeyDown={event => {
    if (!menu.current?.open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      menu.current.open = false;
      trigger.current?.focus();
    }
  }}>
    <summary ref={trigger} tabIndex={0} aria-label={`Выбрать сезон. Сейчас ${label}`} aria-controls={optionsId}
      onKeyDown={event => {
        if ((event.key === "Enter" || event.key === " ") && menu.current) {
          event.preventDefault();
          menu.current.open = !menu.current.open;
        }
      }}>
      {label}<ChevronDown aria-hidden="true" />
    </summary>
    <ul className={styles.seasonOptions} id={optionsId} role="list" aria-label="Сезоны">
      {seasons.map(season => <li key={season.date}>
        <Link href={season.href} scroll={false} aria-current={season.date === picked ? "page" : undefined}
          onNavigate={() => {
            if (menu.current) menu.current.open = false;
            trigger.current?.focus({ preventScroll: true });
          }}>
          {season.label}{season.date === picked && <Check aria-hidden="true" />}
        </Link>
      </li>)}
    </ul>
  </details>;
}
