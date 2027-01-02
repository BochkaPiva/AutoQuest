"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Pencil, Settings, ShieldCheck, TicketPlus, UserRoundPlus, Palette, Check } from "lucide-react";
import { PlayerDialog } from "@/components/player-dialog";
import styles from "./team.module.css";
import ui from "../account/look.module.css";
import { accentKeys, accents, accentStyle, type Accent } from "@/lib/profile-look";
import { saveTeamAccent } from "../account/look-actions";

function TeamColor({ team, previous, close }: { team: string; previous: Accent; close: () => void }) {
  const [selected, setSelected] = useState(previous);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <div style={accentStyle(selected)}>
    <div className={ui.palette} data-crew-colors="">
      {accentKeys.filter(key => key !== "pearl").map(key => <button key={key} type="button" disabled={busy}
        style={accentStyle(key)} aria-label={accents[key][0]} aria-pressed={key === selected} onClick={() => setSelected(key)}>
        <span>{selected === key && <Check />}</span>
      </button>)}
    </div>
    <p className={styles.tintLabel} role="status">{error || accents[selected][0]}</p>
    <button className={styles.tintSave} type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        const message = await saveTeamAccent(team, selected, previous);
        if (message) setError(message);
        else close();
      } catch {
        setError("Нет связи. Попробуй ещё раз.");
      } finally { setBusy(false); }
    }}>{busy ? "Сохраняем…" : "Сохранить"}</button>
  </div>;
}

export function TeamManagement({ invite, guest, roles, editable, teamId, color = "lime" }: {
  teamId?: string; color?: Accent;
  invite: ReactNode; guest: ReactNode; roles?: ReactNode; editable: boolean;
}) {
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const direct = useRef<HTMLButtonElement>(null);
  const gear = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState<"invite" | "guest" | "roles" | "color" | null>(null);
  const items = {
    color: { title: "Цвет экипажа", Icon: Palette, content: teamId && <TeamColor team={teamId}
      previous={color} close={() => dialog.current?.close()} /> },
    invite: { title: "Пригласить игрока", Icon: UserRoundPlus, content: invite },
    guest: { title: "Пригласить гостя", Icon: TicketPlus, content: guest },
    roles: { title: "Управление ролями", Icon: ShieldCheck, content: roles },
  };

  function positionMenu() {
    if (!gear.current || !menu.current) return;
    const { bottom, right, top, width } = gear.current.getBoundingClientRect();
    const availableBelow = innerHeight - bottom - 14;
    const minHeight = menu.current.childElementCount * 47 + 20;
    const above = availableBelow < minHeight && top > availableBelow;
    menu.current.toggleAttribute("data-above", above);
    // The top layer and the document can reserve different scrollbar gutters.
    const menuWidth = menu.current.offsetWidth || Math.min(274, innerWidth - 24);
    const left = Math.max(12, Math.min(right - menuWidth, document.documentElement.clientWidth - menuWidth - 12));
    menu.current.style.left = left + "px";
    menu.current.style.setProperty("--pivot", (right - left - width / 2) + "px");
    menu.current.style.top = above ? "auto" : Math.max(8, bottom + 8) + "px";
    menu.current.style.bottom = above ? Math.max(8, innerHeight - top + 8) + "px" : "auto";
    menu.current.style.maxHeight = Math.max(70, above ? top - 14 : availableBelow) + "px";
  }
  useEffect(() => {
    if (!expanded) return;
    positionMenu();
    const observer = new ResizeObserver(positionMenu);
    if (gear.current) observer.observe(gear.current);
    if (menu.current) observer.observe(menu.current);
    function followAnchor(event: Event) {
      if (event.target === menu.current) return;
      const rect = gear.current?.getBoundingClientRect();
      if (!rect || rect.bottom < 0 || rect.top > innerHeight) menu.current?.hidePopover();
      else positionMenu();
    }
    window.addEventListener("resize", positionMenu);
    window.addEventListener("scroll", followAnchor, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("scroll", followAnchor, true);
    };
  }, [expanded]);

  return <>
    <button type="button" className={styles.quickInvite} aria-haspopup="dialog" onClick={event => {
      direct.current = event.currentTarget;
      setActive("invite");
      dialog.current?.showModal();
    }}><UserRoundPlus aria-hidden="true" />Пригласить</button>
    <button ref={gear} className={styles.gear} type="button" aria-label="Настройки экипажа"
      popoverTarget={menuId} aria-expanded={expanded} aria-controls={menuId} onClick={positionMenu}>
      <Settings aria-hidden="true" />Управление
    </button>
    <div popover="auto" ref={menu} id={menuId} className={styles.manageActions} role="group"
      aria-label="Управление экипажем" onToggle={event => setExpanded(event.newState === "open")}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== gear.current) {
          event.currentTarget.hidePopover();
        }
      }}>
      {(["invite", "guest", "roles", "color"] as const).map(key => {
        const { Icon, title, content } = items[key];
        return content && <button key={key} type="button" className={styles.manageAction} data-group={key === "color" || undefined} aria-haspopup="dialog"
          onClick={() => {
            menu.current?.hidePopover();
            setActive(key);
            dialog.current?.showModal();
          }}>
          <Icon aria-hidden="true" /><span>{title}</span>
        </button>;
      })}
      {editable && <Link href="/team/edit" className={styles.manageAction} onClick={() => menu.current?.hidePopover()}>
        <Pencil aria-hidden="true" /><span>Редактировать карточку</span>
      </Link>}
    </div>
    <PlayerDialog dialog={dialog} title={active ? items[active].title : ""} onClose={() => {
      setActive(null);
      (direct.current ?? gear.current)?.focus({ preventScroll: true });
      direct.current = null;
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
