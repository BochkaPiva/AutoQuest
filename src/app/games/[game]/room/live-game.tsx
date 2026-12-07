"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CodeInput, GameProgress, GameTimer, MascotMessage, TaskCard } from "@/components/game-parts";
import { Icon } from "@/components/icons";
import { GAME_CODE_LENGTH, normalizeGameCode } from "@/lib/game-code";
import { playerHandle } from "@/lib/player-identity";
import { type CodeReply, type CodeVerdict, type LiveRoom, type LiveStage } from "@/lib/live-game-room";

const feedback: Record<CodeVerdict, string> = {
  accepted: "Код зачтён.",
  bonus: "Бонус зачтён.",
  duplicate: "Этот код уже зачтён.",
  stage_changed: "Команда перешла на следующий этап.",
  ended: "Приём кодов завершён.",
  incorrect: "Код не подошёл.",
  format: "Введите 5 символов из A–Z и 0–9.",
  rate_limited: "Слишком много попыток. Подождите несколько секунд.",
  waiting: "Игра ещё не началась.",
  paused: "Игра на паузе. Код сохранён.",
  forbidden: "Доступ к комнате закрыт.",
};

type Notice = { text: string; kind: "success" | "error" };
type Connection = "online" | "offline" | "denied";

function secondsUntil(value: string, now: number) {
  return Math.max(0, Math.ceil((Date.parse(value) - now) / 1000));
}

function currentOrNewer(next: LiveRoom, current: LiveRoom) {
  return next.revision > current.revision
    || (next.revision === current.revision && next.serverNow >= current.serverNow);
}

function StageEntry({ stage, now, draftKey, submit, openHint, pending, expired }: {
  stage: LiveStage; now: number; draftKey: string; pending: boolean; expired: boolean;
  submit: (code: string, stage: number) => Promise<boolean>;
  openHint: (stage: number) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const [hintOpen, setHintOpen] = useState(false);
  const [hintPending, setHintPending] = useState(false);
  const [hintError, setHintError] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { setDraft(sessionStorage.getItem(draftKey) ?? ""); } catch { /* Draft storage is optional. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [draftKey]);

  function changeDraft(next: string) {
    setDraft(next);
    try {
      if (next) sessionStorage.setItem(draftKey, next);
      else sessionStorage.removeItem(draftKey);
    } catch { /* The in-memory draft is still available. */ }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await submit(draft, stage.position)) changeDraft("");
  }

  async function toggleHint() {
    if (hintOpen) { setHintOpen(false); return; }
    setHintPending(true);
    setHintError(false);
    const opened = await openHint(stage.position);
    setHintPending(false);
    setHintOpen(opened);
    setHintError(!opened);
  }

  const hintDelay = stage.hintAt ? expired ? stage.hintRemaining ?? 0 : secondsUntil(stage.hintAt, now) : 0;
  return (
    <>
      <div className="game-panel live-stage">
        <TaskCard title={stage.title} photo={stage.photo ? { src: stage.photo, alt: "", width: 1100, height: 550 } : undefined}>
          <p>{stage.task}</p>
        </TaskCard>
        <div className="room-counts" aria-label="Коды этапа">
          <span>Коды <strong>{stage.found}/{stage.required}</strong></span>
          {stage.bonusTotal > 0 && <span>Бонусы <strong>{stage.bonusFound}/{stage.bonusTotal}</strong></span>}
        </div>
        <form method="post" onSubmit={send} className="code-form">
          <CodeInput id="room-code" feedbackId="room-feedback" invalid={false} codeLength={GAME_CODE_LENGTH}
            readOnly={pending || expired} value={draft} onChange={(value) => changeDraft(value.slice(0, 40))} />
          <button type="submit" className="button primary" disabled={pending || expired}>
            {pending ? "Проверяем…" : "Проверить код"}
          </button>
        </form>
        {stage.hintAt && <button className="button secondary hint-button" type="button" aria-expanded={hintOpen}
          aria-controls="room-hint" disabled={!stage.hint || hintPending} onClick={toggleHint}>
          <Icon name="light" />
          {hintOpen ? "Скрыть подсказку" : "Подсказка"}
          {hintDelay > 0 && <span>{hintDelay} сек</span>}
        </button>}
        {hintError && <p className="form-note error" role="status">Не удалось открыть подсказку. Проверьте связь и этап.</p>}
      </div>
      <div id="room-hint" hidden={!hintOpen}>{hintOpen && stage.hint && <MascotMessage mood="curious">{stage.hint}</MascotMessage>}</div>
    </>
  );
}

