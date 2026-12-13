"use client";

import { PasswordInput } from "@/components/password-input";
import { useActionState } from "react";
import { changePlayerPassword } from "./actions";

function PasswordField({ confirm, pending }: { confirm?: boolean; pending: boolean }) {
  const id = confirm ? "account-password-confirm" : "account-password";
  return <div className="password-field">
    <label htmlFor={id}>{confirm ? "Повтори пароль" : "Новый пароль"}</label>
    <PasswordInput id={id} className="field" name={confirm ? "confirm" : "password"} autoComplete="new-password"
      minLength={12} required readOnly={pending} aria-describedby="password-rule" />
  </div>;
}

export function PasswordChangeForm() {
  const [state, submit, pending] = useActionState(changePlayerPassword, {});
  return <form className="player-panel password-change" action={submit} aria-busy={pending}>
    <p id="password-rule">Для входа по нику придумай пароль длиной от 12 символов.</p>
    <PasswordField pending={pending} />
    <PasswordField confirm pending={pending} />
    {state.error && <p className="form-note error" role="alert">{state.error}</p>}
    <button className="player-button player-button-primary player-button-wide" disabled={pending}>
      {pending ? "Сохраняем…" : "Сохранить пароль"}
    </button>
  </form>;
}
