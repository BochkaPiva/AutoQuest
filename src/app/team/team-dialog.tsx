"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { PlayerDialog } from "@/components/player-dialog";
import styles from "./team.module.css";

export function TeamDialog({ title, icon, primary = false, children }: {
  title: string; icon: ReactNode; primary?: boolean; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState(false);

  return <>
    <button ref={opener} type="button" className={primary ? `button primary ${styles.mainAction}` : styles.manageAction}
      aria-haspopup="dialog" aria-expanded={opened} onClick={() => {
      dialog.current?.showModal();
      setOpened(true);
    }}>
      {icon}<span>{title}</span>{!primary && <ChevronRight className={styles.forward} aria-hidden="true" />}
    </button>
    <PlayerDialog dialog={dialog} title={title} onClose={() => {
      setOpened(false);
      opener.current?.focus({ preventScroll: true });
    }}>
      <div className={styles.sheetBody}>{opened && children}</div>
    </PlayerDialog>
  </>;
}
