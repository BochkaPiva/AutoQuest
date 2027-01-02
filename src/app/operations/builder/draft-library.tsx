"use client";

import { Search, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

type Row = { id: string; search: string; content: ReactNode };
const normalize = (s: string) => s.trim().toLocaleLowerCase("ru").replaceAll("ё", "е");

export function DraftLibrary({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const words = normalize(query).split(/\s+/);
  const visible = query ? rows.filter(row => words.every(word => normalize(row.search).includes(word))) : rows;
  return <section aria-labelledby="builder-drafts" className="draft-library">
    <header>
      <h2 id="builder-drafts">Мои игры</h2>
      <span role="status" aria-label="Количество игр">{visible.length}</span>
    </header>
    {rows.length === 0 ? <p className="builder-muted">Здесь появятся твои черновики.</p> : <>
      {(rows.length > 4 || query) && <div className="draft-search">
        <Search aria-hidden="true" />
        <input ref={input} type="search" autoComplete="off" placeholder="Название, город или статус"
          value={query} aria-label="Найти игру" onChange={event => setQuery(event.target.value)} />
        {query && <button className="builder-icon" type="button" aria-label="Очистить поиск"
          onClick={() => { setQuery(""); input.current?.focus(); }}><X /></button>}
      </div>}
      {visible.length ? <ul className="builder-index-list">
        {visible.map(row => <li key={row.id}>{row.content}</li>)}
      </ul> : <p role="status" className="builder-muted">Совпадений нет. Попробуй другое название или город.</p>}
    </>}
  </section>;
}
