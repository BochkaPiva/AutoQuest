"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { PlayerDialog } from "@/components/player-dialog";

export function ProfileLeaveGuard({ dirty, pending }: { dirty: boolean; pending: boolean }) {
  const router = useRouter();
  const unsavedSheet = useRef<HTMLDialogElement>(null);
  const leaveTarget = useRef("");
  useEffect(() => {
    if (!dirty || pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    const intercept = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.origin !== location.origin || link.target || link.hasAttribute("download")
        || (link.pathname === location.pathname && link.search === location.search)) return;
      event.preventDefault();
      leaveTarget.current = link.pathname + link.search + link.hash;
      if (!unsavedSheet.current?.open) unsavedSheet.current?.showModal();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", intercept, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", intercept, true);
    };
  }, [dirty, pending]);

  return <PlayerDialog title="Есть несохранённые изменения" dialog={unsavedSheet} confirmation>
      <button type="button" className="player-button player-button-primary player-button-wide"
        onClick={() => unsavedSheet.current?.close()}>Продолжить редактирование</button>
      <button type="button" className="player-button player-button-secondary player-button-wide" onClick={() => {
        unsavedSheet.current?.close();
        if (leaveTarget.current) router.push(leaveTarget.current);
      }}>Выйти без сохранения</button>
    </PlayerDialog>;
}
