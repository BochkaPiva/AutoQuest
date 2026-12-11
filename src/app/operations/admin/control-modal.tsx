"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode, type PointerEvent, type RefObject } from "react";

export function ControlModal({ dialog, title, children, confirmation = false, onClose, onDismiss }: {
  dialog: RefObject<HTMLDialogElement | null>; title: string; children: ReactNode;
  confirmation?: boolean; onClose?: () => void; onDismiss?: () => void;
}) {
  const heading = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const gesture = useRef<{ id: number; top: number; started: number }>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    let unlock: (() => void) | undefined;
    const root = document.documentElement;
    const sync = () => {
      if (!element.open) {
        unlock?.();
        unlock = undefined;
        return;
      }
      if (unlock) return;
      const top = window.scrollY;
      const left = window.scrollX;
      const locationAtOpen = location.href;
      root.style.setProperty("--command-scroll-top", `${-top}px`);
      root.dataset.commandModal = "";
      headingRef.current?.focus({ preventScroll: true });
      unlock = () => {
        delete root.dataset.commandModal;
        root.style.removeProperty("--command-scroll-top");
        if (location.href === locationAtOpen) window.scrollTo({ top, left, behavior: "instant" });
      };
    };
    const observer = new MutationObserver(sync);
    observer.observe(element, { attributeFilter: ["open"] });
    sync();
    return () => { observer.disconnect(); unlock?.(); };
  }, [dialog]);

  function busy() {
    return Boolean(dialog.current?.querySelector('[aria-busy="true"]'));
  }

  function dismiss() {
    if (busy()) return;
    if (onDismiss) onDismiss();
    else dialog.current?.close();
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (confirmation || busy() || !event.isPrimary || event.button !== 0 ||
      !window.matchMedia("(max-width: 899px)").matches || (event.target as Element).closest("button")) return;
    gesture.current = { id: event.pointerId, top: event.clientY, started: performance.now() };
    dialog.current?.setAttribute("data-dragging", "");
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    dialog.current?.style.setProperty("--command-drag", `${Math.max(0, event.clientY - gesture.current.top)}px`);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const drag = gesture.current;
    if (drag?.id !== event.pointerId) return;
    gesture.current = null;
    const distance = event.clientY - drag.top;
    dialog.current?.removeAttribute("data-dragging");
    if (event.type === "pointerup" && (distance >= 88 || (distance >= 48 && performance.now() - drag.started < 220))) dismiss();
    dialog.current?.style.removeProperty("--command-drag");
  }

  return <dialog ref={dialog} className="control-dialog" data-confirmation={confirmation || undefined} aria-labelledby={heading}
    onClose={() => {
      gesture.current = null;
      dialog.current?.removeAttribute("data-dragging");
      dialog.current?.style.removeProperty("--command-drag");
      onClose?.();
    }}
    onCancel={event => { event.preventDefault(); dismiss(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientY < box.top || event.clientY > box.bottom || event.clientX < box.left || event.clientX > box.right) dismiss();
    }}>
    <div className="control-dialog-head" onPointerDown={start} onPointerMove={move}
      onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      {!confirmation && <span className="control-dialog-handle" aria-hidden="true" />}
      <h2 id={heading} ref={headingRef} tabIndex={-1}>{title}</h2>
      <button className="control-dialog-close" type="button" aria-label="Закрыть" onClick={dismiss}><X aria-hidden="true" /></button>
    </div>
    <div className="control-dialog-scroll">{children}</div>
  </dialog>;
}
