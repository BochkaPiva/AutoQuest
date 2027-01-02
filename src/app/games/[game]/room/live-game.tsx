"use client";

import { SuccessToast } from "@/components/success-toast";
import { useDialogMotion } from "@/components/use-dialog-motion";
import { StoryInventory } from "@/components/story-inventory";
import { RoomStandings } from "@/components/live-standings";
import { SecondChannel } from "@/components/second-channel";
import type { ChannelOperation } from "@/lib/second-channel";

import Image from "next/image";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode, type Ref } from "react";
import { CodeInput, CrewClock, GameTimer, MascotMessage, StageSegments, TaskCard, VerificationMark } from "@/components/game-parts";
import { Icon } from "@/components/icons";
import { normalizeGameCode } from "@/lib/game-code";
import { timeOnRoute } from "@/lib/game-results";
import { playerHandle } from "@/lib/player-identity";
import { type LiveRoom, type LiveStage, type RoomSubmissionReply, type StageAction, type StageActionReply, type StageActionResult, type StagePoint } from "@/lib/live-game-room";
import { maxRiddleAnswerLength, validRiddleAnswer } from "@/lib/game-riddle";
import { gameMediaEmptyText } from "@/lib/game-media";
import { completeQueuedRoomCode, readQueuedRoomCodes, readRoomCodeReceipts, saveQueuedRoomCode, writeOfflineRoom,
  type QueuedRoomCode, type RoomCodeReceipt } from "@/lib/room-offline";
import { RoomStageMedia } from "./room-stage-media";
import { StageCompletionControls } from "./stage-completion";
import { StageHint } from "./stage-hints";
import { RoomHistory } from "./room-history";
import { RoomNotificationSettings } from "./room-notification-settings";
import { WaitingRoom } from "./waiting-room";
import { MiniRoomContext } from "./room-surface";
import { inMiniApp } from "@/lib/telegram-mini";
import "./room-unlocks.css";

