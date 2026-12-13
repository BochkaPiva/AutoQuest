"use client";

import { useState, useSyncExternalStore } from "react";
import "./authenticator-code.css";

const subscribe = () => () => {};
const digits = (text: string) => text.replace(/\D/g, "").slice(0, 6);

export function AuthenticatorCode({ id, code, pending, error, onChange }: {
  id: string; code: string; pending: boolean; error?: string; onChange: (value: string) => void;
}) {
  // The six cells mirror this input. Wait for the handlers before accepting autofill.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [range, setRange] = useState([0, 0]);
  function update(value: string) {
    onChange(value);
    setRange([value.length, value.length]);
  }

  return <div className="authenticator-field">
    <label htmlFor={id}>Код из приложения</label>
    <div className="authenticator-slots" data-invalid={Boolean(error)} data-pending={pending}>
      <input id={id} type="text" name="code" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code"
        required disabled={!ready} readOnly={pending} value={code} aria-invalid={Boolean(error)} aria-describedby={error ? id + "-error" : undefined}
        onChange={event => update(digits(event.target.value))}
        onSelect={({ currentTarget }) => setRange([currentTarget.selectionStart ?? 0, currentTarget.selectionEnd ?? 0])}
        onClick={({ currentTarget, clientX }) => {
          const cells = currentTarget.parentElement!.querySelectorAll(".authenticator-digit");
          const hit = Array.from(cells).findIndex(cell => clientX <= cell.getBoundingClientRect().right);
          const start = hit < 0 ? code.length : Math.min(hit, code.length);
          currentTarget.setSelectionRange(start, Math.min(start + 1, code.length));
        }}
        onPaste={event => {
          const pasted = digits(event.clipboardData.getData("text"));
          if (pasted.length !== 6 || pending) return;
          event.preventDefault();
          update(pasted);
        }} />
      {Array.from({ length: 6 }, (_, index) => {
        const active = range[0] === range[1] ? index === Math.min(range[0], 5) : index >= range[0] && index < range[1];
        return <span key={index} aria-hidden="true" className="authenticator-digit" data-active={active}>
          {code[index] && <span key={code[index]}>{code[index]}</span>}
        </span>;
      })}
    </div>
    {error && <p id={id + "-error"} role="alert">{error}</p>}
  </div>;
}
