"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type Ref } from "react";
import { CodeInput, GameTimer, MascotMessage, StageSegments, TaskCard } from "@/components/game-parts";
import { Icon } from "@/components/icons";
import { GAME_CODE_LENGTH, normalizeGameCode } from "@/lib/game-code";
import { playerHandle } from "@/lib/player-identity";
import { type LiveRoom, type LiveStage, type RoomSubmissionReply, type StagePoint } from "@/lib/live-game-room";
import { gameMediaEmptyText } from "@/lib/game-media";
import { completeQueuedRoomCode, readQueuedRoomCodes, readRoomCodeReceipts, saveQueuedRoomCode, writeOfflineRoom,
  type QueuedRoomCode, type RoomCodeReceipt } from "@/lib/room-offline";
import { RoomStageMedia } from "./room-stage-media";
import "./room-unlocks.css";

const feedback: Record<RoomSubmissionReply["result"], string> = {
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
  riddle_required: "Сначала реши загадку этапа.",
  point_opened: "Загадка решена. Точка открыта для экипажа.",
  riddle_solved: "Экипаж уже открыл точку.",
  disqualified: "Команда дисквалифицирована.",
};
const riddleFeedback: Partial<typeof feedback> = {
  format: "Проверь формат ответа.",
  incorrect: "Ответ не подошёл.",
  paused: "Игра на паузе. Ответ сохранён.",
  ended: "Игра завершена.",
};

type Notice = { text: string; kind: "success" | "error" | "queued" };
type Connection = "online" | "offline" | "denied";
type SubmissionKind = "code" | "riddle";
type Verdict = RoomSubmissionReply["result"];

const retryable = new Set<Verdict>(["rate_limited", "waiting", "paused"]);
const clearsDraft = new Set<Verdict>(["accepted", "bonus", "point_opened", "riddle_solved", "duplicate"]);

function secondsUntil(value: string, now: number) {
  return Math.max(0, Math.ceil((Date.parse(value) - now) / 1000));
}

function currentOrNewer(next: LiveRoom, current: LiveRoom) {
  return next.revision > current.revision
    || (next.revision === current.revision && next.serverNow >= current.serverNow);
}

function StageResponseForm({ draftKey, kind, pending, expired, offline, submit }: {
  draftKey: string; kind: SubmissionKind; pending: boolean; expired: boolean; offline: boolean;
  submit: (value: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");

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
    if (await submit(draft)) changeDraft("");
  }

  const isRiddle = kind === "riddle";
  return <form method="post" onSubmit={send} className={isRiddle ? "code-form room-riddle-form" : "code-form"}>
    {isRiddle ? <>
      <label htmlFor="room-riddle-answer">Ответ</label>
      <input id="room-riddle-answer" type="text" name="answer" className="field room-answer"
        autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={120}
        placeholder="Введите ответ" aria-describedby="room-feedback" readOnly={pending || expired} value={draft}
        onChange={event => changeDraft(event.target.value)} />
    </> : <><p className="room-input-label">Введите код</p><CodeInput id="room-code" feedbackId="room-feedback" invalid={false} codeLength={GAME_CODE_LENGTH} boxed
      readOnly={pending || expired} value={draft} onChange={(value) => changeDraft(value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, GAME_CODE_LENGTH))} /></>}
    {offline && isRiddle && draft && <p className="room-offline-note" role="status">Ответ сохранён как черновик</p>}
    <button type="submit" className="button primary" disabled={pending || expired || (isRiddle ? offline || !draft.trim() : draft.length !== GAME_CODE_LENGTH)}>
      <Icon name="check" />
      {pending ? "Проверяем…" : isRiddle ? "Проверить ответ" : offline ? "Сохранить код" : "Проверить код"}
    </button>
  </form>;
}

