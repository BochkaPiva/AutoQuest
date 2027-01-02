"use client";

import { SuccessToast } from "@/components/success-toast";
import { AuthenticatorCode } from "@/components/authenticator-code";
import { SelectField } from "@/components/select-field";
import { useDialogMotion } from "@/components/use-dialog-motion";

import { Copy, Plus, QrCode, ShieldCheck } from "lucide-react";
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
  return <form className="security-form player-panel" action={submit} aria-busy={pending}>
    <header className="security-intro"><span className="security-emblem"><ShieldCheck aria-hidden="true" /></span>
      <h1>{enrollment || !factors.length ? "Двухфакторная защита" : "Подтвердите вход"}</h1>
      <p>{enrollment ? "Добавь MADZONE в приложение-аутентификатор и введи код для проверки."
        : !factors.length ? "При входе понадобится одноразовый код. Для настройки открой приложение-аутентификатор на телефоне."
        : "Введи 6 цифр из приложения-аутентификатора."}</p>
    </header>
    {enrollment ? <>
      <div className="security-setup">
        <h2>1. Добавь аккаунт</h2>
        <p>Скопируй ключ в приложение или отсканируй QR-код другим устройством.</p>
        <div className="security-desktop-qr">{qr}</div>
        <button type="button" className="player-button player-button-secondary security-show-qr" onClick={() => qrDialog.current?.showModal()}>
          <QrCode size={18} />Показать QR-код</button>
        <dialog ref={qrDialog} className="security-dialog" aria-label="QR-код для настройки" data-swipe-sheet="">
          <div className="sheet-grip" data-sheet-grip="" aria-hidden="true" />
          <h2>QR-код для настройки</h2><p>Отсканируй код другим устройством.</p>{qr}
          <button type="button" className="player-button player-button-secondary player-button-wide" onClick={() => qrDialog.current?.close()}>Закрыть</button>
        </dialog>
        <span className="security-key-label">Ключ настройки</span>
        <div className="security-secret">
          <button type="button" className="player-button player-button-secondary" aria-label={showKey ? "Скрыть ключ" : "Показать ключ"}
            aria-pressed={showKey} onClick={() => setShowKey(!showKey)}>
            <code className="security-key">{showKey ? enrollment.secret : "•••• •••• •••• ••••"}</code>
          </button>
          <button type="button" className="icon-button" aria-label="Скопировать ключ" onClick={async () => {
            setCopyStatus("");
            try { await navigator.clipboard.writeText(enrollment.secret); setCopyStatus("Ключ скопирован."); }
            catch { setCopyStatus("Покажите ключ и скопируйте вручную."); }
          }}><Copy size={17} /></button>
        </div>
        {copyStatus === "Ключ скопирован." ? <SuccessToast message={copyStatus} onDismiss={() => setCopyStatus("")} /> :
          copyStatus && <p className="form-note" role="status">{copyStatus}</p>}
      </div>
      <input type="hidden" name="factor" value={enrollment.id} />
    </> : factors.length > 1 ? <SelectField label="Аутентификатор" name="factor" required
      options={factors.map(factor => ({ value: factor.id, label: factor.label }))} />
      : factors.length === 1 ? <input type="hidden" name="factor" value={factors[0].id} /> : null}
    {(enrollment || factors.length > 0) && <div className="security-verify">
      {enrollment && <h2>2. Подтверди подключение</h2>}
      <AuthenticatorCode id="totp-code" code={code} error={visibleError} pending={pending}
        onChange={value => { setCode(value); setRetrying(true); }} />
      <button className="player-button player-button-primary player-button-wide" name="intent" value="verify" disabled={pending || code.length !== 6} onClick={() => setRetrying(false)}>
        {pending ? "Проверяем…" : visibleError ? "Повторить" : "Подтвердить"}
      </button>
    </div>}
    {!enrollment && <button className={factors.length ? "security-add" : "player-button player-button-wide player-button-primary"}
      name="intent" value="setup" type="submit" formNoValidate disabled={pending}>
      {factors.length > 0 && <Plus aria-hidden="true" />}
      {pending ? "Подождите…" : factors.length ? "Добавить аутентификатор" : "Настроить аутентификатор"}
    </button>}
    {state.error && !enrollment && !factors.length && <p className="form-note error" role="alert">{state.error}</p>}
  </form>;
}
