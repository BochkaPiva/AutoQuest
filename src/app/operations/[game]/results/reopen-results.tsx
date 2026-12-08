"use client";

import { useActionState, useRef } from "react";
import { reopenResults } from "./actions";

export function ReopenResults({ game, version }: { game: string; version: number }) {
  const request = useRef<string | null>(null);
  const [feedback, submit, pending] = useActionState<{ error?: string; success?: boolean }, FormData>(async (_, form) => {
    try {
      request.current ??= crypto.randomUUID();
      return await reopenResults(game, version, request.current, form);
    } catch {
      return { error: "Нет подтверждения. Проверьте протокол или повторите после восстановления связи." };
    }
  }, {});
  return <details className="results-reopen">
    <summary>Пересмотреть протокол</summary>
    <form className="ops-incident-form" action={submit} aria-busy={pending} onChange={() => { request.current = null; }}>
      <p>Очки этой игры временно уйдут из рейтинга до повторного утверждения. Предыдущий протокол останется в архиве.</p>
      <label>Причина<textarea className="field" rows={3} name="reason" maxLength={400} required readOnly={pending} /></label>
      {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
      <button className="button secondary" disabled={pending}>{pending ? "Подтверждаем…" : "Открыть пересмотр"}</button>
    </form>
  </details>;
}
