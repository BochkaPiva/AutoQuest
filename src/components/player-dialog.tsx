"use client";

import { useId, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { useDialogMotion } from "./use-dialog-motion";

export function PlayerDialog({ dialog, title, children, onClose, confirmation = false }: {
  dialog: RefObject<HTMLDialogElement | null>; title: string; children: ReactNode; onClose?: () => void; confirmation?: boolean;
}) {
  const heading = useId();
  useDialogMotion(dialog);
  return <dialog ref={dialog} className="player-dialog" data-swipe-sheet="" data-confirmation={confirmation || undefined} aria-labelledby={heading} onClose={onClose}
    onClick={(event) => {
      if (event.target === event.currentTarget) dialog.current?.close();
    }}>
    <div className="player-dialog-content">
      {!confirmation && <div className="player-dialog-handle" data-sheet-grip="" aria-hidden="true" />}
      <div className="player-dialog-heading" data-sheet-grip={confirmation ? undefined : ""}>
        <h2 id={heading}>{title}</h2>
        <button type="button" className="player-shell-icon" aria-label="Закрыть"
          onClick={() => dialog.current?.close()}><X aria-hidden="true" /></button>
      </div>
      {children}
    </div>
  </dialog>;
}
