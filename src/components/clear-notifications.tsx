"use client";

import { ListX } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import type { NotificationSnapshot } from "@/lib/player-notifications";

export function ClearNotifications({ snapshot, onClear }: { snapshot: NotificationSnapshot; onClear?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const description = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [selection, setSelection] = useState<NotificationSnapshot>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function cancel() {
    setSelection(undefined);
    setError("");
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function clear() {
    if (!selection || pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/notifications", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear", ...selection }), signal: AbortSignal.timeout(6000),
      });
      if (response.status === 403) {
        setError("Сеанс изменился. Обнови страницу.");
        return;
      }
      if (response.status !== 204) throw new Error("clear");
      setSelection(undefined);
      onClear?.();
      if (pathname === "/account/notifications") router.refresh();
    } catch {
      setError("Не удалось подтвердить очистку. Проверь связь и повтори.");
    } finally { setPending(false); }
  }

  if (!selection) return <button className="notice-clear" type="button" ref={trigger} onClick={() => setSelection(snapshot)}>
    <ListX aria-hidden="true" />Очистить уведомления
  </button>;
  return <div className="notice-confirm" role="group" aria-labelledby={description} aria-busy={pending}
    onKeyDown={event => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      if (!pending) cancel();
    }}>
    <strong id={description}>Очистить уведомления?</strong>
    <p>Из твоей ленты исчезнут все текущие уведомления. Приглашения останутся в разделе «Команда».</p>
    {error && <p role="alert">{error}</p>}
    <div>
      <button type="button" autoFocus disabled={pending} onClick={cancel}>Отмена</button>
      <button type="button" disabled={pending} onClick={clear}>{pending ? "Очищаем…" : "Очистить"}</button>
    </div>
  </div>;
}
