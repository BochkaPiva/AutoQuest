"use client";

import { SelectField } from "@/components/select-field";
import { useDialogMotion } from "@/components/use-dialog-motion";

import { Copy, QrCode, ShieldCheck } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { setupTotp, verifyTotp, type SecurityState } from "./actions";

export function SecurityForm({ factors, next, arrival }: { factors: { id: string; label: string }[]; next: string; arrival: boolean }) {
  const [state, submit, pending] = useActionState(async (previous: SecurityState, form: FormData) => {
    if (form.get("intent") === "setup") return setupTotp();
    return { ...previous, ...await verifyTotp(next, form, arrival) };
  }, {});
  const enrollment = state.enrollment;
  const [code, setCode] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const qrDialog = useRef<HTMLDialogElement>(null);
  useDialogMotion(qrDialog, "(max-width: 879px)", Boolean(enrollment));
  const [showKey, setShowKey] = useState(false);
  const visibleError = retrying ? undefined : state.error;
  const qr = enrollment && (
    // The authenticator QR contains an ephemeral secret and stays in the browser.
    // eslint-disable-next-line @next/next/no-img-element
    <img className="security-qr" src={enrollment.qr} alt="QR-код настройки второго фактора" width={180} height={180} />
  );
  return <form className="security-form" action={submit} aria-busy={pending}>
    <header className="security-intro"><ShieldCheck size={28} aria-hidden="true" />
      <h1>{enrollment || !factors.length ? "Настройте второй фактор" : "Подтвердите вход"}</h1>
      <p>{enrollment || !factors.length ? "Добавьте MADZONE в приложение-аутентификатор." : "Введите 6 цифр из приложения-аутентификатора."}</p>
    </header>
    {enrollment ? <>
      <div className="security-setup">
        <h2>Добавьте MADZONE</h2>
        <div className="security-desktop-qr">{qr}</div>
        <button type="button" className="button secondary security-show-qr" onClick={() => qrDialog.current?.showModal()}>
          <QrCode size={18} />Показать QR-код</button>
        <dialog ref={qrDialog} className="security-dialog" aria-label="QR-код для настройки" data-swipe-sheet="">
          <div className="sheet-grip" data-sheet-grip="" aria-hidden="true" />
          <h2>QR-код для настройки</h2><p>Отсканируйте код другим устройством.</p>{qr}
          <button type="button" className="button secondary" onClick={() => qrDialog.current?.close()}>Закрыть</button>
        </dialog>
        <div className="security-secret">
          <button type="button" className="button secondary" aria-label={showKey ? "Скрыть ключ" : "Показать ключ"}
            aria-pressed={showKey} onClick={() => setShowKey(!showKey)}>
            <code className="security-key">{showKey ? enrollment.secret : "•••• •••• •••• ••••"}</code>
          </button>
          <button type="button" className="icon-button" aria-label="Скопировать ключ" onClick={async () => {
            try { await navigator.clipboard.writeText(enrollment.secret); setCopyStatus("Ключ скопирован."); }
            catch { setCopyStatus("Покажите ключ и скопируйте вручную."); }
          }}><Copy size={17} /></button>
        </div>
        {copyStatus && <p className="form-note" role="status">{copyStatus}</p>}
      </div>
      <input type="hidden" name="factor" value={enrollment.id} />
    </> : factors.length > 1 ? <SelectField label="Аутентификатор" name="factor" required
      options={factors.map(factor => ({ value: factor.id, label: factor.label }))} />
      : factors.length === 1 ? <input type="hidden" name="factor" value={factors[0].id} /> : null}
    {(enrollment || factors.length > 0) && <div className="security-verify">
      <label htmlFor="totp-code">Код из приложения</label>
      <div className="security-code" data-error={Boolean(visibleError)}>
        <input id="totp-code" name="code" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
          autoComplete="one-time-code" required readOnly={pending} value={code}
          aria-invalid={Boolean(visibleError)} aria-describedby={visibleError ? "security-error" : undefined}
          onChange={event => { setCode(event.target.value.replace(/[^0-9]/g, "")); setRetrying(true); }} />
        <span aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span key={index}>{code[index] || "–"}</span>)}</span>
      </div>
      {visibleError && <p id="security-error" className="form-note error" role="alert">{visibleError}</p>}
      <button className="button primary" name="intent" value="verify" disabled={pending || code.length !== 6} onClick={() => setRetrying(false)}>
        {pending ? "Проверяем…" : visibleError ? "Повторить" : "Подтвердить"}
      </button>
    </div>}
    {!enrollment && <button className={factors.length ? "button secondary" : "button primary"}
      name="intent" value="setup" type="submit" formNoValidate disabled={pending}>
      {pending ? "Подождите…" : factors.length ? "Добавить аутентификатор" : "Настроить аутентификатор"}
    </button>}
    {state.error && !enrollment && !factors.length && <p className="form-note error" role="alert">{state.error}</p>}
  </form>;
}