export function LiveGameRoom({ game, player, initial }: { game: string; player: string; initial: LiveRoom }) {
  const endpoint = `/api/games/${game}/room`;
  const [room, setRoom] = useState(initial);
  const [now, setNow] = useState(initial.serverNow);
  const [connection, setConnection] = useState<Connection>("online");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const latest = useRef(initial);
  const offset = useRef<number | null>(null);
  const submitting = useRef(false);
  const accessRevoked = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = false;
    const tick = () => {
      if (latest.current.phase === "waiting" || latest.current.phase === "active") {
        setNow(Date.now() + (offset.current ?? 0));
      }
    };
    offset.current = initial.serverNow - Date.now();

    async function sync() {
      if (active || accessRevoked.current || document.hidden
        || latest.current.phase === "finished" || latest.current.phase === "expired" || latest.current.phase === "stopped") return;
      active = true;
      const start = Date.now();
      try {
        const request = await fetch(endpoint, { cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5500)]) });
        if (request.status === 401 || request.status === 403) {
          accessRevoked.current = true;
          setConnection("denied");
          return;
        }
        if (!request.ok) throw new Error("Room unavailable");
        const updated = await request.json() as LiveRoom;
        if (!controller.signal.aborted && !accessRevoked.current) {
          if (currentOrNewer(updated, latest.current)) {
            offset.current = updated.serverNow - (start + Date.now()) / 2;
            latest.current = updated;
            setRoom(updated);
          }
          tick();
          setConnection("online");
        }
      } catch {
        if (!controller.signal.aborted && !accessRevoked.current) setConnection("offline");
      } finally {
        active = false;
      }
    }

    const offline = () => { if (!accessRevoked.current) setConnection("offline"); };
    const timer = window.setInterval(tick, 1000);
    const poll = window.setInterval(sync, 2500);
    window.addEventListener("offline", offline);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    void sync();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.clearInterval(poll);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [endpoint, initial.serverNow]);

  async function submit(raw: string, stage: number) {
    if (submitting.current || accessRevoked.current) return false;
    const code = normalizeGameCode(raw);
    if (!code) {
      setNotice({ text: feedback.format, kind: "error" });
      return false;
    }
    submitting.current = true;
    setPending(true);
    setNotice(null);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, stage }), signal: AbortSignal.timeout(6500) });
      if (response.status === 401 || response.status === 403) {
        accessRevoked.current = true;
        setConnection("denied");
        return false;
      }
      if (!response.ok) throw new Error("Room unavailable");
      const { result, room: updated } = await response.json() as CodeReply;
      if (accessRevoked.current) return false;
      if (updated && currentOrNewer(updated, latest.current)) {
        latest.current = updated;
        setRoom(updated);
      }
      const accepted = result === "accepted" || result === "bonus";
      setNotice({ text: feedback[result], kind: accepted ? "success" : "error" });
      setConnection("online");
      return accepted || result === "duplicate";
    } catch {
      if (!accessRevoked.current) {
        setConnection("offline");
        setNotice({ text: "Код сохранён. Повторите отправку, когда появится связь.", kind: "error" });
      }
      return false;
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const paused = room.phase === "paused";
  const seconds = paused || !room.deadline ? room.remainingSeconds : secondsUntil(room.deadline, now);
  const done = room.phase === "finished" || room.phase === "expired" || room.phase === "stopped";
  const [announcement, ...earlierAnnouncements] = room.announcements ?? [];
  const noticeTitle = announcement?.kind === "message" ? "Сообщение организатора" : "Подсказка организатора";
  const beforeStart = secondsUntil(room.startsAt, now);
  async function openHint(stage: number) {
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "hint", stage }) });
      return response.ok;
    } catch { return false; }
  }
  return (
    <section className="game-screen live-room" aria-label={`Игровая комната · ${room.teamName}`}>
      <header className="game-header">
        <Link href={`/games/${game}`} className="icon-button" aria-label="К анонсу игры"><Icon name="back" /></Link>
        <p>{room.title}</p>
        <span className="room-connection" data-status={connection}>
          {connection === "online" ? "Онлайн" : connection === "offline" ? "Нет связи" : "Доступ закрыт"}
        </span>
      </header>
      {connection !== "denied" && announcement && (
        <aside className="game-panel room-announcement" aria-label={noticeTitle} aria-live="polite">
          <strong><Icon name={announcement.kind === "message" ? "message" : "light"} />{noticeTitle}</strong>
          <p>{announcement.message}</p>
          {!!earlierAnnouncements.length && <details>
            <summary>Предыдущие сообщения</summary>
            <ul>{earlierAnnouncements.map(({ version, message }) => <li key={version}>{message}</li>)}</ul>
          </details>}
        </aside>
      )}
      {connection === "denied" ? <div className="game-panel">
        <h1>Доступ к комнате закрыт</h1>
        <Link href={`/games/${game}/roster`} className="back-link">К стартовому составу</Link>
      </div> : room.phase === "waiting" ? (
        <div className="game-panel"><h1>Ожидание старта</h1>
          <p>{beforeStart > 0 ? `По расписанию через ${beforeStart} сек` : "Организатор скоро запустит игру."}</p>
        </div>
      ) : done ? (
        <div className="game-panel room-end">
          <TaskCard title={room.phase === "finished" ? "Маршрут пройден" : room.phase === "stopped" ? "Игра завершена" : "Время вышло"}>
            <p>Этапы {room.completed}/{room.stageCount} · Коды {room.found} · Бонусы {room.bonuses}</p>
          </TaskCard>
          {!!room.contribution?.length && <ul aria-label="Вклад игроков">
            {room.contribution.map(({ nickname, codes, bonuses }, index) => (
              <li key={`${nickname}-${index}`}><strong>{playerHandle(nickname)}</strong><span>Коды {codes} · Бонусы {bonuses}</span></li>
            ))}
          </ul>}
        </div>
      ) : room.stage && (
        <>
          <GameTimer seconds={seconds} />
          {paused && <p className="room-paused" role="status"><Icon name="pause" />Игра на паузе</p>}
          <GameProgress completed={room.completed} current={room.completed + 1} total={room.stageCount} />
          <StageEntry key={room.stage.position} stage={room.stage} now={now}
            draftKey={`madzone-code:${game}:${player}:${room.stage.position}`} submit={submit} openHint={openHint}
            pending={pending} expired={paused || seconds === 0} />
        </>
      )}
      <p className={`form-note room-feedback ${notice?.kind ?? ""}`} id="room-feedback" role="status">
        {notice?.text ?? (connection === "online" && room.lastFind?.nickname
          ? `${playerHandle(room.lastFind.nickname)} · ${room.lastFind.isBonus ? "найден бонус" : "код зачтён"}` : "")}
      </p>
    </section>
  );
}
