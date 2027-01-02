"use client";

import { SuccessToast } from "@/components/success-toast";
import { useActionState, useRef, useState, type ReactNode } from "react";
import { AdminFactor } from "./admin-factor";
import { ControlDialog } from "./control-interactions";
import { moderate } from "./moderation-actions";

export function ModerationForm({ request, target, action, label, title = label, confirm = label, destination, reason = false,
  reviewVersion, context, children, danger }: {
  request: string; target: string; action: string; label: string; title?: string; confirm?: string; destination: string;
  reason?: boolean; reviewVersion?: number; context?: string; children?: ReactNode; danger?: boolean;
}) {
  const [text, setText] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const [state, submit, pending] = useActionState(async (previous: Awaited<ReturnType<typeof moderate>>, data: FormData) => {
    try {
      const result = await moderate(previous, data);
      if (result.notice) {
        setText("");
        form.current?.closest("dialog")?.close();
      }
      return result;
    } catch { return { error: "Ответ не получен. Проверь текущее состояние перед повтором." }; }
  }, {});
  return <>
    <ControlDialog title={title} trigger={label} danger={danger} confirmation primary={["approve", "approve_game", "restore_player"].includes(action)}>
      <form ref={form} action={submit} className="control-form" aria-busy={pending} onReset={event => event.preventDefault()}>
        {context && <p className="control-form-context">{context}</p>}
        <input type="hidden" name="request" value={request} /><input type="hidden" name="target" value={target} />
        <input type="hidden" name="moderation" value={action} />
        {reviewVersion !== undefined && <input type="hidden" name="reviewVersion" value={reviewVersion} />}
        {children}
        {reason && <label>{action === "revise_game" ? "Замечание" : "Причина решения"}<textarea rows={3} name="reason"
          value={text} onChange={event => setText(event.target.value)} minLength={3} maxLength={300} required /></label>}
        {state.mfa ? <AdminFactor destination={destination} automatic onVerified={() => form.current?.requestSubmit()} />
          : state.error && <p className="form-note error" role="alert">{state.error}</p>}
        <div className="control-dialog-actions"><button type="button" className="control-button" onClick={() => form.current?.closest("dialog")?.close()} disabled={pending}>Отмена</button>
          <button type="submit" className={`control-button ${danger ? "is-danger" : "is-primary"}`}
            disabled={pending || reason && text.trim().length < 3}>{pending ? "Сохраняем…" : confirm}</button></div>
      </form>
    </ControlDialog>
    {state.notice && <SuccessToast message={state.notice} event={state} />}
  </>;
}
