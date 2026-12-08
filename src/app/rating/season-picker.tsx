"use client";

import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";
import styles from "./rating.module.css";

export function SeasonPicker({ picked, label, seasons }: {
  picked: string; label: string; seasons: { date: string; label: string; href: string }[];
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (menu.current?.open && !event.composedPath().includes(menu.current)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  return <details className={styles.seasonPicker} ref={menu} onKeyDown={(event) => {
    if (event.key === "Escape" && menu.current?.open) {
      event.preventDefault();
      menu.current.open = false;
      trigger.current?.focus();
    }
  }}>
    <summary ref={trigger} aria-label={`Выбрать сезон. Сейчас ${label}`}>{label}<ChevronDown aria-hidden="true" /></summary>
    <ul className={styles.seasonOptions} aria-label="Сезоны">
      {seasons.map(season => <li key={season.date}>
        <Link href={season.href} scroll={false} aria-current={season.date === picked ? "page" : undefined}
          onClick={(event) => { if (menu.current) menu.current.open = false; if (event.detail === 0) trigger.current?.focus(); }}>
          {season.label}{season.date === picked && <Check aria-hidden="true" />}
        </Link>
      </li>)}
    </ul>
  </details>;
}
