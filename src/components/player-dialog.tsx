"use client";

import { useId, useRef, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";

export function PlayerDialog({ dialog, title, children, onClose, confirmation = false }: {
  dialog: RefObject<HTMLDialogElement | null>; title: string; children: ReactNode; onClose?: () => void; confirmation?: boolean;
}) {
  const heading = useId();
  const dragStart = useRef<number | null>(null);
  return <dialog ref={dialog} className="player-dialog" data-confirmation={confirmation || undefined} aria-labelledby={heading} onClose={onClose}
    onClick={(event) => {
      if (event.target === event.currentTarget) dialog.current?.close();
    }}>
    <div className="player-dialog-content">
      {!confirmation && <div className="player-dialog-handle" aria-hidden="true"
        onPointerDown={(event) => {
          dragStart.current = event.clientY;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          if (dragStart.current !== null && event.clientY - dragStart.current > 58) dialog.current?.close();
          dragStart.current = null;
        }}
        onPointerCancel={() => { dragStart.current = null; }} />}
      <div className="player-dialog-heading">
        <h2 id={heading}>{title}</h2>
        <button type="button" className="player-shell-icon" aria-label="Закрыть"
          onClick={() => dialog.current?.close()}><X aria-hidden="true" /></button>
      </div>
      {children}
    </div>
  </dialog>;
}
