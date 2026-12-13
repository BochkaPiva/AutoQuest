"use client";

import Link from "next/link";
import Image from "next/image";
import { Bell, ChevronRight, Settings, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { PlayerNotice } from "@/lib/command-notifications";
import type { CrewInviteNotification, NotificationSnapshot } from "@/lib/player-notifications";
import { ClearNotifications } from "./clear-notifications";
import { NoticeMeta } from "./notice-meta";
import { NoticeLink } from "./notice-link";
import { useDialogMotion } from "./use-dialog-motion";

export function NotificationPanel({ className }: { className: string }) {
  const title = useId();
  const pathname = usePathname();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  useDialogMotion(panel);
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const restore = useRef(true);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [invites, setInvites] = useState<CrewInviteNotification[]>([]);
  const [notices, setNotices] = useState<PlayerNotice[]>([]);
  const [snapshot, setSnapshot] = useState<NotificationSnapshot>();

  function load() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState("loading");
    void fetch("/api/notifications", { cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5200)]) })
      .then(async response => {
        if (!response.ok) throw new Error("notifications");
        const data = await response.json() as { invites: CrewInviteNotification[]; notices: PlayerNotice[]; snapshot: NotificationSnapshot };
        if (controller.signal.aborted) return;
        setInvites(data.invites);
        setNotices(data.notices ?? []);
        setSnapshot(data.snapshot);
        setState("ready");
      }).catch(() => { if (!controller.signal.aborted) setState("error"); });
  }

  function show() {
    const dialog = panel.current;
    const rect = button.current?.getBoundingClientRect();
    if (!dialog || !rect) return;
    if (dialog.open) { dialog.close(); return; }
    if (document.querySelector("dialog[open]")) return;
    restore.current = true;
    dialog.style.setProperty("--notice-top", `${Math.max(8, rect.bottom + 5)}px`);
    const mobile = matchMedia("(max-width: 899px)").matches;
    const right = Math.max(16, innerWidth - rect.right);
    dialog.style.setProperty("--notice-right", `${right}px`);
    dialog.style.setProperty("--notice-origin", `${innerWidth - rect.right + rect.width / 2 - (mobile ? 12 : right)}px`);
    if (mobile) dialog.showModal();
    else dialog.show();
    heading.current?.focus({ preventScroll: true });
    setOpen(true);
    load();
  }

  useEffect(() => {
    const dialog = panel.current;
    if (!dialog?.open) return;
    restore.current = false;
    dialog.close();
  }, [pathname]);

  useEffect(() => {
    const close = () => panel.current?.close();
    const dismissOutside = (event: PointerEvent) => {
      if (!panel.current?.open || panel.current.matches(":modal")) return;
      const path = event.composedPath();
      if (!path.includes(panel.current) && (!button.current || !path.includes(button.current))) {
        restore.current = false;
        close();
      }
    };
    const breakpoint = matchMedia("(max-width: 899px)");
    breakpoint.addEventListener("change", close);
    window.addEventListener("popstate", close);
    document.addEventListener("pointerdown", dismissOutside);
    return () => {
      breakpoint.removeEventListener("change", close);
      window.removeEventListener("popstate", close);
      document.removeEventListener("pointerdown", dismissOutside);
      request.current?.abort();
    };
  }, []);

  function followLink() {
    restore.current = false;
    panel.current?.close();
  }

  return <>
    <button ref={button} className={className} type="button" aria-label="Уведомления" title="Уведомления" aria-haspopup="dialog"
      aria-controls={`${title}-panel`} aria-expanded={open} onClick={show}><Bell aria-hidden="true" /></button>
    <dialog ref={panel} id={`${title}-panel`} className="notification-panel" aria-labelledby={title}
      onClose={() => {
        request.current?.abort();
        setOpen(false);
        if (restore.current) button.current?.focus({ preventScroll: true });
      }}
      onKeyDown={event => {
        if (event.key === "Escape" && !event.currentTarget.matches(":modal")) event.currentTarget.close();
      }}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="notification-content">
        <header>
          <h2 id={title} tabIndex={-1} ref={heading}>Уведомления</h2>
          <div className="notification-actions">
            <Link href="/account/notifications#notice-settings" onNavigate={followLink} aria-label="Настройки уведомлений" title="Настройки уведомлений">
              <Settings aria-hidden="true" />
            </Link>
            <button type="button" aria-label="Закрыть уведомления" title="Закрыть уведомления" onClick={() => panel.current?.close()}>
              <X aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className="notification-items" aria-busy={state === "loading"}>
          {state === "loading" && <p role="status">Загружаем уведомления…</p>}
          {state === "error" && <div role="status"><p>Не удалось загрузить уведомления.</p>
            <button type="button" className="button secondary" onClick={load}>Повторить</button></div>}
          {state === "ready" && (invites.length || notices.length ?
            <ul>{invites.map(invite => <li key={invite.id}>
              <Link href="/team#crew-invites" onNavigate={followLink}><span><NoticeMeta /><strong>{invite.teamName} приглашает тебя</strong></span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>)}{notices.map(notice => <li key={notice.receiptId ?? notice.id}>
              <NoticeLink notice={notice.receiptId ?? notice.id} href={notice.scope === "game_review" ? notice.path : `/account/notifications#notice-${notice.id}`} onNavigate={followLink}>
                <span><NoticeMeta notice={notice} /><strong>{notice.title}</strong>
                  {notice.scope === "game_review" && <span className="notification-summary">{notice.body}</span>}</span>
                <ChevronRight aria-hidden="true" />
              </NoticeLink>
            </li>)}</ul>
          : <p className="notification-empty" role="status"><Image alt="" width={64} height={62} src="/images/shum/waiting.png" />Новых уведомлений нет</p>)}
        </div>
        {state === "ready" && <footer className="notification-footer">
          <Link href="/account/notifications" onNavigate={followLink}>Все уведомления<ChevronRight aria-hidden="true" /></Link>
          {snapshot && (invites.length > 0 || notices.length > 0) && <ClearNotifications snapshot={snapshot}
            onClear={() => {
              if (!panel.current?.open) return;
              heading.current?.focus({ preventScroll: true });
              load();
            }} />}
        </footer>}
      </div>
    </dialog>
  </>;
}
