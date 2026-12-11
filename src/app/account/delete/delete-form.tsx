"use client";

import { useActionState } from "react";
import { deletePlayerAccount, renewDeletionSession } from "./actions";

export function DeleteForm() {
  const [state, submit, pending] = useActionState(deletePlayerAccount, {});
  return <div className="player-stack">
    <form className="player-stack" action={submit}>
      <label className="field-label">Подтверждение
        <input className="field" name="confirm" required placeholder="УДАЛИТЬ" autoComplete="off" disabled={pending} />
      </label>
      {state.error && <p className="form-note error" role="alert">{state.error}</p>}
      <button className="player-button player-button-danger" disabled={pending}>
        {pending ? "Удаляем…" : "Удалить аккаунт"}
      </button>
    </form>
    {state.expired && <form action={renewDeletionSession}>
      <button className="player-button player-button-secondary">Войти заново</button>
    </form>}
  </div>;
}
