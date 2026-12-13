"use client";

import Link from "next/link";
import { useActionState } from "react";
import { redeemPasswordRecovery, type PasswordState } from "@/app/sign-in/password-actions";

export function RecoveryForm() {
  const [state, submit, pending] = useActionState((previous: PasswordState, form: FormData) => {
    form.set("token", window.location.hash.slice(1));
    window.history.replaceState(window.history.state, "", window.location.pathname);
    return redeemPasswordRecovery(previous, form);
  }, {});
  return <form className="entry-email-form" action={submit}>
    <div className="entry-step-content">
      <h1>Восстанови доступ</h1>
      {!state.error && <p className="entry-lead">Проверим ссылку из сообщения ШУМа. Затем ты сможешь задать новый пароль.</p>}
      {state.error && <p className="entry-error" role="alert">{state.error}</p>}
      {state.error && <Link className="entry-text" href="/sign-in?method=recover">Запросить новую ссылку</Link>}
    </div>
    {!state.error && <div className="entry-dock">
      <button className="entry-action entry-primary" disabled={pending}>{pending ? "Проверяем…" : "Продолжить"}</button>
    </div>}
  </form>;
}
