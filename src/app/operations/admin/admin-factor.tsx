"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState, useTransition } from "react";
import { confirmTotp, listVerifiedTotp } from "@/app/account/security/actions";
import { SelectField } from "@/components/select-field";
import { secondFactorUrl } from "@/lib/auth-destination";
import { ControlModal } from "./control-modal";
import "./command-desk.css";

function FactorDialog({ destination, onClose, onVerified }: {
  destination: string; onClose: () => void; onVerified: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<Awaited<ReturnType<typeof listVerifiedTotp>>>();
  const [factor, setFactor] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [pending, start] = useTransition();
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    listVerifiedTotp().then(response => {
      if (!active) return;
      setOptions(response);
      setFactor(response.factors?.[0]?.id ?? "");
    }).catch(() => { if (active) setOptions({ error: "Проверь связь и повтори." }); });
    return () => { active = false; };
  }, [attempt]);

  return <ControlModal dialog={dialog} title="Подтверди второй фактор" confirmation onClose={onClose}>
    {options?.error ? <div className="control-form">
      <p role="alert">{options.error}</p>
      <button type="button" className="control-button" onClick={() => { setOptions(undefined); setAttempt(value => value + 1); }}>Повторить</button>
    </div> : !options ? <p role="status">Загружаем аутентификаторы…</p>
      : !options.factors?.length ? <div className="control-form">
        <p>Сначала подключи аутентификатор в настройках безопасности.</p>
        <Link className="control-button" href={secondFactorUrl(destination)}>Настроить 2FA</Link>
      </div> : <form className="control-form" aria-busy={pending} onSubmit={event => {
        event.preventDefault();
        event.stopPropagation();
        if (pending) return;
        setError("");
        start(async () => {
          try {
            const result = await confirmTotp(factor, code);
            if (result.error) { setError(result.error); return; }
            dialog.current?.close();
            onVerified();
          } catch { setError("Не удалось проверить код. Проверь связь и повтори."); }
        });
      }}>
        <p>Введи шесть цифр из приложения-аутентификатора.</p>
        {options.factors.length > 1 && <SelectField label="Аутентификатор" value={factor} onValueChange={setFactor}
          options={options.factors.map(({ id, label }) => ({ value: id, label }))} disabled={pending} />}
        <label>Код из приложения<input className="field" name="code" inputMode="numeric" autoComplete="one-time-code"
          pattern="[0-9]{6}" maxLength={6} required value={code} disabled={pending}
          onChange={event => setCode(event.target.value.replace(/\D/g, ""))} /></label>
        {error && <p className="form-note error" role="alert">{error}</p>}
        <div className="control-dialog-actions">
          <button type="button" className="control-button" disabled={pending} onClick={() => dialog.current?.close()}>Отмена</button>
          <button type="submit" className="control-button is-primary" disabled={pending || code.length !== 6}>
            {pending ? "Проверяем…" : "Подтвердить"}
          </button>
        </div>
      </form>}
  </ControlModal>;
}

export function AdminFactor({ destination, automatic = false, onVerified, label = "Подтвердить второй фактор", className }: {
  destination: string; automatic?: boolean; onVerified?: () => void; label?: string; className?: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!automatic) return;
    const frame = requestAnimationFrame(() => setHost(trigger.current?.closest("main") ?? document.body));
    return () => cancelAnimationFrame(frame);
  }, [automatic]);
  return <>
    <button ref={trigger} type="button" aria-haspopup="dialog" className={className ?? "control-button"}
      onClick={event => setHost(event.currentTarget.closest("main") ?? document.body)}>{label}</button>
    {host && createPortal(<FactorDialog destination={destination} onClose={() => {
      setHost(null);
      trigger.current?.focus({ preventScroll: true });
    }} onVerified={() => {
      if (onVerified) requestAnimationFrame(onVerified);
      else router.refresh();
    }} />, host)}
  </>;
}
