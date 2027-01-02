"use client";

import { SuccessToast } from "@/components/success-toast";
import Image from "next/image";
import { useActionState, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronRight, Send } from "lucide-react";
import { PlayerDialog } from "@/components/player-dialog";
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

export function TelegramPanel({ initial, pairUrl, available, allowLoginLink, notice, detailed = false }: {
  initial: TelegramStatus | null; pairUrl: string | null; available: boolean; allowLoginLink: boolean; notice?: string; detailed?: boolean;
}) {
  const [feedback, action, pending] = useActionState(changeTelegram, {});
  const [observed, setObserved] = useState(initial);
  const state = observed?.state ?? "idle";
  const waiting = state === "waiting";
  const disconnect = useRef<HTMLDialogElement>(null);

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

  const connected = state === "connected";
  const primary = detailed ? "player-button player-button-primary player-button-wide" : "button primary";
  const secondary = detailed ? "player-button player-button-secondary" : "button secondary";
  const actions = <>
    {!initial && <p className="form-note">Подключение сейчас недоступно.</p>}
    {notice === "login_linked" ? <SuccessToast message={notices[notice]} consume="telegram" /> :
      notice && notices[notice] && <p className="form-note" role="status">{notices[notice]}</p>}
    {connected && observed?.loginMatches && <p className="form-note">Вход через Telegram подключён к этому профилю.</p>}
    {connected && allowLoginLink && !observed?.loginLinked &&
      <form action={addTelegramLogin} className="shum-action">
        <button className={secondary}><Send aria-hidden="true" />Разрешить вход через Telegram</button>
      </form>}
    {!connected && (initial || available) && <form action={action} aria-busy={pending} className="shum-action">
      {state === "confirm" && <>
        <p className="shum-confirm">Подключить <strong>{observed?.label ?? "этот аккаунт Telegram"}</strong> к профилю?</p>
        <button className={primary} name="intent" value="confirm" disabled={pending || !available}>Подтвердить Telegram<Check aria-hidden="true" /></button>
        <button className="text-button" name="intent" value="cancel" disabled={pending}>Отменить</button>
      </>}
      {waiting && pairUrl && <>
        <a className={primary} href={pairUrl} target="_blank" rel="noopener noreferrer">Открыть ШУМа и нажать Start<ArrowUpRight aria-hidden="true" /></a>
        <button className="text-button" name="intent" value="cancel" disabled={pending}>Отменить</button>
      </>}
      {(state === "idle" || state === "blocked" || (waiting && !pairUrl)) && <>
        {state === "blocked" && <p className="form-note">Разблокируй бота и нажми Start, чтобы восстановить связь.</p>}
        {available && <button className={primary} name="intent" value="start" disabled={pending}>
          {!detailed && <Send aria-hidden="true" />}
          {waiting ? "Получить новую ссылку" : state === "blocked" ? "Восстановить связь" : detailed ? "Подключить Telegram" : "Подключить уведомления"}
        </button>}
        {!available && initial && <p className="form-note">Подключение сейчас недоступно.</p>}
      </>}
      {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
    </form>}
  </>;

  if (detailed) return <div className="player-two-columns">
    {!connected ? <>
      <section className="player-panel player-shum-panel">
        <Image src="/images/shum.webp" alt="" width={112} height={112} />
        <h2>{waiting ? "Ждём подключения" : "Уведомления в Telegram"}</h2>
        <p>Приглашения в экипаж и напоминания об играх — в Telegram.</p>
        {actions}
      </section>
      {available && initial && <aside className="player-panel"><h2>Как подключить ШУМа</h2>
        <p>Открой бота MADZONE и нажми Start. После подтверждения вернись сюда, чтобы проверить подключение.</p>
      </aside>}
    </> : <>
      <section className="player-stack">
        <a className="player-shum-row" href={telegramBotUrl} target="_blank" rel="noopener noreferrer">
          <Image src="/images/shum.webp" alt="" width={44} height={44} />
          <span className="player-row-text"><strong>ШУМ</strong><small>Telegram подключён</small></span>
          <span className="player-row-end">Открыть чат<ChevronRight aria-hidden="true" /></span>
        </a>
        <div className="player-stack">{actions}</div>
      </section>
      <section className="player-panel">
        <strong>Управление связью</strong>
        <p>Отключение Telegram не удаляет аккаунт.</p>
        <button className={secondary} type="button" aria-haspopup="dialog"
          onClick={() => disconnect.current?.showModal()}>Отключить Telegram</button>
        <PlayerDialog title="Отключить Telegram" dialog={disconnect} confirmation>
          <p>Уведомления через бота перестанут приходить. Аккаунт сохранится.</p>
          <form action={action} aria-busy={pending}>
            <button className="player-button player-button-danger player-button-wide" name="intent" value="disconnect"
              disabled={pending}>{pending ? "Отключаем…" : "Отключить"}</button>
            {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
          </form>
        </PlayerDialog>
      </section>
    </>}
  </div>;

  return <section className="shum-connection" id="telegram" aria-labelledby="shum-connection-title">
    <header>
      <Image src="/images/shum.webp" alt="" width={79} height={65} />
      <div>
        <h2 id="shum-connection-title">ШУМ в Telegram</h2>
        <p role="status">{state === "connected" ? <>На связи {observed?.label && <span>· {observed.label}</span>}</>
          : state === "blocked" ? "ШУМ потерял связь"
          : state === "confirm" ? "Сигнал получен"
          : waiting ? "Ждём Start в Telegram" : "Личные приглашения и сообщения об играх"}</p>
      </div>
      {state === "connected" && <Check className="shum-connected-icon" aria-hidden="true" />}
    </header>
    {actions}
  </section>;
}
