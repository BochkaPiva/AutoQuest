"use client";

import { Plus } from "lucide-react";
import { useFormStatus } from "react-dom";
import { useSyncExternalStore } from "react";

function subscribeToConnection(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

export function CreateDraftButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  const online = useSyncExternalStore(subscribeToConnection, () => navigator.onLine, () => true);
  return <>
    {!online && <p className="builder-muted" role="status">Для создания черновика нужна связь.</p>}
    <button type="submit" className="builder-primary" disabled={disabled || pending || !online}>
      <Plus aria-hidden="true" />{pending ? "Создаём черновик…" : "Создать черновик"}
    </button>
  </>;
}
