"use client";

import { useEffect, useRef, useState } from "react";
import { useDialogMotion } from "@/components/use-dialog-motion";
import { timeOnRoute } from "@/lib/game-results";
import type { StageAction, StageCompletionState } from "@/lib/live-game-room";

const labels = {
  complete: "Сдать локацию",
  skip_code: "Слить один код",
  surrender: "Сдаться",
} as const;

export function StageCompletionControls({ state, remaining, penalty, disabled, submit }: {
  state: StageCompletionState; remaining: number | null; penalty: number; disabled: boolean;
  submit: (action: StageAction) => Promise<boolean>;
}) {
  const [action, setAction] = useState<StageAction>("complete");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useDialogMotion(dialog, "(max-width: 879px)");
  const counted = Math.min(state.threshold, state.found + state.skipped + (state.credited ?? 0));
  const missing = state.threshold - counted;
  const surrenderPenalty = state.surrenderPenaltySeconds ?? 0;
  const ready = !missing && !state.channelPending;
  const availability = { complete: ready, skip_code: missing > 0 && state.skipRemaining > 0, surrender: !ready && remaining === 0 };
  const available = availability[action];
  const canConfirm = available && !disabled && !sending;
  const minutes = Math.floor((remaining ?? 0) / 60);
  const seconds = String((remaining ?? 0) % 60).padStart(2, "0");

  useEffect(() => {
    if (!available && !sending) dialog.current?.close();
  }, [available, sending]);

  function show(next: StageAction) {
    if (!availability[next] || disabled || sending) return;
    setAction(next);
    setFailed(false);
    dialog.current?.showModal();
    cancel.current?.focus();
  }

  async function confirm() {
    if (!canConfirm) return;
    setSending(true);
    const finished = await submit(action);
    setSending(false);
    setFailed(!finished);
    if (finished) dialog.current?.close();
  }

  return <section className="room-completion" aria-label="Сдача локации">
    <dl>
      <div><dt>Для сдачи</dt><dd>{counted} / {state.threshold}</dd></div>
      {state.channelPending != null && <div><dt>Второй канал</dt><dd>{state.channelPending ? "Нужно решить" : "Решён"}</dd></div>}
      {state.originalThreshold != null && <div><dt>Диспетчер снизил порог</dt><dd>{state.originalThreshold} → {state.threshold}</dd></div>}
      {Boolean(state.credited) && <div><dt>Служебный зачёт</dt><dd>{state.credited}</dd></div>}
      {(state.skipRemaining > 0 || state.skipped > 0) && <>
        <div><dt>Сливов использовано</dt><dd>{state.skipped}</dd></div>
        <div><dt>Сливов осталось</dt><dd>{state.skipRemaining}</dd></div>
      </>}
      {penalty > 0 && <div><dt>Штраф экипажа</dt><dd>+{timeOnRoute(penalty)}</dd></div>}
      {remaining !== null && remaining > 0 && !ready && <div><dt>Можно сдаться через</dt><dd>{minutes}:{seconds}</dd></div>}
    </dl>
    <div className="room-completion-actions">
        {availability.skip_code && <button type="button" className="button secondary" disabled={disabled}
          onClick={() => show("skip_code")}>{labels.skip_code}</button>}
        {availability.surrender && <button type="button" className="button secondary" disabled={disabled}
          onClick={() => show("surrender")}>{labels.surrender}</button>}
        <button type="button" className="button primary" disabled={disabled || !ready} onClick={() => show("complete")}>
          {labels.complete}
        </button>
    </div>
    <dialog ref={dialog} className="room-map-dialog" aria-label={labels[action]} data-swipe-sheet="" aria-busy={sending}
      onCancel={event => { if (sending) event.preventDefault(); }}>
      <div className="sheet-grip" data-sheet-grip="" aria-hidden="true" />
      <h2>{labels[action]}?</h2>
      <p>{action === "skip_code" ? `Один зачёт в порог. Штраф за слив +${state.skipPenaltySeconds / 60} мин, останется сливов: ${Math.max(0, state.skipRemaining - 1)}.`
        : "Экипаж перейдёт дальше. Уже найденные коды и начисленные штрафы сохранятся."}</p>
      {action === "surrender" && surrenderPenalty > 0 &&
        <p>Кодов до порога — {missing}. {state.channelPending && "Второй канал не решён. "}К зачётному времени добавится +{timeOnRoute(surrenderPenalty)}.</p>}
      {failed && <p className="form-note error" role="status">Подтверждение не получено. Повтор проверит тот же запрос.</p>}
      <button type="button" className="button primary" disabled={!canConfirm}
        onClick={() => void confirm()}>{sending ? "Подтверждаем…" : "Подтвердить"}</button>
      <button ref={cancel} type="button" className="button secondary" disabled={sending} onClick={() => dialog.current?.close()}>Назад</button>
    </dialog>
  </section>;
}
