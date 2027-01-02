"use client";

import { SuccessToast } from "@/components/success-toast";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, CircleAlert, Copy } from "lucide-react";
import { PlayerDialog } from "@/components/player-dialog";

export function CopyHandle({ handle }: { handle: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2600);
    return () => window.clearTimeout(timer);
  }, [status]);
  return <div className="profile-copy">
    <button className="profile-icon" type="button" aria-label="Скопировать никнейм" title="Скопировать никнейм" data-status={status} onClick={async () => {
      try { await navigator.clipboard.writeText(handle); setStatus("copied"); }
      catch { setStatus("error"); }
    }}>{status === "copied" ? <Check /> : status === "error" ? <CircleAlert /> : <Copy />}</button>
    {status === "copied" && <SuccessToast message="Никнейм скопирован" />}
    {status === "error" && <span role="alert" className="visually-hidden">Не удалось скопировать никнейм</span>}
  </div>;
}

export function ShareProfile({ handle }: { handle: string }) {
  const [message, setMessage] = useState("");
  return <div>
    <button className="player-button player-button-primary" type="button" onClick={async () => {
      const url = new URL(`/players/${encodeURIComponent(handle)}`, window.location.origin).href;
      try {
        if (navigator.share) await navigator.share({ title: `@${handle} · MADZONE`, url });
        else {
          await navigator.clipboard.writeText(url);
          setMessage("Ссылка скопирована");
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("Не удалось поделиться профилем");
      }
    }}>Поделиться</button>
    {message === "Ссылка скопирована" ? <SuccessToast message={message} onDismiss={() => setMessage("")} /> :
      message && <span role="alert">{message}</span>}
  </div>;
}

export function OpenProfileSheet({ label, trigger, triggerClass, children }: {
  label: string; trigger: ReactNode; triggerClass: string; children: ReactNode;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={button} className={triggerClass} type="button" aria-label={label} aria-haspopup="dialog"
      onClick={() => sheet.current?.showModal()}>{trigger}</button>
    <PlayerDialog title={label} dialog={sheet} onClose={() => button.current?.focus()}>{children}</PlayerDialog>
  </>;
}
