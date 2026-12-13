"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { confirmResults } from "./actions";
import { DispatchDialog, useDispatchOnline } from "../../dispatch-dialog";

export function ConfirmResults({ game, version }: { game: string; version: number }) {
  const [open, setOpen] = useState(false);
  const online = useDispatchOnline();
  const router = useRouter();
  const [pending, transition] = useTransition();
  const [error, setError] = useState("");

  function confirm() {
    setError("");
    transition(async () => {
      try {
        const reply = await confirmResults(game, version);
        if (reply.error) setError(reply.error);
        else { setOpen(false); router.refresh(); }
      } catch (reason) {
        unstable_rethrow(reason);
        setError("Нет подтверждения. Проверьте протокол после восстановления связи.");
      }
    });
  }

  return <>
    <button type="button" className="button primary" disabled={pending} onClick={() => { setError(""); setOpen(true); }}>
      <Check size={17} />Утвердить итоги
    </button>
    {open && <DispatchDialog title="Утвердить итоги?" centered close={() => setOpen(false)} pending={pending}>
      <p>После утверждения оперативные изменения блокируются. Результаты поступят в зачёт.</p>
      {!online && <p className="dispatch-warning" role="status">Нет связи. Подтвердите после восстановления.</p>}
      {error && <p className="form-note error" role="alert">{error}</p>}
      <div className="dispatch-dialog-actions">
        <button className="button secondary" type="button" disabled={pending} onClick={() => setOpen(false)}>Отмена</button>
        <button className="button primary" type="button" disabled={pending || !online} onClick={confirm}>{pending ? "Утверждаем…" : "Подтвердить"}</button>
      </div>
    </DispatchDialog>}
  </>;
}
