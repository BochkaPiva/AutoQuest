"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { useDialogMotion } from "@/components/use-dialog-motion";

export function ControlModal({ dialog, title, children, confirmation = false, onClose, onDismiss }: {
  dialog: RefObject<HTMLDialogElement | null>; title: string; children: ReactNode;
  confirmation?: boolean; onClose?: () => void; onDismiss?: () => void;
}) {
  const heading = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useDialogMotion(dialog);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const focus = () => { if (element.open) headingRef.current?.focus({ preventScroll: true }); };
    const observer = new MutationObserver(focus);
    observer.observe(element, { attributeFilter: ["open"] });
    focus();
    return () => observer.disconnect();
  }, [dialog]);

  function dismiss() {
    if (dialog.current?.querySelector('[aria-busy="true"]')) return;
    if (onDismiss) onDismiss();
    else dialog.current?.close();
  }

  return <dialog ref={dialog} className="control-dialog" data-swipe-sheet="" data-confirmation={confirmation || undefined}
    aria-labelledby={heading} onClose={onClose} onCancel={event => { event.preventDefault(); dismiss(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientY < box.top || event.clientY > box.bottom || event.clientX < box.left || event.clientX > box.right) dismiss();
    }}>
    <div className="control-dialog-head" data-sheet-grip={confirmation ? undefined : ""}>
      {!confirmation && <span className="control-dialog-handle" aria-hidden="true" />}
      <h2 id={heading} ref={headingRef} tabIndex={-1}>{title}</h2>
      <button className="control-dialog-close" type="button" aria-label="Закрыть" onClick={dismiss}><X aria-hidden="true" /></button>
    </div>
    <div className="control-dialog-scroll">{children}</div>
  </dialog>;
}
