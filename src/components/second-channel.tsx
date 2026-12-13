"use client";

import Image from "next/image";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { ChannelOperation, ChannelScript, ChannelState } from "@/lib/second-channel";
import styles from "./second-channel.module.css";

type Send = (operation: ChannelOperation, answer: string) => Promise<string>;
const feedback: Record<string, string> = {
  wrong: "Сигнал не совпал. Сверьте оба документа и попробуйте ещё раз.",
  slow: "Дайте мне пару секунд на настройку.",
  changed: "Состав изменился. Проверьте свободные места.",
  closed: "Канал закрыт. Вернитесь к заданию.",
  offline: "Нет подтверждения. Проверьте связь и состояние канала.",
};

export function SecondChannel({ state, send, disabled, preview = false }: {
  state: ChannelState; send: Send; disabled: boolean; preview?: boolean;
}) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const { slot, solo, firstTaken, secondTaken, ending } = state;
  const ready = solo || (firstTaken && secondTaken);
  async function act(op: ChannelOperation) {
    if (busy || disabled) return;
    setBusy(true);
    setNote("");
    try {
      const result = await send(op, op === "answer" ? answer.trim() : "");
      if (result === "ok") setAnswer("");
      else setNote(feedback[result] ?? feedback.offline);
    } catch { setNote(feedback.offline); }
    finally { setBusy(false); }
  }
  const status = ending ? "Запись открыта" : solo ? "Оба документа у тебя"
    : ready ? "Оба оператора на связи" : slot ? "Ждём второго оператора" : "Нужны два оператора";
  return <details className={styles.panel}>
    <summary>
      <Image src={`/images/shum/${ending ? "success" : slot ? "focused" : "curious"}.png`}
        width={58} height={58} alt="" />
      <span><strong>Второй канал</strong><small aria-live="polite">{preview ? "Тест · " : "ШУМ · "}{status}</small></span>
      <ChevronDown aria-hidden="true" />
    </summary>
    <div className={styles.body}>
      <p>{ending || state.intro}</p>
      {!ending && <>
        <small>До сдачи локации. На очки и время не влияет.</small>
        {!slot && !solo && <div className={styles.row}>
          {(["first","second"] as const).map((op,i) => {
            const taken = i === 0 ? firstTaken : secondTaken;
            return <button key={op} type="button" disabled={busy || disabled || taken} onClick={() => act(op)}>
              {taken ? `Место ${i+1} занято` : `Оператор ${i+1}`}
            </button>;
          })}
        </div>}
        {!slot && solo && <button className={styles.primary} type="button" disabled={busy || disabled}
          onClick={() => act("first")}>Открыть документы</button>}
        {[state.first,state.second].map((doc,i) => doc && <div className={styles.paper} key={i}>
          <small>Оператор {i+1}</small><p>{doc}</p>
        </div>)}
        {!!slot && ready && <form className={styles.row} onSubmit={event => {
          event.preventDefault(); event.stopPropagation(); void act("answer");
        }}>
          <input value={answer} maxLength={80} aria-label="Ответ ШУМу" placeholder="Общий ответ" autoComplete="off"
            onChange={event => setAnswer(event.target.value)} />
          <button type="submit" className={styles.primary} disabled={busy || disabled || !answer.trim()}>Передать</button>
        </form>}
        {!!slot && !preview && <button type="button" disabled={busy || disabled}
          onClick={() => act("leave")}>Освободить место</button>}
        {(disabled || note) && <small role="status">{disabled ? "Дождись связи и продолжения игры." : note}</small>}
      </>}
      {preview && ending && <button type="button" onClick={() => act("leave")}>Повторить пробу</button>}
    </div>
  </details>;
}

export function ChannelPreview({ script }: { script: ChannelScript }) {
  const [solved, setSolved] = useState(false);
  const normalize = (s: string) => s.replace(/\s/g,"").toLowerCase();
  return <SecondChannel preview disabled={false}
    state={{ ...script, version: 0, solo: true, slot: 1, firstTaken: true, secondTaken: false,
      ending: solved ? script.ending : undefined }}
    send={async (op, answer) => {
      if (op === "answer" && normalize(answer) !== normalize(script.answer)) return "wrong";
      setSolved(op === "answer");
      return "ok";
    }} />;
}
