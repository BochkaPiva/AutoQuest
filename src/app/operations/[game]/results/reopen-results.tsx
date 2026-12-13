"use client";

import { useActionState, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { reopenResults } from "./actions";
import { DispatchDialog, useDispatchOnline } from "../../dispatch-dialog";

export function ReopenResults({ game, version }: { game: string; version: number }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="button secondary dispatch-outline" type="button" onClick={() => setOpen(true)}>
      <RotateCw size={17} />Пересмотреть протокол
    </button>
    {open && <ReopenForm game={game} version={version} close={() => setOpen(false)} />}
  </>;
}

function ReopenForm({ game, version, close }: { game: string; version: number; close: () => void }) {
  const request = useRef<string | null>(null);
  const [reason, setReason] = useState("");
  const online = useDispatchOnline();
  const [feedback, submit, pending] = useActionState<{ error?: string; success?: boolean }, FormData>(async (_, form) => {
    try {
      request.current ??= crypto.randomUUID();
      const reply = await reopenResults(game, version, request.current, form);
      if (reply.success) close();
      return reply;
    } catch (error) {
      unstable_rethrow(error);
      return { error: "Нет подтверждения. Проверьте протокол или повторите после восстановления связи." };
    }
  }, {});
  return <DispatchDialog title="Пересмотреть протокол" close={close} pending={pending}>
    <form className="ops-incident-form" action={submit} aria-busy={pending} onChange={() => { request.current = null; }}>
      <p>Очки этой игры временно уйдут из рейтинга до повторного утверждения. Предыдущий протокол останется в архиве.</p>
      <label>Причина · обязательно<textarea className="field" rows={3} name="reason" maxLength={400} required
        readOnly={pending} value={reason} onChange={event => setReason(event.target.value)} /></label>
      {!online && <p className="dispatch-warning" role="status">Нет связи. Причина сохранена до восстановления.</p>}
      {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
      <div className="dispatch-dialog-actions">
        <button className="button secondary" type="button" disabled={pending} onClick={close}>Отмена</button>
        <button className="button primary" disabled={pending || !online || !reason.trim()}>{pending ? "Подтверждаем…" : "Открыть пересмотр"}</button>
      </div>
    </form>
  </DispatchDialog>;
}