const feedback: Record<RoomSubmissionReply["result"], string> = {
  accepted: "Код зачтён.",
  secret: "Секрет найден. Загляните в досье экипажа.",
  bonus: "Бонус зачтён.",
  duplicate: "Этот код уже зачтён.",
  stage_changed: "Команда перешла на следующий этап.",
  ended: "Приём кодов завершён.",
  incorrect: "Код не подошёл.",
  format: "Проверь формат кода.",
  rate_limited: "Слишком много попыток. Подождите несколько секунд.",
  waiting: "Игра ещё не началась.",
  paused: "Игра на паузе. Код сохранён.",
  forbidden: "Доступ к комнате закрыт.",
  riddle_required: "Сначала реши загадку этапа.",
  point_opened: "Загадка решена. Точка открыта для экипажа.",
  riddle_solved: "Экипаж уже открыл точку.",
  gate_passed: "Код принят. Открыт следующий этап.",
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
const stageActionFeedback: Record<Exclude<StageActionResult, "ok">, string> = {
  format: "Запрос не удалось отправить. Повтори действие.",
  request_conflict: "Этот запрос уже использован.",
  forbidden: "Игровая комната недоступна.",
  unavailable: "Сдача для этого этапа недоступна.",
  lead_required: "Обнови комнату и проверь участие в стартовом составе.",
  threshold_required: "Нужно набрать порог основных кодов.",
  channel_required: "Сначала решите обязательный второй канал.",
  threshold_met: "Порог уже выполнен. Можно сдать локацию.",
  timer_required: "Таймер сдачи ещё не истёк.",
  skip_limit: "На этой локации сливы закончились.",
  stage_changed: "Экипаж уже перешёл на другой этап.",
  waiting: "Игра ещё не началась.",
  ended: "Игровое время закончилось.",
  paused: "Игра на паузе.",
  disqualified: "Экипаж снят с игры.",
};
const stageActionSuccess: Record<StageAction, string> = {
  complete: "Локация сдана.", skip_code: "Слив засчитан.", surrender: "Экипаж завершил этап по таймеру.",
};
type Verdict = RoomSubmissionReply["result"];

const retryable = new Set<Verdict>(["rate_limited", "waiting", "paused"]);
const clearsDraft = new Set<Verdict>(["accepted", "secret", "bonus", "point_opened", "riddle_solved", "gate_passed", "duplicate"]);

function secondsUntil(value: string, now: number) {
  return Math.max(0, Math.ceil((Date.parse(value) - now) / 1000));
}

function currentOrNewer(next: LiveRoom, current: LiveRoom) {
  return next.revision > current.revision
    || (next.revision === current.revision && next.serverNow >= current.serverNow);
}

function StageResponseForm({ draftKey, numeric, kind, pending, expired, offline, submit, bonusOnly = false, clockGate, children }: {
  draftKey: string; numeric: boolean; kind: SubmissionKind; pending: boolean; expired: boolean; offline: boolean;
  submit: (value: string) => Promise<boolean>;
  bonusOnly?: boolean;
  clockGate?: LiveStage["clockGate"];
  children?: ReactNode;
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
  const needsDigits = numeric && (!isRiddle || !!clockGate);
  const invalid = needsDigits && (/[^0-9]/.test(draft) || draft.length > 7);
  const ready = isRiddle && !needsDigits ? !!draft.trim() : !!normalizeGameCode(draft, numeric);
  return <form method="post" onSubmit={send} className={isRiddle ? "code-form room-riddle-form" : "code-form"}>
    {isRiddle ? <>
      <label htmlFor="room-riddle-answer">{clockGate ? "Код заглушки" : "Ответ"}</label>
      <input id="room-riddle-answer" type="text" name="answer" className="field room-answer"
        autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={maxRiddleAnswerLength * 2}
        inputMode={needsDigits ? "numeric" : "text"} aria-invalid={invalid}
        placeholder={needsDigits ? "3–7 цифр" : clockGate ? "Введите код" : "Введите ответ"} aria-describedby="room-feedback" readOnly={pending || expired} value={draft}
        onChange={event => changeDraft(event.target.value)} />
    </> : <><p className="room-input-label">{bonusOnly ? "Введите бонусный код" : "Введите код"}</p><CodeInput id="room-code" feedbackId="room-feedback" invalid={invalid} numeric={numeric} codeLength={numeric ? undefined : 5} boxed={!numeric}
      readOnly={pending || expired} value={draft} onChange={(value) => changeDraft(numeric ? value : value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))} /></>}
    {invalid && <p className="form-note" role="status">Введите от 3 до 7 цифр.</p>}
    {offline && isRiddle && draft && <p className="room-offline-note" role="status">
      {clockGate ? "Код сохранён. Чтобы изменить часы, отправь его после восстановления связи." : "Ответ сохранён как черновик"}
    </p>}
    <button type="submit" className="button primary" disabled={pending || expired || (isRiddle && offline) || !ready}>
      {pending ? <VerificationMark state="pending" /> : <Icon name="check" />}
      {pending ? "Проверяем…" : clockGate === "pause" ? "Поставить часы на паузу" : clockGate === "start" ? "Запустить часы"
        : isRiddle ? "Проверить ответ" : offline ? "Сохранить код" : bonusOnly ? "Проверить бонус" : "Проверить код"}
    </button>
    {children}
  </form>;
}

function PointCard({ point, heading, expanded, continueToCodes }: {
  point: StagePoint; heading: Ref<HTMLHeadingElement>; expanded: boolean; continueToCodes: () => void;
}) {
  const [insideMap, setInsideMap] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const coordinates = point.lat !== null && point.lng !== null
    ? { latitude: point.lat.toFixed(6), longitude: point.lng.toFixed(6) } : null;
  const display = coordinates ? `${coordinates.latitude}, ${coordinates.longitude}` : null;
  const marker = coordinates ? `${coordinates.longitude},${coordinates.latitude}` : null;
  const maps = point.maps ?? (marker ? {
    yandex: `https://yandex.ru/maps/?${new URLSearchParams({ ll: marker, pt: marker, z: "17" })}`,
    gis: `https://2gis.ru/geo/${marker}`,
  } : null);
  const hasMapLinks = Boolean(maps?.gis || maps?.yandex);
  const mapDialog = useRef<HTMLDialogElement>(null);
  useDialogMotion(mapDialog, "(max-width: 879px)");

  async function copyCoordinates() {
    if (!display) return;
    setInsideMap(!!mapDialog.current?.open);
    setCopyStatus("");
    try {
      await navigator.clipboard.writeText(display);
      setCopyStatus("Координаты скопированы.");
    } catch {
      setCopyStatus("Выдели координаты и скопируй их через меню.");
    }
  }

  return <section className="room-point" data-expanded={expanded} aria-label="Точка маршрута">
    {expanded && <p className="room-point-success"><Icon name="check" />Точка открыта</p>}
    {expanded && <div className="room-point-meta" data-coordinates={Boolean(display)}>
      <Icon name="pin" />
      <div>
        <h2 id="room-point-title" ref={heading} tabIndex={-1}>{point.label}</h2>
        {display && <span className="room-point-coordinates">{display}</span>}
      </div>
      {display && <button type="button" className="icon-button" aria-label="Копировать координаты"
        title="Копировать координаты" onClick={copyCoordinates}><Icon name="paste" /></button>}
    </div>}
    {hasMapLinks && <button className={expanded ? "button primary" : "button secondary"} type="button" onClick={() => mapDialog.current?.showModal()}>
      <Icon name="pin" />{expanded ? "Открыть карту" : "Карта"}
    </button>}
    {!expanded && !hasMapLinks && display && <button className="button secondary" type="button" onClick={copyCoordinates}>
      <Icon name="paste" />Координаты
    </button>}
    {!expanded && !hasMapLinks && !display && <p className="form-note">{point.label}</p>}
    {copyStatus === "Координаты скопированы." ?
      !insideMap && <SuccessToast message={copyStatus} onDismiss={() => setCopyStatus("")} /> :
      copyStatus && <p className="form-note" role="status">{copyStatus}</p>}
    {expanded && <p className="form-note">Перед движением передайте телефон штурману.</p>}
    {expanded && <button className="button secondary room-point-continue" type="button" onClick={continueToCodes}>
      <Icon name="arrow" />К поиску кодов</button>}
    <dialog ref={mapDialog} className="room-map-dialog" aria-label="Открыть карту" data-swipe-sheet="">
      <div className="sheet-grip" data-sheet-grip="" aria-hidden="true" />
      <h2>Открыть карту</h2><p>{point.label}</p>
      <div className="room-point-links">
      {maps?.yandex && <a className="button secondary" href={maps.yandex} target="_blank" rel="noopener noreferrer"
        aria-label="Открыть в Яндекс Картах">
        Яндекс Карты <Icon name="forward" />
      </a>}
      {maps?.gis && <a className="button secondary" href={maps.gis} target="_blank" rel="noopener noreferrer"
        aria-label="Открыть в 2ГИС">
        2ГИС <Icon name="forward" />
      </a>}
      </div>
      {display && <button type="button" className="button secondary" onClick={copyCoordinates}><Icon name="paste" />Скопировать координаты</button>}
      {copyStatus === "Координаты скопированы." ?
      insideMap && <SuccessToast message={copyStatus} onDismiss={() => setCopyStatus("")} /> :
      copyStatus && <p className="form-note" role="status">{copyStatus}</p>}
      <button type="button" className="button secondary" onClick={() => mapDialog.current?.close()}>Закрыть</button>
    </dialog>
  </section>;
}

function StageEntry({ game, numeric, stage, now, serverNow, penalty, draftKey, submit, openHint, actOnStage, pending, expired, offline, lateBonuses, responseFeedback }: {
  numeric: boolean;
  game: string; stage: LiveStage; now: number; draftKey: string; pending: boolean; expired: boolean; offline: boolean;
  serverNow: number; penalty: number; actOnStage: (stage: number, action: StageAction) => Promise<boolean>;
  submit: (value: string, stage: number, kind: SubmissionKind) => Promise<boolean>;
  openHint: (stage: number, hint?: string) => Promise<boolean>;
  lateBonuses: boolean;
  responseFeedback: ReactNode;
}) {
  const [hintOpen, setHintOpen] = useState(false);
  const [hintPending, setHintPending] = useState(false);
  const [hintError, setHintError] = useState(false);
  const [continueToCodes, setContinueToCodes] = useState(false);
  const [continueFromIntro, setContinueFromIntro] = useState(false);
  const [showMascot, setShowMascot] = useState(false);
  const focusPointOnUnlock = useRef(false);
  const pointHeading = useRef<HTMLHeadingElement>(null);
  const kind = stage.riddle ? "riddle" : "code";

  useEffect(() => {
    if (stage.point && focusPointOnUnlock.current && !continueToCodes) {
      pointHeading.current?.focus();
      focusPointOnUnlock.current = false;
    }
  }, [stage.point, continueToCodes, continueFromIntro]);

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
  const showIntro = (stage.intro || stage.hasIntroMedia) && !continueFromIntro && !stage.found && !stage.bonusFound;
  const showCodeForm = !stage.riddle && !showIntro && !pointView;
  const introCard = showIntro && <section className="room-intro" aria-label="Вступление">
    <h2>Вступление</h2>
    {stage.intro && <p className="room-riddle-text">{stage.intro}</p>}
    {stage.hasIntroMedia && <RoomStageMedia game={game} position={stage.position} slot="intro" required />}
  </section>;
  return (
    <>
      {showIntro && !stage.riddle ? <div className="live-stage"><div className="room-story">
        {introCard}
        <button className="button primary room-intro-next" type="button" onClick={() => {
          focusPointOnUnlock.current = true;
          setContinueFromIntro(true);
        }}>
          {stage.point ? "К локации" : "К заданию"}<Icon name="forward" />
        </button>
      </div></div> : pointView && stage.point ? <div className="live-stage room-point-view">
        <PointCard point={stage.point} heading={pointHeading} expanded continueToCodes={() => setContinueToCodes(true)} />
      </div> : <div className="live-stage">
        <div className="room-story">
        {introCard}
        <TaskCard title={stage.title} photo={stage.photo ? { src: stage.photo, alt: "", width: 1100, height: 550 } : undefined}>
          {stageText !== gameMediaEmptyText && <p className={stage.riddle ? "room-riddle-text" : undefined}>{stageText}</p>}
          {!stage.clockGate && <RoomStageMedia key={slot} game={game} position={stage.position} slot={slot} required={stageText === gameMediaEmptyText} />}
        </TaskCard>
        {stage.hints?.map(hint => <StageHint key={hint.id} game={game} stage={stage.position} hint={hint} offline={offline}
          remaining={expired ? hint.remaining : Math.max(0, Math.ceil((serverNow + hint.remaining * 1000 - now) / 1000))}
          open={() => openHint(stage.position, hint.id)} />)}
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
        </div><StageSegments label="Обязательные коды" completed={stage.found} current={stage.found + 1} total={stage.required} />
          {Boolean(stage.codeClasses?.length) && <ul className="room-code-classes" aria-label="Основные коды по классам">
            {stage.codeClasses?.map(item => <li key={item.class}><strong>{item.class}</strong> {item.found} / {item.total}</li>)}
          </ul>}
        </div>}
        <StageResponseForm key={kind} numeric={numeric} kind={kind} draftKey={stage.riddle ? `${draftKey}:riddle` : draftKey}
          submit={sendResponse} pending={pending} expired={expired} offline={offline} clockGate={stage.clockGate}>
          {showCodeForm && responseFeedback}
        </StageResponseForm>
        {!stage.riddle && stage.completion && <StageCompletionControls state={stage.completion}
          remaining={stage.completion.surrenderRemaining === null || expired ? stage.completion.surrenderRemaining
            : Math.max(0, Math.ceil((serverNow + stage.completion.surrenderRemaining * 1000 - now) / 1000))}
          penalty={penalty} disabled={pending || expired || offline} submit={action => actOnStage(stage.position, action)} />}
        {stage.riddle && lateBonuses && <details className="room-bonus-entry">
          <summary>Сдать бонус с предыдущего этапа</summary>
          <StageResponseForm kind="code" numeric={numeric} bonusOnly draftKey={draftKey} pending={pending} expired={expired} offline={offline}
            submit={value => submit(value, stage.position, "code")} />
        </details>}
      </div>}
      {!showCodeForm && responseFeedback}
    </>
  );
}

