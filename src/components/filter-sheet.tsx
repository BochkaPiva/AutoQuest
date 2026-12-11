"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./filter-sheet.module.css";
import { useDialogMotion } from "./use-dialog-motion";

export function FilterSheet({ label, button, title, children, className, onClose }: {
  label: string;
  button: ReactNode;
  title: string;
  children: ReactNode;
  className: string;
  onClose?: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState(false);
  useDialogMotion(dialog, "(max-width: 600px)");

  useEffect(() => {
    const dismiss = () => dialog.current?.close();
    window.addEventListener("popstate", dismiss);
    return () => window.removeEventListener("popstate", dismiss);
  }, []);

  function close() { dialog.current?.close(); }

  return <>
    <button className={className} type="button" aria-label={label} aria-haspopup="dialog" aria-controls={id} aria-expanded={opened}
      ref={trigger} onClick={() => {
        dialog.current?.showModal();
        setOpened(true);
        heading.current?.focus({ preventScroll: true });
      }}>{button}</button>
    <dialog className={styles.sheet} ref={dialog} id={id} aria-labelledby={`${id}-heading`} data-swipe-sheet=""
      onClose={() => {
        setOpened(false);
        onClose?.();
        trigger.current?.focus({ preventScroll: true });
      }}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}>
      <div className={styles.body}>
        <div className={`sheet-grip ${styles.grip}`} data-sheet-grip="" aria-hidden="true" />
        <header className={styles.header}>
          <h2 id={`${id}-heading`} ref={heading} tabIndex={-1}>{title}</h2>
          <button type="button" className={styles.close} aria-label="Закрыть" onClick={close}>
            <X aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  </>;
}
