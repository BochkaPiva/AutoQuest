"use client";

import { useActionState } from "react";
import { changePlayerPassword } from "./actions";

export function PasswordChangeForm() {
  const [state, submit, pending] = useActionState(changePlayerPassword, {});
  return <form className="security-form" action={submit} aria-busy={pending}>
    <h1>Установи пароль</h1>
    <label htmlFor="account-password">Новый пароль
      <input id="account-password" className="field" type="password" name="password" autoComplete="new-password" minLength={12} required />
    </label>
    <label htmlFor="account-password-confirm">Повтори пароль
      <input id="account-password-confirm" className="field" type="password" name="confirm" autoComplete="new-password" minLength={12} required />
    </label>
    {state.error && <p className="form-note error" role="alert">{state.error}</p>}
    <button className="button primary" disabled={pending}>{pending ? "Сохраняем…" : "Сохранить пароль"}</button>
  </form>;
}
