"use client";

import { Trash2 } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { AdminFactor } from "./admin/admin-factor";
import { removeGame, type Removal } from "./remove-game-action";
import s from "./remove-game.module.css";

const feedback = {
  stale: "Данные изменились. Проверь игру ещё раз.",
  error: "Ответ не получен. Проверь связь и повтори проверку.",
  running: "Сначала заверши игру на пульте диспетчера. Во время игры и на паузе удаление заблокировано.",
  official: "Итоги уже утверждались. Чтобы сохранить протокол и награды, удалить эту игру нельзя.",
  linked: "У этой игры есть приквел. Сначала проверь связанные игры. Удалять их вместе нельзя.",
  admin_only: "Удалить эту игру может комендант города или главный администратор.",
  forbidden: "Игра недоступна. Обнови страницу и проверь свой доступ к городу.",
  removed: "Уже удалено.",
  mfa: "Чтобы продолжить, подтверди второй фактор.",
};

export function RemoveGame({ target, title, draft = false, expanded = false, destination = "/operations/builder" }: {
  target: string; title: string; draft?: boolean; expanded?: boolean; destination?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const label = useId();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Removal>();
  const action = draft ? "Удалить черновик" : "Удалить игру";

  function check(confirm = false) {
    start(async () => {
      try {
        const response = await removeGame(target, draft, confirm ? result?.details : undefined);
        if (response.state === "removed") dialog.current?.close();
        setResult(response);
      } catch {
        setResult({ state: "error" });
      }
    });
  }

  return <>
    <button className={s.trigger} type="button" aria-haspopup="dialog"
      aria-label={expanded ? action : action + " «" + title + "»"} title={action}
      onClick={() => {setResult(undefined); dialog.current?.showModal(); check();}}>
      <Trash2 size={18} aria-hidden="true"/>{expanded && action}
    </button>
    <dialog ref={dialog} className={s.dialog} aria-labelledby={label}
      onCancel={e=>{ if (pending && result?.state === "confirm") e.preventDefault(); }}>
      <h2 id={label}>{action}?</h2>
      <strong>{result?.details?.title ?? title}</strong>
      {!result ? <p role="status">Проверяем доступ и состояние игры…</p> :
        result.state === "confirm" && result.details ? <>
          {draft ? <p>Черновик исчезнет из конструктора.{result.details.review === "pending" && " Заявка на согласование будет отозвана."}</p> : <>
            <p>{result.details.ranked ? "Зачётная игра" : "Незачётная игра"} · Заявок — {result.details.entries}</p>
            <p>Игра исчезнет из афиши, пульта и профилей игроков. Войти в неё больше не получится.</p>
            {!!result.details.entries && <p>Коды, опыт и награды за эту игру перестанут учитываться у участников.</p>}
          </>}
          <p>Запись сохранится в архиве Командования.</p>
        </> : result.state !== "confirm" && <p role="alert">{feedback[result.state]}</p>}
      {result?.state === "mfa" && <AdminFactor destination={destination} automatic onVerified={() => check()}/>}
      <div className={s.actions}>
        <button type="button" onClick={()=>dialog.current?.close()} disabled={pending && result?.state === "confirm"}>
          {result?.state === "confirm" ? "Отмена" : "Закрыть"}
        </button>
        {result?.state === "confirm" && result.details && <button type="button" disabled={pending}
          className={s.danger} onClick={()=>check(true)}>{pending ? "Удаляем…" : "Удалить"}</button>}
        {(result?.state === "error" || result?.state === "stale") && <button type="button" disabled={pending}
          onClick={()=>check()}>Проверить снова</button>}
      </div>
    </dialog>
  </>;
}
