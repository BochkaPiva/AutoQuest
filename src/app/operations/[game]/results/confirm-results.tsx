"use client";

import { useRef, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { confirmResults } from "./actions";
import { useDialogMotion } from "@/components/use-dialog-motion";

export function ConfirmResults({ game, version }: { game: string; version: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useDialogMotion(dialog);
  const router = useRouter();
  const [pending, transition] = useTransition();
  const [error, setError] = useState("");

  function confirm() {
    setError("");
    transition(async () => {
      try {
        const reply = await confirmResults(game, version);
        if (reply.error) setError(reply.error);
        else router.refresh();
      } catch (reason) {
        unstable_rethrow(reason);
        setError("Связь пропала. Повтори попытку.");
      }
    });
  }

  return <>
    <div className="results-actions">
      <button type="button" className="button primary" disabled={pending} onClick={() => dialog.current?.showModal()}>
        {pending ? "Утверждаем…" : "Утвердить итоги"}
      </button>
    </div>
    {error && <p className="results-error" role="alert">{error}</p>}
    <dialog ref={dialog} className="results-confirm" aria-labelledby="results-confirm-title">
      <form method="dialog">
        <h2 id="results-confirm-title">Утвердить итоги?</h2>
        <p>Порядок финиша будет сохранён в протоколе игры.</p>
        <div className="results-actions">
          <button className="button secondary" value="cancel">Отмена</button>
          <button className="button primary" value="confirm" onClick={confirm}>Подтвердить</button>
        </div>
      </form>
    </dialog>
  </>;
}
