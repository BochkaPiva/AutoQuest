"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ArrowRight, Send } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { emailLogin } from "./actions";

export type LoginState = { step: "email" | "otp"; email: string; resendAt?: number; error?: string; sent?: boolean };

export function TelegramSubmit() {
  const { pending } = useFormStatus();
  return <button type="submit" className="entry-action entry-secondary entry-telegram" disabled={pending}>
    <span className="entry-provider-icon"><Send aria-hidden="true" /></span>
    <span>{pending ? "Открываем Telegram…" : "Войти через Telegram"}</span><ArrowRight aria-hidden="true" />
  </button>;
}

export function EmailForm({ next, initial }: { next: string; initial: LoginState }) {
  const [state, action, pending] = useActionState(async (previous: LoginState, form: FormData) => {
    try { return await emailLogin(previous, form); }
    catch (error) {
      unstable_rethrow(error);
      return { ...previous, error: "Связь пропала. Повтори попытку." };
    }
  }, initial);
  const [email, setEmail] = useState(initial.email);
  const [code, setCode] = useState("");
  const confirm = state.step === "otp";
  const tokenInput = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const challenge = state.resendAt;
  const [now, setNow] = useState<number | null>(null);
  const cooldown = challenge ? Math.max(0, Math.ceil((challenge - (now ?? challenge - 60000)) / 1000)) : 0;
  const lastChallenge = useRef(challenge);

  useEffect(() => {
    if (confirm) tokenInput.current?.focus({ preventScroll: true });
    else if (lastChallenge.current !== undefined) inputRef.current?.focus({ preventScroll: true });
    const timer = window.setTimeout(() => {
      if (lastChallenge.current !== challenge) {
        setCode("");
        lastChallenge.current = challenge;
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [confirm, challenge]);

  useEffect(() => {
    if (!confirm || !challenge) return;
    const tick = () => setNow(Date.now());
    const frame = requestAnimationFrame(tick);
    const interval = window.setInterval(tick, 1000);
    return () => { cancelAnimationFrame(frame); window.clearInterval(interval); };
  }, [confirm, challenge]);

  return <form action={action} className="entry-step entry-enter" key={confirm ? "otp" : "email"}
    aria-busy={pending} onReset={(event) => event.preventDefault()}>
    <input type="hidden" name="next" value={next} />
    <div className="entry-step-content">
      <h1>{confirm ? "Проверь почту" : "Вход по почте"}</h1>
      <p className="entry-lead" role={confirm ? "status" : undefined}>
        {confirm ? <>{state.sent ? "Новый код отправлен на " : "Код отправлен на "}<strong>{state.email}</strong>.</>
          : "Отправим одноразовый код на твой e-mail."}
      </p>
      <div className="entry-fields">
        {confirm ? <>
          <label htmlFor="login-token">Код из письма</label>
          <input ref={tokenInput} className="entry-input entry-code" id="login-token" name="token" inputMode="numeric"
            autoComplete="one-time-code" maxLength={10} required value={code}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !pending && primary.current) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit(primary.current);
              }
            }}
            onChange={(event) => setCode(event.target.value)} aria-invalid={Boolean(state.error)}
            aria-describedby={state.error ? "login-error" : undefined} />
        </> : <>
          <label htmlFor="login-email">Электронная почта</label>
          <input ref={inputRef} className="entry-input" type="email" id="login-email" name="email" inputMode="email"
            placeholder="name@example.com" autoComplete="email" maxLength={254} required
            value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(state.error)}
            aria-describedby={state.error ? "login-error" : undefined} />
        </>}
        {state.error && <p className="entry-error" id="login-error" role="alert">{state.error}</p>}
      </div>
      {confirm && <div className="entry-email-actions">
        <button type="submit" className="entry-text" name="intent" value="reset" formNoValidate disabled={pending}>Изменить почту</button>
        <button type="submit" className="entry-text" name="intent" value="resend" formNoValidate disabled={pending || cooldown > 0}>
          {cooldown > 0 ? `Повтор через ${cooldown} с` : "Отправить код снова"}
        </button>
      </div>}
    </div>
    <div className="entry-dock">
      <button ref={primary} className="entry-action entry-primary" type="submit" name="intent"
        value={confirm ? "verify" : "send"} disabled={pending}>
        {pending ? "Подождите…" : confirm ? "Подтвердить код" : "Получить код"}<ArrowRight aria-hidden="true" />
      </button>
    </div>
  </form>;
}