function PointCard({ point, heading, expanded, continueToCodes }: {
  point: StagePoint; heading: Ref<HTMLHeadingElement>; expanded: boolean; continueToCodes: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState("");
  const latitude = point.lat.toFixed(6);
  const longitude = point.lng.toFixed(6);
  const display = `${latitude}, ${longitude}`;
  const marker = `${longitude},${latitude}`;
  const yandex = new URLSearchParams({ ll: marker, pt: marker, z: "17" });
  const mapDialog = useRef<HTMLDialogElement>(null);

  async function copyCoordinates() {
    try {
      await navigator.clipboard.writeText(display);
      setCopyStatus("Координаты скопированы.");
    } catch {
      setCopyStatus("Выдели координаты и скопируй их через меню.");
    }
  }

  return <section className="room-point" data-expanded={expanded} aria-label="Точка маршрута">
    {expanded && <p className="room-point-success"><Icon name="check" />Точка открыта</p>}
    {expanded && <div className="room-point-meta">
      <Icon name="pin" />
      <div>
        <h2 id="room-point-title" ref={heading} tabIndex={-1}>{point.label}</h2>
        <span className="room-point-coordinates">{display}</span>
      </div>
      <button type="button" className="icon-button" aria-label="Копировать координаты"
        title="Копировать координаты" onClick={copyCoordinates}><Icon name="paste" /></button>
    </div>}
    <button className={expanded ? "button primary" : "button secondary"} type="button" onClick={() => mapDialog.current?.showModal()}>
      <Icon name="pin" />{expanded ? "Открыть карту" : "Карта"}
    </button>
    {expanded && <p className="form-note">Перед движением передайте телефон штурману.</p>}
    {expanded && <button className="button secondary room-point-continue" type="button" onClick={continueToCodes}>
      <Icon name="arrow" />К поиску кодов</button>}
    <dialog ref={mapDialog} className="room-map-dialog" aria-label="Открыть карту">
      <h2>Открыть карту</h2><p>{point.label}</p>
      <div className="room-point-links">
      <a className="button secondary" href={`https://yandex.ru/maps/?${yandex}`} target="_blank" rel="noopener noreferrer"
        aria-label="Открыть в Яндекс Картах">
        Яндекс Карты <Icon name="forward" />
      </a>
      <a className="button secondary" href={`https://2gis.ru/geo/${marker}`} target="_blank" rel="noopener noreferrer"
        aria-label="Открыть в 2ГИС">
        2ГИС <Icon name="forward" />
      </a>
      </div>
      <button type="button" className="button secondary" onClick={copyCoordinates}><Icon name="paste" />Скопировать координаты</button>
      <p className={copyStatus ? "form-note" : "visually-hidden"} role="status">{copyStatus}</p>
      <button type="button" className="button secondary" onClick={() => mapDialog.current?.close()}>Закрыть</button>
    </dialog>
  </section>;
}

function StageEntry({ game, stage, now, draftKey, submit, openHint, pending, expired, offline }: {
  game: string; stage: LiveStage; now: number; draftKey: string; pending: boolean; expired: boolean; offline: boolean;
  submit: (value: string, stage: number, kind: SubmissionKind) => Promise<boolean>;
  openHint: (stage: number) => Promise<boolean>;
}) {
  const [hintOpen, setHintOpen] = useState(false);
  const [hintPending, setHintPending] = useState(false);
  const [hintError, setHintError] = useState(false);
  const [continueToCodes, setContinueToCodes] = useState(false);
  const [showMascot, setShowMascot] = useState(false);
  const focusPointOnUnlock = useRef(false);
  const pointHeading = useRef<HTMLHeadingElement>(null);
  const kind = stage.riddle ? "riddle" : "code";

  useEffect(() => {
    if (stage.point && focusPointOnUnlock.current && !continueToCodes) {
      pointHeading.current?.focus();
      focusPointOnUnlock.current = false;
    }
  }, [stage.point, continueToCodes]);

  async function sendResponse(value: string) {
    if (kind === "riddle") { focusPointOnUnlock.current = true; setContinueToCodes(false); }
    const accepted = await submit(value, stage.position, kind);
    if (!accepted) focusPointOnUnlock.current = false;
    return accepted;
  }

  async function toggleHint() {
    if (hintOpen) { setHintOpen(false); return; }
    setHintPending(true);
    setHintError(false);
    const opened = await openHint(stage.position);
    setHintPending(false);
    setHintOpen(opened);
    setHintError(!opened);
    if (opened) {
      try {
        const key = `madzone:first-hint:${game}`;
        setShowMascot(!sessionStorage.getItem(key));
        sessionStorage.setItem(key, "1");
      } catch { setShowMascot(false); }
    }
  }

  const hintDelay = stage.hintAt ? expired ? stage.hintRemaining ?? 0 : secondsUntil(stage.hintAt, now) : 0;
  const stageText = stage.riddle ?? stage.task;
  const slot = stage.riddle ? "riddle" : "task";
  const pointView = Boolean(stage.point && !continueToCodes);
  return (
    <>
      {pointView && stage.point ? <div className="live-stage room-point-view">
        <PointCard point={stage.point} heading={pointHeading} expanded continueToCodes={() => setContinueToCodes(true)} />
      </div> : <div className="live-stage">
        <div className="room-story">
        <TaskCard title={stage.title} photo={stage.photo ? { src: stage.photo, alt: "", width: 1100, height: 550 } : undefined}>
          {stageText !== gameMediaEmptyText && <p className={stage.riddle ? "room-riddle-text" : undefined}>{stageText}</p>}
          <RoomStageMedia key={slot} game={game} position={stage.position} slot={slot} required={stageText === gameMediaEmptyText} />
        </TaskCard>
        {stage.hintAt && <button className="button secondary hint-button" type="button" aria-expanded={hintOpen}
          aria-controls="room-hint" disabled={!stage.hint || hintPending || offline} onClick={toggleHint}>
          <Icon name="light" />
          {hintOpen ? "Скрыть подсказку" : "Подсказка"}
          {hintDelay > 0 && <span>{Math.floor(hintDelay / 60)}:{String(hintDelay % 60).padStart(2, "0")}</span>}
        </button>}
        {hintError && <p className="form-note error" role="status">Не удалось открыть подсказку. Проверьте связь и этап.</p>}
        <div id="room-hint" hidden={!hintOpen}>{hintOpen && stage.hint && <>
        {stage.hint !== gameMediaEmptyText && (showMascot ? <MascotMessage mood="curious">{stage.hint}</MascotMessage> : <p>{stage.hint}</p>)}
        <RoomStageMedia game={game} position={stage.position} slot="hint" required={stage.hint === gameMediaEmptyText} />
        </>}</div>
        </div>
        {!stage.riddle && <div className="room-code-status"><div className="room-counts" aria-label="Коды этапа">
          <span>Коды <strong>{stage.found}/{stage.required}</strong></span>
          {stage.bonusTotal > 0 && <span>Бонусы <strong>{stage.bonusFound}/{stage.bonusTotal}</strong></span>}
          {stage.point && <PointCard point={stage.point} heading={pointHeading} expanded={false} continueToCodes={() => {}} />}
        </div><StageSegments label="Обязательные коды" completed={stage.found} current={stage.found + 1} total={stage.required} /></div>}
        <StageResponseForm key={kind} kind={kind} draftKey={stage.riddle ? `${draftKey}:riddle` : draftKey}
          submit={sendResponse} pending={pending} expired={expired} offline={offline} />
      </div>}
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
  const [shumSignal, setShumSignal] = useState(false);
  const latest = useRef(initial);
  const offset = useRef<number | null>(null);
  const submitting = useRef(false);
  const accessRevoked = useRef(false);
  const failedSend = useRef(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [receipts, setReceipts] = useState<RoomCodeReceipt[]>([]);
  const queuedCountRef = useRef<number | null>(null);
  const nextRetry = useRef(0);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/room-offline-worker.js", { scope: "/games/", updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  useEffect(() => { writeOfflineRoom(game, player, room); }, [game, player, room]);
  useEffect(() => { if (connection === "denied") writeOfflineRoom(game, player, null); }, [game, player, connection]);
  useEffect(() => {
    let active = true;
    void readRoomCodeReceipts(game, player).then(items => {
      if (active) setReceipts(current => current.length ? current : items);
    }, () => {});
    return () => { active = false; };
  }, [game, player]);

  function showQueueCount(count: number) {
    queuedCountRef.current = count;
    setQueuedCount(count);
  }

  const syncSavedCodes = useEffectEvent(async () => {
    if (submitting.current || accessRevoked.current || queuedCountRef.current === 0 || Date.now() < nextRetry.current) return;
    submitting.current = true;
    try { await sendSavedCodes(); }
    finally { submitting.current = false; }
  });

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
      const runPhase = latest.current.runPhase ?? latest.current.phase;
      if (active || accessRevoked.current || document.hidden) return;
      if (queuedCountRef.current === 0 && (runPhase === "finished" || runPhase === "expired" || runPhase === "stopped")) return;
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
          void syncSavedCodes();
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
    if (!navigator.onLine) offline();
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

  async function sendAnswer(value: string, stage: number, kind: SubmissionKind, saved = false, replay = false): Promise<Verdict | null> {
    const isRiddle = kind === "riddle";
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isRiddle ? { action: "riddle", stage, answer: value } : { code: value, stage, expectedPlayer: player }),
        signal: AbortSignal.timeout(6500) });
      if (response.status === 401 || response.status === 403) {
        accessRevoked.current = true;
        setConnection("denied");
        return null;
      }
      if (!response.ok) throw new Error("Room unavailable");
      const { result, room: updated } = await response.json() as RoomSubmissionReply;
      if (accessRevoked.current) return null;
      if (updated && currentOrNewer(updated, latest.current)) {
        latest.current = updated;
        setRoom(updated);
      }
      const accepted = result === "accepted" || result === "bonus" || result === "point_opened" || result === "riddle_solved";
      const text = (isRiddle ? riddleFeedback[result] : undefined) ?? feedback[result];
      if (!replay || retryable.has(result)) setNotice({ text, kind: accepted ? "success" : "error" });
      if ((accepted || result === "duplicate") && failedSend.current) {
        failedSend.current = false;
        try {
          const key = `madzone:recovered:${game}:${player}`;
          if (!sessionStorage.getItem(key)) {
            sessionStorage.setItem(key, "1");
            setShumSignal(true);
          }
        } catch { /* The submission status is available independently. */ }
      }
      setConnection("online");
      return result;
    } catch {
      if (!accessRevoked.current) {
        failedSend.current = true;
        setConnection("offline");
        setNotice({ text: saved ? "Код сохранён. Проверим, когда вернётся связь."
          : "Черновик остался в поле. Попробуй снова, когда вернётся связь.", kind: saved ? "queued" : "error" });
      }
      return null;
    }
  }

  async function sendSavedCodes(target?: QueuedRoomCode): Promise<Verdict | null> {
    const entries = await readQueuedRoomCodes(game, player).catch(() => null);
    if (!entries) return null;
    showQueueCount(entries.length);
    if (Date.now() < nextRetry.current || latest.current.phase === "paused" || latest.current.phase === "waiting") return null;
    let targetResult: Verdict | null = null;
    let received = false;
    for (const entry of entries) {
      const isTarget = entry.code === target?.code && entry.stage === target.stage;
      const verdict = await sendAnswer(entry.code, entry.stage, "code", true, !isTarget);
      if (isTarget) targetResult = verdict;
      if (!verdict || retryable.has(verdict)) {
        if (verdict === "rate_limited") nextRetry.current = Date.now() + 10_000;
        break;
      }
      try { await completeQueuedRoomCode(entry, isTarget ? null : verdict); }
      catch { break; }
      if (!isTarget) received = true;
      showQueueCount(Math.max(0, (queuedCountRef.current ?? 1) - 1));
    }
    if (received) {
      const items = await readRoomCodeReceipts(game, player).catch(() => null);
      if (items) setReceipts(items);
      setNotice(current => current?.kind === "queued" && queuedCountRef.current === 0 ? null : current);
    }
    return targetResult;
  }

  async function submit(raw: string, stage: number, kind: SubmissionKind) {
    if (submitting.current || accessRevoked.current) return false;
    const value = kind === "riddle" ? raw.trim() : normalizeGameCode(raw);
    if (!value) {
      setNotice({ text: kind === "riddle" ? "Введи ответ на загадку." : feedback.format, kind: "error" });
      return false;
    }
    submitting.current = true;
    setPending(true);
    setNotice(null);
    try {
      const offline = connection === "offline" || !navigator.onLine;
      if (kind === "code") {
        const entry = { game, player, stage, code: value, queuedAt: Date.now() };
        const saved = await saveQueuedRoomCode(entry).then(() => true, () => false);
        if (saved && offline) {
          const entries = await readQueuedRoomCodes(game, player).catch(() => null);
          showQueueCount(entries?.length ?? Math.max(1, queuedCountRef.current ?? 0));
          failedSend.current = true;
          setNotice({ text: "Код сохранён. Проверим, когда вернётся связь.", kind: "queued" });
          return true;
        }
        if (saved) {
          const verdict = await sendSavedCodes(entry);
          if (!verdict || retryable.has(verdict)) return true;
          return clearsDraft.has(verdict);
        }
        if (offline) {
          setNotice({ text: "Не удалось сохранить код. Он остался в поле ввода.", kind: "error" });
          return false;
        }
      }
      const verdict = await sendAnswer(value, stage, kind);
      return verdict !== null && clearsDraft.has(verdict);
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
  const incident = room.incident;
  const incidentTitle = incident?.kind === "incident_skip" ? `Этап ${incident.stage} снят`
    : incident?.kind === "incident_unlock" ? "Организатор открыл точку" : "Команда возвращена в игру";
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
        <p><strong>{room.title}</strong><small>Игровая комната</small></p>
        <span className="room-connection" data-status={connection}>
          {connection === "online" ? "Онлайн" : connection === "offline" ? "Нет связи" : "Доступ закрыт"}
        </span>
      </header>
      <div className="room-notices">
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
      {connection !== "denied" && room.phase !== "disqualified" && incident
        && (incident.kind !== "incident_unlock" || incident.stage === room.stage?.position) && (
        <aside className="game-panel room-announcement" aria-live="polite">
          <strong><Icon name="flag" />{incidentTitle}</strong><p>{incident.reason}</p>
        </aside>
      )}
      </div>
      {connection === "denied" ? <div className="game-panel">
        <h1>Доступ к комнате закрыт</h1>
        <Link href={`/games/${game}/roster`} className="back-link">К стартовому составу</Link>
      </div> : room.phase === "disqualified" ? <div className="game-panel">
        <TaskCard title="Команда дисквалифицирована">
          {room.disqualificationReason && <p>{room.disqualificationReason}</p>}
        </TaskCard>
        <Link className="button secondary" href={`/games/${game}/results`}>Итоги игры</Link>
      </div> : room.phase === "waiting" ? (
        <div className="game-panel"><h1>Ожидание старта</h1>
          <p>{beforeStart > 0 ? `По расписанию через ${beforeStart} сек` : "Организатор скоро запустит игру."}</p>
        </div>
      ) : done ? (
        <div className="game-panel room-end">
          <TaskCard title={room.phase === "finished" ? "Маршрут пройден" : room.phase === "stopped" ? "Игра завершена" : "Время вышло"}>
            <p>Этапы {room.completed}/{room.stageCount} · Коды {room.found} · Бонусы {room.bonuses}</p>
          </TaskCard>
          {room.phase === "finished" && initial.phase !== "finished" &&
            <MascotMessage mood="victory">Маршрут пройден. Встречаемся в итогах.</MascotMessage>}
          {!!room.contribution?.length && <ul aria-label="Вклад игроков">
            {room.contribution.map(({ nickname, codes, bonuses }, index) => (
              <li key={`${nickname}-${index}`}><strong>{playerHandle(nickname)}</strong><span>Коды {codes} · Бонусы {bonuses}</span></li>
            ))}
          </ul>}
          <Link className="button secondary" href={`/games/${game}/results`}>
            <Icon name="rating" />Итоги игры<Icon name="arrow" />
          </Link>
        </div>
      ) : room.stage && (
        <>
          <div className="room-desktop-heading">
            <Link href="/games" aria-label="Игры MADZONE"><Image src="/brand/lockup.webp" alt="MADZONE" width={148} height={32} /></Link>
            <span>{room.teamName}</span>
          </div>
          <div className="room-timing">
          <GameTimer seconds={seconds} />
          {paused && <p className="room-paused" role="status"><Icon name="pause" />Игра на паузе</p>}
          <div className="room-stage-label"><span>Этап {String(room.stage.position).padStart(2, "0")} / {String(room.stageCount).padStart(2, "0")}</span>
            <span className="room-phase-main">{room.stage.riddle ? "Загадка" : "Поиск кодов"}</span>
            <span className="room-phase-point">Точка открыта</span></div>
          <StageSegments completed={room.completed} current={room.completed + 1} total={room.stageCount} label="Пройденные этапы" />
          </div>
          <StageEntry key={room.stage.position} game={game} stage={room.stage} now={now}
            draftKey={`madzone-code:${game}:${player}:${room.stage.position}`} submit={submit} openHint={openHint}
            pending={pending} expired={paused || seconds === 0} offline={connection === "offline"} />
        </>
      )}
      <p className={`form-note room-feedback ${notice?.kind ?? ""}`} id="room-feedback" role="status">
        {notice?.text ?? (connection === "online" && room.lastFind?.nickname
          ? `${playerHandle(room.lastFind.nickname)} · ${room.lastFind.isBonus ? "найден бонус" : "код зачтён"}` : "")}
      </p>
      {connection !== "denied" && queuedCount > 0 && <p className="room-offline-note" role="status">
        В очереди: {queuedCount}. Зачёт подтвердит сервер.
      </p>}
      {connection !== "denied" && receipts.length > 0 && <details className="room-offline-note" open>
        <summary>Результаты офлайн-проверки ({receipts.length})</summary>
        <ul aria-live="polite">{receipts.slice(-40).map(({ stage, code, result }) => <li key={`${stage}:${code}`}>
          Этап {stage} · <strong>{code}</strong> · {feedback[result as Verdict]}
        </li>)}</ul>
      </details>}
      {shumSignal && connection === "online" && !done && <div className="room-shum-signal">
        <MascotMessage>Сигнал вернулся. Отправка прошла.</MascotMessage>
        <button type="button" className="text-button" onClick={() => setShumSignal(false)}>Скрыть</button>
      </div>}
    </section>
  );
}