export function LiveGameRoom({ lineup, game, player, initial, telegramDeliveryReady, pushPublicKey, pushEnabled, miniApp = false }: {
  lineup?: React.ReactNode;
  game: string; player: string; initial: LiveRoom; telegramDeliveryReady: boolean;
  pushPublicKey: string | null; pushEnabled: boolean; miniApp?: boolean;
}) {
  const roomPath = `/api/games/${game}/room`;
  const endpoint = miniApp ? inMiniApp(roomPath) : roomPath;
  const [room, setRoom] = useState(initial);
  const [now, setNow] = useState(initial.serverNow);
  const [connection, setConnection] = useState<Connection>("online");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const [telegramPending, setTelegramPending] = useState(false);
  const [telegramError, setTelegramError] = useState("");
  const [shumSignal, setShumSignal] = useState(false);
  const latest = useRef(initial);
  const offset = useRef<number | null>(null);
  const submitting = useRef(false);
  const actionRequests = useRef(new Map<string, string>());
  const accessRevoked = useRef(false);
  const failedSend = useRef(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [receipts, setReceipts] = useState<RoomCodeReceipt[]>([]);
  const queuedCountRef = useRef<number | null>(null);
  const nextRetry = useRef(0);

  useEffect(() => {
    if (!miniApp && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/room-offline-worker.js", { scope: "/games/", updateViaCache: "none" }).catch(() => {});
    }
  }, [miniApp]);

  useEffect(() => { if (!miniApp) writeOfflineRoom(game, player, room); }, [game, player, room, miniApp]);
  useEffect(() => { if (!miniApp && connection === "denied") writeOfflineRoom(game, player, null); }, [game, player, connection, miniApp]);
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
    finally {
      submitting.current = false;
      setPending(false);
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = false;
    let lastSync = 0;
    const tick = () => {
      const phase = latest.current.runPhase ?? latest.current.phase;
      if (phase === "waiting" || phase === "active") {
        setNow(Date.now() + (offset.current ?? 0));
      }
    };
    offset.current = initial.serverNow - Date.now();

    async function sync(force = false) {
      const runPhase = latest.current.runPhase ?? latest.current.phase;
      if (active || accessRevoked.current || document.hidden) return;
      // Disqualification and reinstatement can still change after the clock stops.
      if (!force && queuedCountRef.current === 0 && ["finished", "expired", "stopped"].includes(runPhase)
        && Date.now() - lastSync < 15_000) return;
      active = true;
      const start = Date.now();
      lastSync = start;
      try {
        const request = await fetch(endpoint, { cache: "no-store",
          headers: { "x-madzone-player": player },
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
    const poll = window.setInterval(() => void sync(), 2500);
    const reconnect = () => void sync(true);
    window.addEventListener("offline", offline);
    window.addEventListener("online", reconnect);
    document.addEventListener("visibilitychange", reconnect);
    if (!navigator.onLine) offline();
    void sync();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.clearInterval(poll);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", reconnect);
      document.removeEventListener("visibilitychange", reconnect);
    };
  }, [endpoint, initial.serverNow, player]);

  async function actOnStage(stage: number, action: StageAction) {
    if (submitting.current || accessRevoked.current || !navigator.onLine) return false;
    const key = `madzone-stage-action:${game}:${player}:${stage}:${action}`;
    const pendingRequest = actionRequests.current.get(key) ?? crypto.randomUUID();
    let requestId = pendingRequest;
    try {
      requestId = sessionStorage.getItem(key) ?? pendingRequest;
      sessionStorage.setItem(key, requestId);
    } catch { /* The in-memory request still protects retries. */ }
    actionRequests.current.set(key, requestId);
    submitting.current = true;
    setPending(true);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, stage, requestId, expectedPlayer: player }), signal: AbortSignal.timeout(6500) });
      if (response.status === 401 || response.status === 403) {
        accessRevoked.current = true;
        setConnection("denied");
        return true;
      }
      if (!response.ok) return false;
      const { result, room: updated } = await response.json() as StageActionReply;
      actionRequests.current.delete(key);
      try { sessionStorage.removeItem(key); } catch { /* No persistent draft is required. */ }
      if (accessRevoked.current) return true;
      if (updated && currentOrNewer(updated, latest.current)) {
        latest.current = updated;
        setRoom(updated);
      }
      setNotice({ text: result === "ok" ? stageActionSuccess[action] : stageActionFeedback[result],
        kind: result === "ok" ? "success" : "error" });
      return true;
    } catch {
      return false;
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  async function sendChannel(operation: ChannelOperation, answer: string) {
    if (!room.stage || !room.channel) return "closed";
    return sendRoomAction({ action: "channel", version: room.channel.version, operation, answer });
  }

  async function sendRoomAction(payload: Record<string, unknown>) {
    if (!room.stage || accessRevoked.current) return "closed";
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, expectedPlayer: player, stage: room.stage.position }),
      signal: AbortSignal.timeout(6500) });
    if (response.status === 401 || response.status === 403) {
      accessRevoked.current = true;
      setConnection("denied");
      return "closed";
    }
    if (!response.ok) return "offline";
    const { result, room: updated } = await response.json() as { result: string; room?: LiveRoom };
    if (!accessRevoked.current && updated && currentOrNewer(updated, latest.current)) {
      latest.current = updated;
      setRoom(updated);
    }
    return result;
  }

  async function sendAnswer(value: string, stage: number, kind: SubmissionKind, saved = false, replay = false): Promise<Verdict | null> {
    const isRiddle = kind === "riddle";
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isRiddle ? { action: "riddle", stage, answer: value, expectedPlayer: player }
          : { code: value, stage, expectedPlayer: player }),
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
      const accepted = result === "accepted" || result === "secret" || result === "bonus" || result === "point_opened" || result === "riddle_solved" || result === "gate_passed";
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
    if (!entries) {
      if (target) {
        showQueueCount(Math.max(1, queuedCountRef.current ?? 0));
        setNotice({ text: "Код сохранён. Повторим проверку автоматически.", kind: "queued" });
      }
      return null;
    }
    showQueueCount(entries.length);
    const phase = latest.current.runPhase ?? latest.current.phase;
    if (Date.now() < nextRetry.current || phase === "paused" || phase === "waiting") return null;
    if (entries.length > 0) setPending(true);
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
    const value = kind === "riddle" ? raw : normalizeGameCode(raw, !!room.numericCodes);
    if (!value || (kind === "riddle" && !validRiddleAnswer(value))) {
      setNotice({ text: kind === "riddle" ? "Введи ответ длиной до 120 символов." : feedback.format, kind: "error" });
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

  const paused = (room.runPhase ?? room.phase) === "paused";
  const seconds = paused || !room.deadline ? room.remainingSeconds : secondsUntil(room.deadline, now);
  const crewClock = room.crewClock;
  const crewElapsed = crewClock && crewClock.elapsedSeconds + (crewClock.state === "running"
    ? Math.max(0, Math.min(room.remainingSeconds, Math.floor((now - room.serverNow) / 1000))) : 0);
  const done = room.phase === "finished" || room.phase === "expired" || room.phase === "stopped";
  const bonusEntryStage = room.bonusEntryStage;
  const [announcement, ...earlierAnnouncements] = room.announcements ?? [];
  const noticeTitle = announcement?.kind === "message" ? "Сообщение организатора" : "Подсказка организатора";
  const incident = room.incident;
  const incidentTitle = incident?.kind === "incident_skip" ? `Этап ${incident.stage} снят`
    : incident?.kind === "incident_unlock" ? "Организатор открыл точку" : "Команда возвращена в игру";
  const beforeStart = secondsUntil(room.startsAt, now);
  const responseFeedback = <p className={`form-note room-feedback ${notice?.kind ?? ""}`} id="room-feedback" role="status">
    {notice?.kind === "success" && <VerificationMark state="confirmed" />}
    {notice?.text ?? (connection === "online" && room.lastFind?.nickname
      ? `${playerHandle(room.lastFind.nickname)} · ${room.lastFind.isBonus ? "найден бонус" : "код зачтён"}` : "")}
  </p>;
  async function changeTelegramPreference(enabled: boolean) {
    if (telegramPending || accessRevoked.current || !navigator.onLine) return;
    setTelegramPending(true);
    setTelegramError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "telegram_preference", enabled, expectedPlayer: player }),
        signal: AbortSignal.timeout(6500) });
      if (!response.ok) throw new Error("unavailable");
      const updated = await response.json() as LiveRoom;
      if (!accessRevoked.current && currentOrNewer(updated, latest.current)) {
        latest.current = updated;
        setRoom(updated);
      }
      if (updated.telegramNotice?.enabled !== enabled) setTelegramError("ШУМ недоступен. Проверь подключение Telegram.");
    } catch { setTelegramError("Настройка не сохранилась. Проверь связь и повтори."); }
    finally { setTelegramPending(false); }
  }

  async function openHint(stage: number, hint?: string) {
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "hint", stage, hint, expectedPlayer: player }), signal: AbortSignal.timeout(6500) });
      return response.ok;
    } catch { return false; }
  }
  const settings = connection !== "denied" && room.phase !== "disqualified" &&
    <RoomNotificationSettings pushPublicKey={pushPublicKey} pushEnabled={pushEnabled} endpoint={endpoint} player={player}
      offline={connection === "offline"} telegramNotice={room.telegramNotice} telegramDeliveryReady={telegramDeliveryReady}
      telegramPending={telegramPending} telegramError={telegramError} onTelegramChange={changeTelegramPreference} miniApp={miniApp} />;
  return (
    <MiniRoomContext.Provider value={miniApp}>
    <section className="game-screen live-room" aria-label={`Игровая комната · ${room.teamName}`}>
      <header className="game-header">
        {miniApp ? <Link href="/mini-app/games" className="icon-button" aria-label="К афише"><Icon name="back" /></Link>
          : <BackLink workspace href={`/games/${game}`} parents={[`/games/${game}/roster`, "/account", "/team", "/account/notifications", "/games"]} />}
        <p><strong data-workspace-heading>{room.title}</strong><small>Игровая комната</small></p>
        <span className="room-connection" data-status={connection}>
          {connection === "online" ? "Онлайн" : connection === "offline" ? "Нет связи" : "Доступ закрыт"}
        </span>
      </header>
      <div className="room-notices">
      {connection !== "denied" && !["waiting", "disqualified"].includes(room.phase) &&
        <div className="room-reference">
          <RoomHistory game={game} player={player} phase={room.phase} stage={room.stage?.position} locked={Boolean(room.stage?.riddle)} />
          <RoomStandings game={game} player={player} mini={miniApp} />
        </div>}
      {room.phase !== "waiting" && settings}
      {connection !== "denied" && room.phase !== "disqualified" && announcement && (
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
      {connection !== "denied" && room.phase !== "disqualified" && <>
        {!!room.inventory?.length && <StoryInventory entries={room.inventory} game={game} miniApp={miniApp}
          active={room.phase === "active" && seconds > 0 && !!room.stage} offline={connection !== "online"}
          apply={item => sendRoomAction({ action: "story", item })} />}
        {!done && room.stage && room.channel && <SecondChannel key={`channel-${room.stage.position}`} state={room.channel} send={sendChannel}
          invitation={`${game}:${player}:${room.stage.position}`}
          mediaUrl={`/api/games/${game}/media?stage=${room.stage.position}&slot=channel${miniApp ? "&mini=1" : ""}`}
          disabled={paused || seconds === 0 || connection !== "online"} />}
      </>}
      </div>
      {connection === "denied" ? <div className="game-panel">
        <h1>Доступ к комнате закрыт</h1>
        <Link href={miniApp ? "/mini-app/games" : `/games/${game}/roster`} className="back-link">
          {miniApp ? "К афише" : "К стартовому составу"}
        </Link>
      </div> : room.phase === "disqualified" ? <div className="game-panel">
        <TaskCard title="Команда дисквалифицирована">
          {room.disqualificationReason && <p>{room.disqualificationReason}</p>}
        </TaskCard>
        <Link className="button secondary" href={`/games/${game}/results`} target={miniApp ? "_blank" : undefined}
          rel={miniApp ? "noopener noreferrer" : undefined}>Итоги игры</Link>
      </div> : room.phase === "waiting" ? (
        <WaitingRoom lineup={lineup} room={room} game={game} seconds={beforeStart} offline={connection === "offline"} miniApp={miniApp}>
          {settings}
        </WaitingRoom>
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
          {bonusEntryStage && <details className="room-bonus-entry">
            <summary>Досдать бонус до конца игры</summary>
            <p className="form-note">{paused ? "Игра на паузе." : seconds > 0 ? `До конца игры ${timeOnRoute(seconds)}` : "Время приёма бонусов вышло."}</p>
            <StageResponseForm kind="code" numeric={!!room.numericCodes} bonusOnly draftKey={`madzone-code:${game}:${player}:${bonusEntryStage}`}
              pending={pending} expired={room.runPhase !== "active" || seconds === 0} offline={connection === "offline"}
              submit={value => submit(value, bonusEntryStage, "code")} />
          </details>}
          <Link className="button secondary" href={`/games/${game}/results`} target={miniApp ? "_blank" : undefined}
            rel={miniApp ? "noopener noreferrer" : undefined}>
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
          {crewClock && crewElapsed !== undefined && <CrewClock state={crewClock.state} seconds={crewElapsed} />}
          {paused && <p className="room-paused" role="status"><Icon name="pause" />Игра на паузе</p>}
          <div className="room-stage-label"><span>Этап {String(room.stage.position).padStart(2, "0")} / {String(room.stageCount).padStart(2, "0")}</span>
            <span className="room-phase-main">{room.stage.clockGate === "pause" ? "Пауза часов" : room.stage.clockGate === "start"
              ? "Запуск часов" : room.stage.riddle ? "Загадка" : "Поиск кодов"}</span>
            <span className="room-phase-point">Точка открыта</span></div>
          <StageSegments steps completed={room.completed} current={room.completed + 1} total={room.stageCount} label="Пройденные этапы" />
          </div>
          <StageEntry key={room.stage.position} numeric={!!room.numericCodes} game={game} stage={room.stage} now={now}
            responseFeedback={responseFeedback}
            serverNow={room.serverNow} penalty={room.stagePenaltySeconds ?? 0} lateBonuses={Boolean(room.bonusEntryStage)}
            draftKey={`madzone-code:${game}:${player}:${room.stage.position}`} submit={submit} openHint={openHint} actOnStage={actOnStage}
            pending={pending} expired={paused || seconds === 0} offline={connection === "offline"} />
        </>
      )}
      {connection !== "denied" && room.phase !== "disqualified" && <>
      {(done || room.phase === "waiting" || !room.stage) && responseFeedback}
      {queuedCount > 0 && <p className="room-offline-note" role="status">
        В очереди: {queuedCount}. Зачёт подтвердит сервер.
      </p>}
      {receipts.length > 0 && <details className="room-offline-note" open>
        <summary>Результаты офлайн-проверки ({receipts.length})</summary>
        <ul aria-live="polite">{receipts.slice(-40).map(({ stage, code, result }) => <li key={`${stage}:${code}`}>
          Этап {stage} · <strong>{code}</strong> · {feedback[result as Verdict]}
        </li>)}</ul>
      </details>}
      {shumSignal && connection === "online" && !done && <div className="room-shum-signal">
        <MascotMessage>Сигнал вернулся. Отправка прошла.</MascotMessage>
        <button type="button" className="text-button" onClick={() => setShumSignal(false)}>Скрыть</button>
      </div>}
      </>}
    </section>
    </MiniRoomContext.Provider>
  );
}
