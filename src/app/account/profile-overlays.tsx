"use client";

import { useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, Copy, Ellipsis, X } from "lucide-react";

export function CopyHandle({ handle }: { handle: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  return <div className="profile-copy">
    <button className="profile-icon" type="button" aria-label="Скопировать никнейм" onClick={async () => {
      try { await navigator.clipboard.writeText(handle); setStatus("copied"); }
      catch { setStatus("error"); }
    }}>{status === "copied" ? <Check /> : <Copy />}</button>
    <span role="status" className="visually-hidden">{status === "copied" ? "Никнейм скопирован" : status === "error" ? "Не удалось скопировать никнейм" : ""}</span>
  </div>;
}

export function PublicProfileActions({ handle }: { handle: string }) {
  return <details className="dossier-public-actions">
    <summary className="profile-icon" aria-label="Действия с профилем"><Ellipsis /></summary>
    <CopyHandle handle={handle} />
  </details>;
}

export function OpenProfileSheet({ label, labelHidden = false, trigger, triggerClass, children }: {
  label: string; labelHidden?: boolean; trigger: ReactNode; triggerClass: string; children: ReactNode;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={button} className={triggerClass} type="button" aria-label={label} aria-haspopup="dialog"
      onClick={() => sheet.current?.showModal()}>{trigger}</button>
    <dialog className="profile-sheet" ref={sheet} aria-label={label} onClose={() => button.current?.focus()}
      onClick={(event) => { if (event.currentTarget === event.target) sheet.current?.close(); }}>
      <div className="profile-sheet-body">
        <header>{labelHidden ? <span /> : <h2>{label}</h2>}
          <button type="button" className="profile-icon" aria-label="Закрыть" onClick={() => sheet.current?.close()}><X /></button>
        </header>
        {children}
      </div>
    </dialog>
  </>;
}

export function ProfileStatsArrow() {
  return <ChevronRight className="profile-stat-arrow" aria-hidden="true" />;
}
