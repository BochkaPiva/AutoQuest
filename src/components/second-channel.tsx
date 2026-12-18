"use client";

import Image from "next/image";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PlayerDialog } from "./player-dialog";
import { GameMediaPlayer } from "./game-media-player";
import { draftMediaUrl } from "@/lib/game-media";
import { channelScript, type SavedChannel, type ChannelOperation, type ChannelState } from "@/lib/second-channel";
import styles from "./second-channel.module.css";

type Send = (operation: ChannelOperation, answer: string) => Promise<string>;
const feedback: Record<string, string> = {
  wrong: "Сигнал не совпал. Проверьте материалы.",
  slow: "Дайте мне пару секунд на настройку.",
  changed: "Канал обновился. Проверьте роли и повторите действие.",
  closed: "Канал закрыт. Вернитесь к заданию.",
  offline: "Нет подтверждения. Проверьте связь и состояние канала.",
};

export function SecondChannel({ state, send, disabled, draft, mediaUrl, invitation }: {
  invitation?: string;
  state: ChannelState; send: Send; disabled: boolean; draft?: string; mediaUrl?: string;
}) {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [pending, setPending] = useState<ChannelOperation>();
  const [notice, setNotice] = useState<{ index: number; text: string }>();
  const [opened, setOpened] = useState(false);
  const panel = useRef<HTMLDetailsElement>(null);
  const prompt = useRef<HTMLDialogElement>(null);
  const shown = useRef(false);
  const { roles, ending, required } = state;
  const shared = state.mode === "shared";
  const mine = roles.filter(role => role.mine);
  const occupied = roles.filter(role => role.taken).length;
  const solved = roles.filter(role => role.solved).length;
  const allTaken = occupied === roles.length;
  const invite = Boolean(invitation && !disabled && !ending && (draft || (!mine.length && !allTaken)));
  useEffect(() => {
    if (!invite || shown.current || !invitation) return;
    const dialog = prompt.current;
    if (!dialog) return;
    const key = "madzone:channel-invite:" + invitation;
    try { if (!draft && sessionStorage.getItem(key)) return; } catch { /* In-memory guard below. */ }
    function show() {
      if (!dialog?.isConnected || shown.current || document.hidden || document.querySelector("dialog[open]")) return;
      if (panel.current?.open) { shown.current = true; return; }
      dialog.showModal();
      shown.current = true;
      try { if (!draft) sessionStorage.setItem(key, "1"); } catch { /* Private browsing. */ }
    }
    const frame = requestAnimationFrame(show);
    document.addEventListener("visibilitychange", show);
    document.addEventListener("close", show, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", show);
      document.removeEventListener("close", show, true);
    };
  }, [invite, invitation, draft]);
  const lastMine = roles.lastIndexOf(mine[mine.length - 1]);
  const blocked = !!pending || disabled;
  const progress = shared ? occupied : solved;
  const status = shared ? `Занято ${occupied}/${roles.length}` : `Решено ${solved}/${roles.length}`;
  const call = ending ? "ШУМ на связи" : mine.length ? "ШУМ слушает" : allTaken ? "ШУМ в эфире" : "ШУМ вызывает";
  const mode = shared
    ? roles.length === 1 ? "Займи роль и передай ответ." : "Займите все роли и сверьте материалы. Общий ответ отправит любой оператор."
    : "У каждой роли свой ответ. ШУМ откроет развязку, когда все справятся.";

  async function act(op: ChannelOperation, index: number) {
    if (blocked) return;
    const submitting = op.startsWith("answer:");
    const key = submitting && shared ? -1 : index;
    setPending(op);
    setNotice(undefined);
    try {
      const result = await send(op, submitting ? answers[key]?.trim() || "" : "");
      if (result === "ok") {
        setAnswers(prev => ({ ...prev, [key]: "" }));
      } else setNotice({ index, text: feedback[result] ?? feedback.offline });
    } catch {
      setNotice({ index, text: feedback.offline });
    } finally {
      setPending(undefined);
    }
  }

  function answerForm(index: number) {
    const key = shared ? -1 : index;
    const op = `answer:${index + 1}` as const;
    return <form className={styles.row} onSubmit={event => {
      event.preventDefault();
      event.stopPropagation();
      if (answers[key]?.trim()) void act(op, index);
    }}>
      <input value={answers[key] ?? ""} maxLength={80}
        aria-label={shared ? "Ответ ШУМу" : `Ответ ШУМу · ${roles[index].title}`}
        placeholder={shared ? "Общий ответ" : "Ответ роли"} autoComplete="off"
        autoCapitalize="none" spellCheck={false} enterKeyHint="send" readOnly={pending === op}
        onChange={event => {
          if (notice?.index === index) setNotice(undefined);
          setAnswers({ ...answers, [key]: event.target.value });
        }} />
      <button type="submit" className={styles.primary} disabled={blocked || !answers[key]?.trim()}>
        {pending === op ? "Передаю…" : "Передать"}
      </button>
    </form>;
  }

  return <>
    {invite && <PlayerDialog dialog={prompt} title="ШУМ вызывает">
      <div className={styles.invitation}>
        <div className={styles.signal}>
          <Image src="/images/shum/curious.png" width={76} height={76} alt="" />
          <div><strong>Второй канал</strong><small>Свободно ролей · {draft ? roles.length : roles.length - occupied} из {roles.length}</small></div>
        </div>
        <p>{state.intro}</p>
        <small>{shared ? "Один ответ на всех." : "У каждой роли свой ответ."} {required
          ? "Для сдачи локации нужно решить канал." : "Можно продолжить поиск кодов."}
          {state.combine && " Роли можно совмещать."}</small>
        <button type="button" className="button primary" onClick={() => {
          prompt.current?.close();
          if (!panel.current) return;
          panel.current.open = true;
          panel.current.querySelector("summary")?.focus({ preventScroll: true });
          requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "start" }));
        }}>Открыть канал</button>
        <button type="button" className="button secondary" onClick={() => prompt.current?.close()}>Позже</button>
      </div>
    </PlayerDialog>}
    <details className={styles.panel} ref={panel} onToggle={event => setOpened(event.currentTarget.open)}>
    <summary>
      <Image src={`/images/shum/${ending ? "success" : mine.length && !draft ? "focused" : "curious"}.png`}
        width={52} height={52} alt="" />
      <span className={styles.heading}>
        {!draft && <span className={styles.call}>{call}</span>}
        <strong>Второй канал</strong>
        <small aria-live="polite">
          {draft ? "Проба" : required ? "Для сдачи" : "По желанию"} · {ending ? "Решено" : status}
        </small>
      </span>
      <ChevronDown aria-hidden="true" />
    </summary>
    <div className={styles.body}>
      <p className={styles.message} aria-live="polite">{ending || state.intro}</p>
      {!ending && <>
        <div className={styles.guide}>
          <div className={styles.progress} aria-hidden="true">
            {roles.map((_, i) => <span key={i} data-filled={i < progress} />)}
          </div>
          {draft
            ? <small>В пробе открыты все материалы. В игре каждый увидит только свои.</small>
            : <small>{mode} {required ? "Для сдачи локации нужно решить канал." : "После сдачи локации канал закроется."}</small>}
          {!draft && !allTaken && state.combine &&
            <small>{state.canJoin ? "Экипаж меньше числа ролей. Можно взять несколько." : "Остальные места для других игроков."}</small>}
          {!draft && allTaken && !mine.length && <small>Все места заняты. Можно продолжать поиск кодов.</small>}
          {disabled && <small className={styles.warning} role="status">Канал временно недоступен. Дождись связи и продолжения игры.</small>}
        </div>
        <div className={styles.roles}>
          {roles.map((role, i) => {
            const join = `join:${i + 1}` as const;
            const leave = `leave:${i + 1}` as const;
            const showAnswer = role.mine && !role.solved && (!shared || (allTaken && i === lastMine));
            return <section key={i} className={styles.role} data-mine={role.mine}>
              <div className={styles.title}>
                <span className={styles.index}>{String(i + 1).padStart(2, "0")}</span>
                <strong>{role.title || "Без названия"}</strong>
                {role.solved ? <small className={styles.solved}><Check aria-hidden="true" />Решено</small>
                  : role.mine ? !draft && <small className={styles.mine}>Твоя роль</small>
                  : role.taken ? <small>Занято</small>
                  : state.canJoin ? <button className={styles.join} type="button" disabled={blocked}
                    aria-label={`Занять роль · ${role.title}`} onClick={() => act(join, i)}>
                    {pending === join ? "Занимаю…" : "Занять"}
                  </button>
                  : <small>Свободно</small>}
              </div>
              {role.mine && <>
                <p className={styles.message}>{role.text}</p>
                {role.media && opened && <GameMediaPlayer key={role.media.id} asset={role.media} label={role.title}
                  url={draft ? draftMediaUrl(draft, role.media.id) : `${mediaUrl}&file=${role.media.id}`} />}
                {showAnswer && answerForm(i)}
                {shared && !allTaken && i === lastMine && <small>Общий ответ откроется, когда все места будут заняты.</small>}
              </>}
              {notice?.index === i && <small className={styles.warning} role="status">{notice.text}</small>}
              {!draft && role.mine && !role.solved &&
                <button className={styles.leave} type="button" disabled={blocked} onClick={() => act(leave, i)}>
                  {pending === leave ? "Освобождаю…" : "Освободить место"}
                </button>}
            </section>;
          })}
        </div>
      </>}
      {draft && ending && <button className={styles.join} type="button" onClick={() => act("leave:1", 0)}>Повторить пробу</button>}
      {!draft && <button className={styles.collapse} type="button" onClick={() => {
        if (!panel.current) return;
        panel.current.open = false;
        panel.current.querySelector("summary")?.focus();
      }}>
        Свернуть канал <ChevronUp aria-hidden="true" />
      </button>}
    </div>
  </details></>;
}

export function ChannelPreview({ script, draft, onSolved, invite }: {
  invite?: boolean;
  script: SavedChannel; draft: string; onSolved?: (done: boolean) => void;
}) {
  const [solved, setSolved] = useState<number[]>([]);
  const data = channelScript(script);
  const shared = data.mode === "shared";
  const normalize = (s: string) => s.replace(/\s/g,"").toLowerCase();
  return <SecondChannel draft={draft} disabled={false} invitation={invite ? "preview" : undefined}
    state={{ intro: data.intro, mode: data.mode, required: data.required, version: 0, canJoin: false, combine: false,
      roles: data.roles.map((role,i) => ({ ...role, mine:true, taken:true, solved:solved.includes(i) })),
      ending: solved.length === (shared ? 1 : data.roles.length) ? data.ending : undefined }}
    send={async (op, answer) => {
      if (op.startsWith("leave:")) { setSolved([]); onSolved?.(false); return "ok"; }
      const i = Number(op.split(":")[1])-1;
      const expected = shared ? data.answer : data.roles[i].answer;
      if (!expected || normalize(answer) !== normalize(expected)) return "wrong";
      setSolved([...solved, i]);
      onSolved?.(shared || solved.length + 1 === data.roles.length);
      return "ok";
    }} />;
}
