"use client";

import { PasswordInput } from "@/components/password-input";
import Link from "next/link";
import { useActionState } from "react";
import { signInUrl } from "@/lib/auth-destination";
import { passwordEntry, requestPasswordRecovery } from "./password-actions";

export function PasswordForm({ next, method }: { next: string; method: "login" | "signup" | "recover" }) {
  const [state, submit, pending] = useActionState(
    method === "recover" ? requestPasswordRecovery : passwordEntry.bind(null, next, method), {},
  );
  const signup = method === "signup";
  const recover = method === "recover";
  const href = signInUrl(next);
  return <form className="entry-email-form" action={submit} aria-busy={pending}>
    <div className="entry-step-content">
      <h1>{signup ? "Создай аккаунт" : recover ? "Восстанови доступ" : "Вход по нику"}</h1>
      {recover && <p className="entry-lead">ШУМ пришлёт ссылку в подключённый Telegram.</p>}
      <div className="entry-fields">
        <label htmlFor="password-nickname">Никнейм</label>
        <input id="password-nickname" className="entry-input" name="nickname" autoComplete="username"
          autoCapitalize="none" spellCheck={false} required maxLength={25} readOnly={pending} />
        {!recover && <>
          <label htmlFor="password-entry">Пароль</label>
          <PasswordInput id="password-entry" className="entry-input" name="password" aria-describedby={signup ? "signup-hint" : undefined}
            autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 12 : undefined}
            maxLength={72} required readOnly={pending} />
          {signup && <p className="entry-note" id="signup-hint">Минимум 12 символов.</p>}
        </>}
        {state.error && <p className="entry-error" role="alert">{state.error}</p>}
        {state.notice && <p className="entry-lead" role="status">{state.notice}</p>}
      </div>
      <div className="entry-email-actions">
        {method === "login" ? <>
          <Link className="entry-text" href={`${href}&method=signup`}>Создать аккаунт</Link>
          <Link className="entry-text" href={`${href}&method=recover`}>Забыл пароль</Link>
        </> : <Link className="entry-text" href={`${href}&method=login`}>Войти по нику</Link>}
      </div>
    </div>
    <div className="entry-dock">
      <button className="entry-action entry-primary" disabled={pending}>
        {pending ? "Подождите…" : signup ? "Зарегистрироваться" : recover ? "Получить ссылку" : "Войти"}
      </button>
    </div>
  </form>;
}
