"use client";

import Link from "next/link";
import { Check, ChevronDown, MapPin, Search } from "lucide-react";
import { useState } from "react";
import { FilterSheet } from "./filter-sheet";
import styles from "./filter-sheet.module.css";

export type CityFilterOption = { value: string; label: string; href?: string; home?: boolean };

function citySearch(value: string) {
  return value.trim().toLocaleLowerCase("ru").replace(/ё/g, "е");
}

export function CityFilter({ title, value, options, onChange }: {
  title: string;
  value: string;
  options: CityFilterOption[];
  onChange?: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const selected = options.find(option => option.value === value) ?? options[0];
  if (!selected) return null;
  const needle = citySearch(query);
  const matches = options.filter(option => citySearch(option.label).includes(needle));

  return <FilterSheet label={`${title}. Сейчас ${selected.label}`} title={title} className={styles.cityTrigger}
    button={<><MapPin aria-hidden="true" /><span>{selected.label}</span><ChevronDown aria-hidden="true" /></>}
    onClose={() => setQuery("")}>
    <label className={styles.search}>
      <Search aria-hidden="true" />
      <input type="search" autoComplete="off" aria-label="Найти город" placeholder="Найти город" value={query}
        onChange={event => setQuery(event.target.value)} />
    </label>
    {matches.length ? <ul className={styles.options} aria-label="Города">
      {matches.map(option => {
        const current = option.value === value;
        const content = <>
          <span>{option.label}{option.home && <small>Твой город</small>}</span>
          {current && <Check aria-hidden="true" />}
        </>;
        return <li key={option.value}>
          {option.href ? <Link href={option.href} scroll={false} aria-current={current ? "page" : undefined} onClick={event => {
            if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) event.currentTarget.closest("dialog")?.close();
          }}>{content}</Link> : <button type="button" aria-pressed={current} onClick={event => {
            event.currentTarget.closest("dialog")?.close();
            onChange?.(option.value);
          }}>{content}</button>}
        </li>;
      })}
    </ul> : <p className={styles.empty} role="status">Город не найден</p>}
  </FilterSheet>;
}
