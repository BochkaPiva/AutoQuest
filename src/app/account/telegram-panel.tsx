"use client";

import Image from "next/image";
import { useActionState, useEffect, useState } from "react";
import { ArrowUpRight, Check, Send } from "lucide-react";
import { telegramBotUrl } from "@/lib/telegram";
import type { TelegramStatus } from "@/lib/telegram-connection";
import { addTelegramLogin, changeTelegram } from "./telegram-actions";

const notices: Record<string, string> = {
  login_linked: "Теперь в этот профиль можно войти через Telegram.",
  login_cancelled: "Подключение входа отменено.",
  login_failed: "Не удалось подключить вход. Если Telegram уже открывает другой профиль, войди в него отдельно.",
  login_wrong: "Для входа выбери тот же Telegram, который подключён к ШУМу.",
  login_review: "Проверка входа не завершилась. Подключение входа требует проверки.",
};

export function TelegramPanel({ initial, pairUrl, available, allowLoginLink, notice }: {
  initial: TelegramStatus | null; pairUrl: string | null; available: boolean; allowLoginLink: boolean; notice?: string;
}) {
  const [feedback, action, pending] = useActionState(changeTelegram, {});
  const [observed, setObserved] = useState(initial);
  const state = observed?.state ?? "idle";
  const waiting = state === "waiting";
  const [disconnect, setDisconnect] = useState(false);

  useEffect(() => {
    if (!waiting) return;
    const request = new AbortController();
    let checking = false;
    async function check() {
      if (document.visibilityState !== "visible" || checking) return;
      checking = true;
      try {
        const reply = await fetch("/api/telegram/connection", { signal: request.signal });
        if (reply.ok) {
          const value = await reply.json() as TelegramStatus;
          if (!request.signal.aborted && value.state !== "waiting") setObserved(value);
        }
      } catch {
        // A temporary connection loss leaves the link usable.
      } finally { checking = false; }
    }
    const timer = window.setInterval(check, 2500);
    document.addEventListener("visibilitychange", check);
    return () => {
      request.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [waiting]);

  return <section className="shum-connection" id="telegram" aria-labelledby="shum-connection-title">
    <header>
      <Image src="/images/shum.webp" alt="" width={79} height={65} />
      <div>
        <h2 id="shum-connection-title">ШУМ в Telegram</h2>
        <p role="status">{state === "connected" ? <>На связи {observed?.label && <span>· {observed.label}</span>}</>
          : state === "blocked" ? "ШУМ потерял связь"
          : state === "confirm" ? "Сигнал получен"
          : waiting ? "Ждём Start в Telegram" : "Личные приглашения и допуск в экипаж"}</p>
      </div>
      {state === "connected" && <Check className="shum-connected-icon" aria-hidden="true" />}
    </header>
    {!initial && <p className="form-note">Подключение сейчас недоступно.</p>}
    {notice && notices[notice] && <p className="form-note" role="status">{notices[notice]}</p>}
    {state === "connected" && observed?.loginLinked && <p className="form-note">
      {observed.loginMatches ? "Вход через Telegram подключён к этому профилю." : "Проверь, какой Telegram используется для входа."}
    </p>}
    {state === "connected" && allowLoginLink && !observed?.loginLinked &&
      <form action={addTelegramLogin} className="shum-action">
        <button className="button secondary"><Send aria-hidden="true" />Разрешить вход через Telegram</button>
      </form>}
    {(initial || available) && <form action={action} aria-busy={pending} className="shum-action">
      {state === "confirm" && <>
        <p className="shum-confirm">Подключить <strong>{observed?.label ?? "этот аккаунт Telegram"}</strong> к профилю?</p>
        <button className="button primary" name="intent" value="confirm" disabled={pending || !available}>Подтвердить Telegram<Check aria-hidden="true" /></button>
        <button className="text-button" name="intent" value="cancel" disabled={pending}>Отменить</button>
      </>}
      {waiting && pairUrl && <>
        <a className="button primary" href={pairUrl} target="_blank" rel="noopener noreferrer">Открыть ШУМа и нажать Start<ArrowUpRight aria-hidden="true" /></a>
        <button className="text-button" name="intent" value="cancel" disabled={pending}>Отменить</button>
      </>}
      {(state === "idle" || state === "blocked" || (waiting && !pairUrl)) && <>
        {state === "blocked" && <p className="form-note">Разблокируй бота и нажми Start, чтобы восстановить связь.</p>}
        {available && <button className="button primary" name="intent" value="start" disabled={pending}>
          <Send aria-hidden="true" />{waiting ? "Получить новую ссылку" : state === "blocked" ? "Восстановить связь" : "Подключить Telegram"}
        </button>}
        {!available && initial && <p className="form-note">Подключение сейчас недоступно.</p>}
      </>}
      {state === "connected" && !disconnect && <div className="shum-actions-row">
        <a className="text-button" href={telegramBotUrl} target="_blank" rel="noopener noreferrer">Открыть чат</a>
        <button className="text-button" type="button" onClick={() => setDisconnect(true)}>Отключить ШУМа</button>
      </div>}
      {state === "connected" && disconnect && <>
        <p className="form-note">ШУМ перестанет отправлять личные сообщения.</p>
        <div className="shum-actions-row">
          <button className="button secondary" name="intent" value="disconnect" disabled={pending}>Отключить</button>
          <button className="text-button" type="button" onClick={() => setDisconnect(false)}>Оставить</button>
        </div>
      </>}
      {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
    </form>}
  </section>;
}
