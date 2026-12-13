"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Pencil, Settings, ShieldCheck, TicketPlus, UserRoundPlus } from "lucide-react";
import { PlayerDialog } from "@/components/player-dialog";
import styles from "./team.module.css";

export function TeamManagement({ invite, guest, roles, editable }: {
  invite: ReactNode; guest: ReactNode; roles?: ReactNode; editable: boolean;
}) {
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const gear = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState<"invite" | "guest" | "roles" | null>(null);
  const items = {
    invite: { title: "Пригласить игрока", Icon: UserRoundPlus, content: invite },
    guest: { title: "Пригласить гостя", Icon: TicketPlus, content: guest },
    roles: { title: "Управление ролями", Icon: ShieldCheck, content: roles },
  };

  function positionMenu() {
    if (!gear.current || !menu.current) return;
    const { bottom, right } = gear.current.getBoundingClientRect();
    menu.current.style.top = Math.max(8, bottom + 6) + "px";
    menu.current.style.right = Math.max(12, document.documentElement.clientWidth - right) + "px";
  }
  useEffect(() => {
    if (!expanded) return;
    window.addEventListener("resize", positionMenu);
    window.addEventListener("scroll", positionMenu, true);
    return () => {
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("scroll", positionMenu, true);
    };
  }, [expanded]);

  return <>
    <button ref={gear} className={styles.gear} type="button" aria-label="Настройки экипажа"
      popoverTarget={menuId} aria-expanded={expanded} aria-controls={menuId} onClick={positionMenu}>
      <Settings aria-hidden="true" />
    </button>
    <div popover="auto" ref={menu} id={menuId} className={styles.manageActions} role="group"
      aria-label="Управление экипажем" onToggle={event => setExpanded(event.newState === "open")}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== gear.current) {
          event.currentTarget.hidePopover();
        }
      }}>
      {(["invite", "guest", "roles"] as const).map(key => {
        const { Icon, title, content } = items[key];
        return content && <button key={key} type="button" className={styles.manageAction} aria-haspopup="dialog"
          onClick={() => {
            menu.current?.hidePopover();
            setActive(key);
            dialog.current?.showModal();
          }}>
          <Icon aria-hidden="true" /><span>{title}</span><ChevronRight className={styles.forward} aria-hidden="true" />
        </button>;
      })}
      {editable && <Link href="/team/edit" className={styles.manageAction} onClick={() => menu.current?.hidePopover()}>
        <Pencil aria-hidden="true" /><span>Редактировать карточку</span><ChevronRight className={styles.forward} aria-hidden="true" />
      </Link>}
    </div>
    <PlayerDialog dialog={dialog} title={active ? items[active].title : ""} onClose={() => {
      setActive(null);
      gear.current?.focus({ preventScroll: true });
    }}>
      <div className={styles.sheetBody}>{active && items[active].content}</div>
    </PlayerDialog>
  </>;
}

export function TeamDialog({ title, icon, children }: {
  title: string; icon: ReactNode; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState(false);

  return <>
    <button ref={opener} type="button" className={`button primary ${styles.mainAction}`}
      aria-haspopup="dialog" aria-expanded={opened} onClick={() => {
      dialog.current?.showModal();
      setOpened(true);
    }}>
      {icon}<span>{title}</span>
    </button>
    <PlayerDialog dialog={dialog} title={title} onClose={() => {
      setOpened(false);
      opener.current?.focus({ preventScroll: true });
    }}>
      <div className={styles.sheetBody}>{opened && children}</div>
    </PlayerDialog>
  </>;
}
