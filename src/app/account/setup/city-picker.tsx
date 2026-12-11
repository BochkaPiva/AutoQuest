"use client";

import { useCallback, useRef, useState } from "react";
import { Check, Search, X } from "lucide-react";
import type { PlayerCity } from "@/lib/player-identity";
import { useDialogMotion } from "@/components/use-dialog-motion";

export function CityPicker({ cities, selected, onPick, onClose, design }: {
  cities: PlayerCity[]; selected: string; onPick: (city: string) => void; onClose: () => void; design?: "player";
}) {
  const [query, setQuery] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useDialogMotion(dialog, "(max-width: 879px)");
  const needle = query.trim().toLocaleLowerCase("ru").replace(/ё/g, "е");
  const matches = cities.filter(({ name }) => name.toLocaleLowerCase("ru").replace(/ё/g, "е").includes(needle));

  const open = useCallback((node: HTMLDialogElement | null) => {
    dialog.current = node;
    if (node && !node.open) node.showModal();
  }, []);

  return <dialog ref={open} className={design ? "entry-city-sheet player-city-sheet" : "entry-city-sheet"} aria-labelledby="city-picker-title" data-swipe-sheet=""
    onClose={onClose} onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); dialog.current?.close(); }
    }} onClick={(event) => {
      if (event.target === event.currentTarget) dialog.current?.close();
    }}>
    <div className="entry-sheet-content">
      <div className="entry-sheet-drag" data-sheet-grip="" aria-hidden="true" />
      <header data-sheet-grip=""><h2 id="city-picker-title">Выбери город</h2>
        <button className="entry-back" type="button" aria-label="Закрыть список городов" onClick={() => dialog.current?.close()}><X /></button>
      </header>
      <label className="visually-hidden" htmlFor="city-search">Поиск города</label>
      <div className="entry-control">
        <Search aria-hidden="true" /><input className="entry-input" id="city-search" type="search" autoComplete="off"
          placeholder="Найти город" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <ul className="entry-city-list">
        {matches.map(({ slug, name }) => <li key={slug}>
          <button type="button" className="entry-city-option" aria-pressed={slug === selected}
            onClick={() => { onPick(slug); dialog.current?.close(); }}>
            {name}{slug === selected && <Check aria-hidden="true" />}
          </button>
        </li>)}
      </ul>
      {!matches.length && <p className="entry-lead" role="status">{cities.length ? "Город не найден." : "Список городов пока пуст."}</p>}
    </div>
  </dialog>;
}
