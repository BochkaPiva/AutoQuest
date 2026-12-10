"use client";

import Form from "next/form";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, ListFilter, Search, X } from "lucide-react";

export { StageSegments } from "@/components/game-parts";

function scrollKey(search: string) {
  const query = new URLSearchParams(search);
  for (const [name, value] of [...query]) {
    if (!value.trim() || name === "page" && value === "1") query.delete(name);
    else query.set(name, value.trim());
  }
  query.sort();
  return `madzone/control-scroll?${query}`;
}

export function ControlViewport({ detail }: { detail: boolean }) {
  const key = scrollKey(useSearchParams().toString());
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 899px)").matches;
    if (!mobile) return;
    const frame = requestAnimationFrame(() => {
      try { window.scrollTo(0, detail ? 0 : Number(sessionStorage.getItem(key)) || 0); }
      catch { if (detail) window.scrollTo(0, 0); }
    });
    function remember() {
      if (scrollKey(location.search) !== key) return;
      try { sessionStorage.setItem(key, String(window.scrollY)); }
      catch { /* Scroll restoration is optional if browser storage is unavailable. */ }
    }
    if (!detail) window.addEventListener("scroll", remember, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", remember); };
  }, [detail, key]);
  return null;
}

export function ControlFilters({ placeholder, children, section, search = "" }: {
  placeholder?: string; children?: ReactNode; section: string; search?: string;
}) {
  const pathname = usePathname();
  const current = useSearchParams();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<number>(0);
  const restoring = useRef(false);
  useEffect(() => {
    function restore() {
      const location = new URLSearchParams(window.location.search);
      window.clearTimeout(timer.current);
      restoring.current = true;
      for (const control of Array.from(form.current?.elements ?? [])) {
        if (control instanceof HTMLSelectElement) {
          control.value = location.get(control.name) ?? "";
          control.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (control instanceof HTMLInputElement && ["search", "date"].includes(control.type)) {
          control.value = location.get(control.name) ?? "";
        }
      }
      restoring.current = false;
    }
    window.addEventListener("popstate", restore);
    return () => { window.clearTimeout(timer.current); window.removeEventListener("popstate", restore); };
  }, []);
  function schedule(delay: number) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => form.current?.requestSubmit(), delay);
  }
  return <Form ref={form} action={pathname} className="control-filters" scroll={false} replace
    onSubmit={() => window.clearTimeout(timer.current)} onChange={event => {
      if (!restoring.current && (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement && event.target.type === "date")) schedule(0);
    }}>
    <input type="hidden" name="section" value={section} />
    {current.get("tab") && <input type="hidden" name="tab" value={current.get("tab") ?? ""} />}
    {placeholder && <label className="control-search"><Search aria-hidden="true" /><input name="q" type="search" aria-label={placeholder}
      placeholder={placeholder} defaultValue={search} maxLength={120} onChange={() => schedule(250)} /></label>}
    {children && <div className="control-filter-options">{children}</div>}
  </Form>;
}

export function CopyHandle({ value }: { value: string }) {
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 2500);
    return () => window.clearTimeout(timer);
  }, [message]);
  return <span className="control-copy"><button className="control-icon" type="button" aria-label="Скопировать ник" onClick={async () => {
    try { await navigator.clipboard.writeText(value); setMessage("Ник скопирован"); }
    catch { setMessage("Выдели ник и скопируй вручную"); }
  }}>{message === "Ник скопирован" ? <Check /> : <Copy />}</button><span role="status">{message}</span></span>;
}

export function ControlDialog({ title, trigger, children, danger = false, primary = false, confirmation = false, onClose }: {
  title: string; trigger: ReactNode; children: ReactNode; danger?: boolean; primary?: boolean; confirmation?: boolean; onClose?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  function close() { ref.current?.close(); }
  return <><button type="button" className={`control-button ${danger ? "is-danger" : primary ? "is-primary" : ""}`} onClick={() => ref.current?.showModal()}>{trigger}</button>
    <dialog ref={ref} className="control-dialog" data-confirmation={confirmation || undefined} aria-label={title} onClose={onClose}
      onCancel={event => { if (ref.current?.querySelector('[aria-busy="true"]')) event.preventDefault(); }}>
      <div className="control-dialog-head"><h2>{title}</h2><button className="control-icon" type="button" aria-label="Закрыть"
        onClick={() => { if (!ref.current?.querySelector('[aria-busy="true"]')) close(); }}><X /></button></div>
      {children}
    </dialog></>;
}

export function JournalEvent({ back, title, children }: { back: string; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  useEffect(() => {
    const medium = window.matchMedia("(min-width: 900px)");
    function resize() {
      if (medium.matches && !ref.current?.open) ref.current?.showModal();
      if (!medium.matches && ref.current?.open) ref.current.close();
    }
    resize();
    medium.addEventListener("change", resize);
    return () => medium.removeEventListener("change", resize);
  }, []);
  function close() { router.push(back, { scroll: false }); }
  return <><div className="control-mobile">{children}</div><dialog ref={ref} className="control-dialog control-desktop" aria-label={title}
    onCancel={event => { event.preventDefault(); close(); }}>
    <button className="control-icon control-close-event" type="button" aria-label="Закрыть событие" onClick={close}><X /></button>
    {children}<div className="control-dialog-actions"><button className="control-button is-primary" type="button" onClick={close}>Закрыть</button></div>
  </dialog></>;
}

export function JournalFilterSheet({ search, reset, count, children }: { search: string; reset: string; count: number; children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  const pathname = usePathname();
  return <div className="control-mobile control-journal-sheet"><ControlDialog title="Фильтры журнала"
    onClose={() => form.current?.reset()} trigger={<><ListFilter />Фильтры{count > 0 && ` · ${count}`}</>}>
    <Form ref={form} action={pathname} className="control-form" onSubmit={() => form.current?.closest("dialog")?.close()}>
      <input type="hidden" name="section" value="history" /><input type="hidden" name="q" value={search} />
      {children}
      <Link className="control-button" href={reset} onClick={() => form.current?.closest("dialog")?.close()}>Сбросить фильтры</Link>
      <div className="control-dialog-actions"><button className="control-button" type="button" onClick={() => form.current?.closest("dialog")?.close()}>Отмена</button>
        <button className="control-button is-primary" type="submit">Применить</button></div>
    </Form>
  </ControlDialog></div>;
}
