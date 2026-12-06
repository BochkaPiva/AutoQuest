"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { emailLogin, telegramLogin } from "./actions";
import { Icon } from "@/components/icons";

export type LoginState = { step: "email" | "otp"; email: string; error?: string };

function TelegramSubmit({ enabled }: { enabled: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="button secondary auth-telegram" disabled={pending || !enabled}>
    <Icon name="telegram" /> {pending ? "Открываем Telegram…" : "Войти через Telegram"}
  </button>;
}

export function LoginForm({ emailEnabled, telegramEnabled }: { emailEnabled: boolean; telegramEnabled: boolean }) {
  const [state, action, pending] = useActionState(emailLogin, { step: "email", email: "" });
  const confirmCode = state.step === "otp";
  const tokenInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (confirmCode) tokenInput.current?.focus();
  }, [confirmCode]);

  return (
    <>
      <form action={action} className="auth-form">
          {confirmCode ? (
            <>
              <p className="form-note">Код отправлен на <strong>{state.email}</strong>.</p>
              <label className="form-label" htmlFor="token">Код из письма</label>
              <input key="otp" ref={tokenInput} className="field" id="token" name="token" inputMode="numeric"
                autoComplete="one-time-code" maxLength={10} required
                aria-invalid={Boolean(state.error)} aria-describedby={state.error ? "email-error" : undefined} />
            </>
          ) : (
            <>
              <label className="form-label" htmlFor="email">Почта</label>
              <input key="email" className="field" type="email" id="email" name="email"
                placeholder="name@example.com" autoComplete="email" maxLength={254}
                defaultValue={state.email} disabled={!emailEnabled} required aria-invalid={Boolean(state.error)}
                aria-describedby={state.error ? "email-error" : undefined} />
            </>
          )}
          {state.error && <p className="form-note error" id="email-error" role="alert">{state.error}</p>}
          <button type="submit" className="button primary" name="intent"
            value={confirmCode ? "verify" : "send"} disabled={pending || !emailEnabled}>
            {pending ? "Подождите…" : confirmCode ? "Войти" : "Получить код"}
          </button>
          {confirmCode && (
            <div className="email-options">
              <button type="submit" className="text-button" name="intent" value="reset" disabled={pending} formNoValidate>Изменить почту</button>
              <button type="submit" className="text-button" name="intent" value="send" disabled={pending} formNoValidate>Прислать заново</button>
            </div>
          )}
      </form>
      {(telegramEnabled || !emailEnabled) && <>
        <div className="auth-divider">или</div>
        <form action={telegramLogin}><TelegramSubmit enabled={telegramEnabled} /></form>
      </>}
    </>
  );
}
