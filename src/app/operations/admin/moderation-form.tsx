"use client";

import Link from "next/link";
import { useActionState } from "react";
import { secondFactorUrl } from "@/lib/auth-destination";
import { moderate } from "./moderation-actions";

export function ModerationForm({ request, target, action, label, destination, reason = false, reviewVersion }: {
  request: string; target: string; action: string; label: string; destination: string; reason?: boolean; reviewVersion?: number;
}) {
  const [state, submit, pending] = useActionState(moderate, {});
  const form = <form action={submit} className="command-form" aria-busy={pending} onReset={event => event.preventDefault()}>
    <input type="hidden" name="request" value={request} />
    <input type="hidden" name="target" value={target} />
    <input type="hidden" name="moderation" value={action} />
    {reviewVersion !== undefined && <input type="hidden" name="reviewVersion" value={reviewVersion} />}
    {reason && <label>Причина<textarea className="field" rows={2} name="reason" minLength={3} maxLength={300} required /></label>}
    <button className={`button ${reason ? "secondary" : "primary"}`} disabled={pending}>{pending ? "Сохраняем…" : label}</button>
    {state.error && <p className="form-note error" role="alert">{state.error} {state.mfa && <Link href={secondFactorUrl(destination)}>Подтвердить</Link>}</p>}
    {state.notice && <p className="form-note success" role="status">{state.notice}</p>}
  </form>;
  return reason ? <details className="command-decision"><summary>{label}</summary>{form}</details> : form;
}
