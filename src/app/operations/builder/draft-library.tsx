"use client";

import { Search, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Row = { id: string; search: string; content: ReactNode };
const normalize = (s: string) => s.trim().toLocaleLowerCase("ru").replaceAll("ё", "е");

export function DraftLibrary({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const words = normalize(query).split(/\s+/);
  const visible = query ? rows.filter(row => words.every(word => normalize(row.search).includes(word))) : rows;
  const searchable = rows.length > 0 || open;

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
          document.querySelector("dialog[open], [role=listbox]") ||
          (event.target instanceof HTMLElement &&
            (event.target.isContentEditable || event.target.closest("input,textarea,select")))) return;
      if (trigger.current) {
        event.preventDefault();
        if (open) input.current?.focus();
        else trigger.current.click();
      }
    }
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [open]);

  function toggle() {
    if (open) {
      setQuery("");
      trigger.current?.focus();
    } else {
      // Focus while handling the touch so mobile keyboards can open.
      input.current?.removeAttribute("aria-hidden");
      input.current?.focus({ preventScroll: true });
    }
    setOpen(!open);
  }

  return <section aria-labelledby="builder-drafts" className="draft-library">
    <header data-searching={open || undefined} onKeyDown={event => {
      if (event.key === "Escape" && open && !event.nativeEvent.isComposing) {
        event.preventDefault();
        toggle();
      }
    }}>
      <h2 id="builder-drafts">Мои игры</h2>
      <span role="status" aria-label="Количество игр">{visible.length}</span>
      {searchable && <div className="draft-search">
        <Search aria-hidden="true" />
        <input ref={input} id="draft-query" type="search" autoComplete="off" placeholder="Название, город или статус"
          value={query} aria-label="Найти игру" tabIndex={open ? 0 : -1} aria-hidden={!open}
          onChange={event => setQuery(event.target.value)} />
        <button ref={trigger} className="builder-icon" type="button" aria-expanded={open} aria-controls="draft-query"
          aria-keyshortcuts="/" title={open ? "Закрыть поиск (Esc)" : "Поиск по играм (/)"}
          aria-label={open ? "Закрыть поиск" : "Поиск по играм"} onClick={toggle}>
          <Search aria-hidden="true" /><X aria-hidden="true" />
        </button>
      </div>}
    </header>
    {rows.length === 0 ? <p className="builder-muted">Здесь появятся твои черновики.</p> :
      visible.length ? <ul className="builder-index-list">
        {visible.map(row => <li key={row.id}>{row.content}</li>)}
      </ul> : <p role="status" className="builder-muted">Совпадений нет. Попробуй другое название или город.</p>}
  </section>;
}
