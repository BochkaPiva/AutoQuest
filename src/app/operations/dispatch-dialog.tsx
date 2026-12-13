"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useDialogMotion } from "@/components/use-dialog-motion";

function watchOnline(change: () => void) {
  window.addEventListener("online", change);
  window.addEventListener("offline", change);
  return () => {
    window.removeEventListener("online", change);
    window.removeEventListener("offline", change);
  };
}

export function useDispatchOnline() {
  return useSyncExternalStore(watchOnline, () => navigator.onLine, () => true);
}

export function DispatchDialog({ title, close, pending = false, centered = false, children }: {
  title: string; close: () => void; pending?: boolean; centered?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useDialogMotion(ref);
  useEffect(() => {
    const opener = document.activeElement;
    ref.current?.showModal();
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body && opener instanceof HTMLElement && opener.isConnected) {
          opener.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  return <dialog ref={ref} className="dispatch-dialog" aria-labelledby={heading} aria-busy={pending}
    data-swipe-sheet={centered ? undefined : ""} data-confirmation={centered ? "" : undefined}
    onClose={close} onCancel={event => { if (pending) event.preventDefault(); }}>
    {!centered && <div className="sheet-grip" data-sheet-grip="" aria-hidden="true" />}
    <header><h2 id={heading}>{title}</h2>
      <button type="button" className="dispatch-icon-button" aria-label="Закрыть" disabled={pending}
        onClick={() => ref.current?.close()}><X size={18} /></button>
    </header>
    {children}
  </dialog>;
}
