"use client";

import { SuccessToast } from "@/components/success-toast";
import { SelectField } from "@/components/select-field";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useEffectEvent, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, Check, ChevronDown, ChevronRight, CircleHelp, Flag, Search, SlidersHorizontal, UsersRound } from "lucide-react";
import { Icon } from "@/components/icons";
import { operationDate, operationPhases as phases } from "@/lib/game-operations";
import type { GameOperationWorkspace, OperatorTeam, TelegramDeliveryStatus } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";
import { operateGame } from "./actions";
import { IncidentPanel } from "./incident-panel";
import { OperationJournal } from "./operation-journal";
import { TeamStageProgress } from "./team-stage-progress";
import { DispatchBack, DispatchProblem } from "../dispatch-shell";
import { DispatchDialog } from "../dispatch-dialog";
import { reachedStage, RouteStepper } from "./route-stepper";
const audiences = { all: "Объявление", team: "Команде", stage: "По этапу" } as const;
type Audience = keyof typeof audiences;

function duration(seconds: number, hours = false) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, "0");
  return hours
    ? [Math.floor(minutes / 60), minutes % 60, seconds % 60].map(part => String(part).padStart(2, "0")).join(":")
    : `${String(minutes).padStart(2, "0")}:${remainder}`;
}

function OperationTimer({ seconds, active, snapshot }: { seconds: number | null; active: boolean; snapshot?: number }) {
  const [remaining, setRemaining] = useState(seconds);
  useEffect(() => {
    const deadline = seconds === null ? null : performance.now() + seconds * 1000;
    const update = () => setRemaining(active && deadline !== null ? Math.max(0, Math.ceil((deadline - performance.now()) / 1000)) : seconds);
    const frame = requestAnimationFrame(update);
    const interval = active && deadline !== null ? window.setInterval(update, 1000) : undefined;
    return () => { cancelAnimationFrame(frame); window.clearInterval(interval); };
  }, [seconds, active, snapshot]);
  return <time role="timer">{remaining === null ? "—" : duration(remaining, true)}</time>;
}

function teamStatus(team: OperatorTeam, workspace: GameOperationWorkspace) {
  const stage = reachedStage(team, workspace);
  const gate = stage !== null && Boolean(workspace.clockGates?.[stage]);
  const delayed = !gate && !team.disqualified && stage !== null && team.stageSeconds >= 20 * 60 &&
    (workspace.phase === "active" || workspace.phase === "paused");
  const label = team.disqualified ? "Дисквалифицирована" : team.finished ? "Финиш"
    : stage === null ? phases[workspace.phase] : gate ? "Ожидает код заглушки"
    : team.pointLocked ? "Решает загадку" : "Сбор кодов";
  return { stage, gate, delayed, label };
}

function TeamRow({ team, number, workspace, selected, rememberScroll }: {
  team: OperatorTeam; number: string; workspace: GameOperationWorkspace; selected: boolean; rememberScroll: () => void;
}) {
  const { stage, gate, delayed, label } = teamStatus(team, workspace);
  return <li>
    <Link href={`?view=team&team=${team.id}`} scroll={false} onNavigate={rememberScroll}
      className="ops-team" aria-current={selected ? "true" : undefined} data-delay={delayed}>
      <div className="ops-team-heading"><span className="ops-team-number">{number}</span>
        <strong>{team.name}</strong><span className="ops-team-stage">{team.completed}/{workspace.stageCount}</span><ChevronRight size={15} /></div>
      <RouteStepper team={team} workspace={workspace} />
      <div className="dispatch-team-meta">
        <span className="ops-team-status" data-status={delayed ? "delayed" : team.finished ? "live" : "neutral"}>{label}</span>
        {stage !== null && !gate && !team.pointLocked && !team.disqualified && <small>{team.stageFinds}/{team.stageRequired} кодов</small>}
        <span className="ops-stage-time">{delayed && <span aria-label="Долго на этапе">! </span>}{stage !== null && !team.disqualified ? duration(team.stageSeconds) : "—"}</span>
      </div>
    </Link>
  </li>;
}

function TeamDetail({ game, team, number, workspace, canMessage, connected }: {
  game: string; team: OperatorTeam; number: string; workspace: GameOperationWorkspace; canMessage: boolean; connected: boolean;
}) {
  const { stage, gate, delayed, label } = teamStatus(team, workspace);
  const threshold = team.stageThreshold ?? team.stageRequired;
  const credited = Math.min(threshold, team.stageFinds + (team.stageSkips ?? 0) + (team.stageCredits ?? 0));
  const time = new Intl.DateTimeFormat("ru-RU", { timeZone: workspace.timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return <section className="ops-detail" aria-labelledby="ops-team-title">
    <div className="dispatch-team-back"><DispatchBack href="?" label="Команды" />
      {canMessage && <span>До конца · <OperationTimer seconds={workspace.remainingSeconds}
        active={workspace.phase === "active" && connected} snapshot={workspace.snapshotAt} /></span>}
    </div>
    <div className="dispatch-detail-heading">
      <div><p className="dispatch-eyebrow">Экипаж {number} · {team.completed} из {workspace.stageCount} {workspace.stageCount === 1 ? "этапа" : "этапов"}</p>
        <h2 id="ops-team-title">{team.name}</h2>
      </div>
      <span className="dispatch-badge" data-phase={delayed ? "paused" : team.finished ? "active" : undefined}>{delayed ? "! Долго на этапе" : label}</span>
    </div>
    {team.disqualified && <p className="form-note error">Дисквалифицирована · {team.disqualificationReason}</p>}
    <RouteStepper team={team} workspace={workspace} />
    {!!team.storyCount && <p className="form-note">Находок в досье экипажа · {team.storyCount}</p>}
    {stage !== null && <div className="dispatch-current-stage">
      <div className="dispatch-current-heading"><div><p className="dispatch-eyebrow">Этап {String(stage).padStart(2, "0")}</p>
        <h3>{team.stageTitle ?? `Этап ${stage}`}</h3>
        <p data-collecting={!gate && !team.pointLocked}>{label}</p>
      </div><div className="dispatch-stage-elapsed" data-delay={delayed}><span>На этапе</span><strong>{duration(team.stageSeconds)}</strong></div></div>
      {gate && <p className="dispatch-gate-note">{workspace.clockGates?.[stage] === "start"
        ? "Зачётные часы экипажа запустятся после правильного кода заглушки."
        : "Этот этап завершается после правильного кода заглушки."}</p>}
      {!gate && !team.pointLocked && <div className="dispatch-stage-meters">
        <div><span>Найдено кодов</span><strong>{team.stageFinds}<span>/{team.stageRequired}</span></strong>
          <progress aria-label="Найдено кодов" max={Math.max(1, team.stageRequired)} value={team.stageFinds} /></div>
        <div><span>Зачёт в порог</span><strong>{credited}<span>/{threshold}</span></strong>
          <progress aria-label="Зачёт в порог" max={Math.max(1, threshold)} value={credited} /></div>
      </div>}
      {team.channelProgress && <div className="dispatch-stage-facts">
        <span>Второй канал <b>{team.channelProgress.solved ? "Решён" : team.channelProgress.required ? "Обязателен" : "По желанию"}</b></span>
        <span>Занято ролей <b>{team.channelProgress.occupied}/{team.channelProgress.total}</b></span>
        <span>{team.channelProgress.individual ? "Личные ответы" : "Общий ответ"} <b>{team.channelProgress.answered}/{team.channelProgress.individual ? team.channelProgress.total : 1}</b></span>
      </div>}
      {!gate && !team.pointLocked && <div className="dispatch-stage-facts">
        <span>Сливы <b>{team.stageSkips ?? "—"}</b></span>
        <span>Штраф за сливы <b>{team.stagePenaltySeconds === undefined ? "—" : `+${duration(team.stagePenaltySeconds - (team.surrenderPenaltySeconds ?? 0))}`}</b></span>
        <span>Сдачи по таймеру <b>{team.surrenderedStages ?? "—"}</b></span>
        <span>Поправка <b>{team.timeAdjustment ? `${team.timeAdjustment > 0 ? "+" : "−"}${duration(Math.abs(team.timeAdjustment))}` : "—"}</b></span>
      </div>}
    </div>}
    <div className="dispatch-detail-actions">
      {canMessage && !team.disqualified && <>
        <Link className="button secondary" href={`?view=send&mode=team&recipient=${team.id}`}><Icon name="message" />Сообщение</Link>
        <Link className="button secondary" href={`?view=send&mode=team&recipient=${team.id}&hint=1`}><Icon name="light" />Подсказка</Link>
      </>}
      {workspace.phase !== "waiting" && !workspace.resultsConfirmed &&
        <Link className="button secondary dispatch-outline" aria-label="Действия с командой" href={`?view=incident&team=${team.id}`}><SlidersHorizontal size={17} />Действия</Link>}
    </div>
    <TeamStageProgress key={team.id} game={game} team={team.id} snapshot={workspace.snapshotAt} activeStage={stage}
      completed={team.completed} total={workspace.stageCount} timeZone={workspace.timeZone}
      canAct={canMessage && !workspace.resultsConfirmed} />
    <details className="ops-roster">
      <summary>Состав <span>{team.players}</span></summary>
      <ul>{team.roster.map(player => <li key={player.id}>
        <span className="ops-roster-avatar" aria-hidden="true">{player.nickname?.slice(0, 2).toUpperCase() ?? "?"}</span>
        <span>{player.nickname ? playerHandle(player.nickname) : "Игрок"}</span>
        {player.guest && <small>Гость</small>}
      </li>)}</ul>
      <dl className="ops-team-facts">
        <div><dt>Коды зачтены</dt><dd>{team.finds}</dd></div>
        <div><dt>Неверных кодов</dt><dd>{team.errors}</dd></div>
        <div><dt>Использовано подсказок</dt><dd>{team.hints}</dd></div>
        <div><dt>Последняя активность</dt><dd>{team.lastActivity
          ? <time dateTime={team.lastActivity}>{time.format(new Date(team.lastActivity))}</time> : "—"}</dd></div>
      </dl>
    </details>
  </section>;
}

function MessageComposer({ game, workspace, initial, initialRecipient, hint, canSendTelegram, telegramDelivery, deliveryFailed, connected }: {
  game: string; workspace: GameOperationWorkspace; initial: Audience; initialRecipient: string; hint: boolean;
  canSendTelegram: boolean; telegramDelivery: TelegramDeliveryStatus[]; deliveryFailed: boolean; connected: boolean;
}) {
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<Audience>(initial);
  const [recipient, setRecipient] = useState(initialRecipient);
  const [sendAsHint, setSendAsHint] = useState(hint);
  const [sendToTelegram, setSendToTelegram] = useState(true);
  const [picker, setPicker] = useState(false);
  const request = useRef<string | null>(null);
  const [feedback, submit, pending] = useActionState(async (previous: Parameters<typeof operateGame>[1], form: FormData) => {
    try {
      request.current ??= crypto.randomUUID();
      form.set("request-id", request.current);
      const result = await operateGame(game, previous, form);
      if (result.sent) {
        request.current = null;
        setMessage("");
      }
      return result;
    } catch {
      return { error: "Нет подтверждения отправки. Текст сохранён. Когда связь вернётся, проверьте журнал перед повтором." };
    }
  }, {});
  const teams = workspace.teams.filter(team => !team.disqualified).map(team => ({ value: team.id, label: team.name }));
  const approvedCrews = workspace.teams.filter(team => !team.disqualified).length;
  const stages = workspace.stages.map(stage => ({ value: String(stage.position), label: `${stage.position}. ${stage.title}` }));
  const options = audience === "stage" ? stages : teams;
  const canSend = workspace.phase === "active" || workspace.phase === "paused";
  const target = options.find(option => option.value === recipient);
  const recipients = workspace.teams.filter(team => !team.disqualified && (audience === "team" ? team.id === recipient :
    audience === "all" || (!team.finished && team.stagePosition === Number(recipient))))
    .reduce((sum, team) => sum + team.players, 0);
  const isHint = audience === "stage" || sendAsHint;
  return <section className="ops-compose" aria-labelledby="ops-compose-title">
    <div className="dispatch-compose-main"><h2 id="ops-compose-title">Новое сообщение</h2>
    {!canSend ? <p className="ops-empty">{workspace.phase === "waiting" ? "Сообщения доступны после старта игры." : "Отправка сообщений недоступна."}</p> :
      <form className="ops-message" action={submit} aria-busy={pending} onChange={() => { request.current = null; }}>
        <input type="hidden" name="version" value={workspace.version} />
        <input type="hidden" name="audience" value={audience} />
        <input type="hidden" name="kind" value={isHint ? "hint" : "message"} />
        <div className="ops-pills" aria-label="Кому отправить">
          {(Object.keys(audiences) as Audience[]).map(option => <button key={option} type="button" disabled={pending}
            aria-pressed={option === audience} onClick={() => { request.current = null; setAudience(option); setRecipient(""); }}>
            {audiences[option]}
          </button>)}
        </div>
        <div className="ops-message-audience">
          <span id="ops-recipient-label">Получатели</span>
          {audience === "all" ? <div className="ops-select"><Icon name="team" />Все экипажи ({approvedCrews})</div>
            : <>
              <input type="hidden" name="recipient" value={recipient} />
              <button type="button" className="ops-select dispatch-recipient-button" aria-haspopup="dialog"
                aria-describedby="ops-recipient-label" disabled={pending} onClick={() => setPicker(true)}>
                {target?.label ?? (audience === "team" ? "Выберите экипаж" : "Выберите этап")}<ChevronDown size={16} />
              </button>
            </>}
          <small>Игроков: {recipients} · оценка</small>
        </div>
        {audience !== "stage" && <label className="ops-message-kind">
          Отправить как подсказку
          <input type="checkbox" role="switch" checked={sendAsHint} disabled={pending}
            onChange={event => setSendAsHint(event.target.checked)} />
        </label>}
        <label className="ops-message-field">
          <span>Текст сообщения <span aria-hidden="true">· {message.length}/500</span></span>
          <textarea name="message" rows={4} maxLength={500} required readOnly={pending}
            placeholder={isHint ? "Текст подсказки" : "Текст сообщения"} value={message} onChange={event => setMessage(event.target.value)} />
        </label>
        {canSendTelegram && <label className="ops-message-kind">
          <span>Дублировать через ШУМа<small>Telegram · если подключён</small></span>
          <input type="checkbox" role="switch" name="telegram" checked={sendToTelegram} disabled={pending}
            onChange={event => setSendToTelegram(event.target.checked)} />
        </label>}
        {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
        {feedback.notice && <SuccessToast message={feedback.notice} event={feedback} />}
        <button type="submit" className="button primary" name="action" value="announce"
          disabled={!connected || pending || !message.trim() || (audience !== "all" && !target) || (audience !== "stage" && !recipients)}>
          <Icon name={isHint ? "light" : "message"} />{pending ? "Отправляем…" : "Отправить"}
        </button>
      </form>}</div>
    <div className="dispatch-compose-preview">
      {canSend && <section>
        <h2>Предпросмотр</h2>
        <div className="dispatch-message-preview"><header><Image src="/images/shum.webp" width={40} height={40} alt="" />
          <div><strong>ШУМ</strong><small>{isHint ? "Подсказка организатора" : "Сообщение организатора"}</small></div>
        </header>
          {message.trim() ? <p>{message.trim()}</p> : <p className="dispatch-message-placeholder">Здесь появится текст сообщения</p>}
          <small>Аудитория · {audience === "all" ? "Все экипажи" : target?.label ?? "Не выбрана"} · до {recipients} чел.</small>
        </div>
      </section>}
    {canSendTelegram && <section className="ops-telegram-delivery" aria-label="Доставка через ШУМа">
      <h3>Доставка через ШУМа</h3>
      {deliveryFailed && <p className="form-note" role="status">Статусы Telegram временно недоступны. Подождите обновления.</p>}
      {!deliveryFailed && !telegramDelivery.length && <p className="ops-empty">Отправок через Telegram пока нет.</p>}
      <ul>{telegramDelivery.map(item => <li key={item.version}>
        <p>{item.message}</p><dl>{([
          ["Доставлено", item.sent], ["В очереди", item.pending], ["ШУМ недоступен", item.unavailable],
          ["Не доставлено", item.failed], ["Нет подтверждения", item.uncertain],
        ] as const).filter(([, count]) => count > 0).map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
      </li>)}</ul>
      {telegramDelivery.length > 0 && <small>Игровая комната и Telegram подтверждают доставку отдельно.</small>}
    </section>}</div>
    {picker && <RecipientPicker title={audience === "team" ? "Выберите экипаж" : "Выберите этап"}
      options={options} selected={recipient} close={() => setPicker(false)}
      select={value => { request.current = null; setRecipient(value); setPicker(false); }} />}
  </section>;
}

function RecipientPicker({ title, options, selected, close, select }: {
  title: string; options: { value: string; label: string }[]; selected: string;
  close: () => void; select: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = options.filter(option => option.label.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru")));
  return <DispatchDialog title={title} close={close}>
    <label className="dispatch-search"><Search size={17} /><span className="visually-hidden">Поиск получателя</span>
      <input type="search" placeholder="Поиск" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    {matches.length ? <ul className="dispatch-picker-list">{matches.map(item => <li key={item.value}>
      <button type="button" aria-pressed={selected === item.value} onClick={() => select(item.value)}>
        {item.label}{selected === item.value && <Check size={17} />}
      </button>
    </li>)}</ul> : <p className="ops-empty" role="status">Получатели не найдены.</p>}
  </DispatchDialog>;
}

function GameControl({ game, workspace, connected, onLaunched }: {
  game: string; workspace: GameOperationWorkspace; connected: boolean; onLaunched?: () => void;
}) {
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmStart, setConfirmStart] = useState(false);
  const [feedback, submit, pending] = useActionState(async (previous: Parameters<typeof operateGame>[1], form: FormData) => {
    try {
      const result = await operateGame(game, previous, form);
      if (!result.error && form.get("action") === "finish") setConfirmFinish(false);
      if (!result.error && form.get("action") === "start") {
        setConfirmStart(false);
        onLaunched?.();
      }
      return result;
    } catch {
      return { error: "Нет подтверждения действия. Когда связь вернётся, проверьте состояние игры перед повтором." };
    }
  }, {});
  const { phase, version, teams, stageCount, remainingSeconds, registrationOpen } = workspace;
  const inGame = phase === "active" || phase === "paused";
  const crewCount = workspace.crewCount ?? teams.length;
  const canStart = phase === "waiting" && !earlyStartLimit(workspace)
    && crewCount > 0 && (workspace.routeReady ?? stageCount > 0);
  const askStart = phase === "waiting" && (registrationOpen || workspace.startOnly ||
    (workspace.adminStart && !!workspace.startsAt && Date.parse(workspace.startsAt) > (workspace.snapshotAt ?? 0)));
  const control = phase === "paused" ? "resume" : phase === "active" ? "pause" : "start";
  const label = control === "pause" ? "Пауза" : control === "resume" ? "Продолжить" : "Старт";
  const last = workspace.snapshotAt ? new Intl.DateTimeFormat("ru-RU", {
    timeZone: workspace.timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(workspace.snapshotAt) : null;
  return <aside className="ops-sidebar" aria-label="Управление игрой" data-phase={phase}>
    <header className="ops-summary">
      <div><p className="dispatch-dot" data-phase={phase}>{phases[phase]}</p><h1>{workspace.title}</h1>
        <span>{workspace.city} · {stageCount} {stageNoun(stageCount)}</span></div>
    </header>
    <form className="ops-control-form" action={submit} aria-busy={pending}>
      {workspace.startOnly && <input type="hidden" name="launch-only" value="true" />}
      <input type="hidden" name="version" value={version} />
      <div className="ops-clock">
        <div>
          <span>{phase === "waiting" ? "Длительность игры" : phase === "paused" ? "Таймер на паузе"
            : phase === "unavailable" ? "Время" : phase === "stopped" ? "Время при завершении" : "До завершения"}</span>
          <OperationTimer seconds={remainingSeconds} active={phase === "active" && connected} snapshot={workspace.snapshotAt} />
        </div>
        <div className="dispatch-clock-actions">
          {(inGame || phase === "waiting") && <button className={control === "pause" ? "button secondary dispatch-outline" : "button primary"}
            type={askStart ? "button" : "submit"} onClick={askStart ? () => setConfirmStart(true) : undefined}
            name="action" value={control} disabled={!connected || pending || (!inGame && !canStart)}>
            <Icon name={control === "pause" ? "pause" : "play"} />{label}
          </button>}
          {inGame && <button className="dispatch-icon-button" type="button" disabled={!connected || pending}
            aria-label="Завершить игру" title="Завершить игру" onClick={() => setConfirmFinish(true)}><Icon name="stop" /></button>}
          {(phase === "expired" || phase === "stopped") && <Link className="button secondary dispatch-outline"
            href={`/operations/${game}/results`}><Flag size={16} />Протокол</Link>}
        </div>
      </div>
      {confirmStart && phase === "waiting" && <DispatchDialog title="Запустить игру сейчас?" centered close={() => setConfirmStart(false)} pending={pending}>
        <p>«{workspace.title}» начнётся сразу для всех утверждённых экипажей ({crewCount}).
          {registrationOpen && " Регистрация закроется. Экипажи с неподтверждённым составом не смогут присоединиться."}</p>
        {workspace.startsAt && <p>Плановый старт · {operationDate(workspace.startsAt, workspace.timeZone)}</p>}
        {!connected && <p className="form-note error" role="alert">Нет связи. Проверьте состояние игры после подключения.</p>}
        {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
        <div className="dispatch-dialog-actions">
          <button className="button secondary" type="button" disabled={pending} onClick={() => setConfirmStart(false)}>Отмена</button>
          <button className="button primary" name="action" value="start" disabled={!connected || pending || !canStart}>Запустить</button>
        </div>
      </DispatchDialog>}
      {confirmFinish && inGame && <DispatchDialog title="Завершить игру?" centered close={() => setConfirmFinish(false)} pending={pending}>
        <p>Остановить игру для всех экипажей ({teams.length})? Уже зачтённые коды сохранятся.</p>
        {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
        <div className="dispatch-dialog-actions">
          <button className="button secondary" type="button" disabled={pending} onClick={() => setConfirmFinish(false)}>Отмена</button>
          <button className="button dispatch-danger" name="action" value="finish" disabled={!connected || pending}>Завершить</button>
        </div>
      </DispatchDialog>}
    </form>
    <div className="dispatch-summary-right">
      <div className="dispatch-connection"><span className="dispatch-dot" role="status" data-phase={connected ? "active" : "paused"}>{connected ? "Связь" : "Нет связи"}</span>
        {last && <span>{connected ? "Обновлено" : "Данные"} {last}</span>}</div>
      <dl className="ops-counts">
        <div><dt><span>Команд</span></dt><dd>{crewCount}</dd></div>
        <div><dt><span>Игроков</span></dt><dd>{workspace.playerCount ?? teams.reduce((total, team) => total + team.players, 0)}</dd></div>
        <div><dt><span>На финише</span></dt><dd>{teams.filter(team => team.finished).length}</dd></div>
      </dl>
    </div>
    {!confirmFinish && !confirmStart && feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
    {feedback.notice && <SuccessToast message={feedback.notice} event={feedback} />}
  </aside>;
}

function stageNoun(count: number) {
  const form = new Intl.PluralRules("ru").select(count);
  return form === "one" ? "этап" : form === "few" ? "этапа" : "этапов";
}

function earlyStartLimit({ startsAt, snapshotAt, adminStart }: GameOperationWorkspace) {
  if (adminStart || !startsAt || !snapshotAt) return null;
  const earliest = Date.parse(startsAt) - 3_600_000;
  return snapshotAt < earliest ? new Date(earliest).toISOString() : null;
}

function Readiness({ workspace, connected }: { workspace: GameOperationWorkspace; connected: boolean }) {
  const count = workspace.crewCount ?? workspace.teams.length;
  const routeReady = workspace.routeReady ?? workspace.stageCount > 0;
  const checklist: [boolean, string][] = [
    [true, workspace.registrationOpen ? "Регистрация закроется при запуске" : "Регистрация закрыта"],
    [count > 0, count === 0 ? "Нет утверждённых экипажей" : `Утверждённые экипажи · ${count}`],
    [routeReady, routeReady ? `Маршрут опубликован · ${workspace.stageCount} ${stageNoun(workspace.stageCount)}` : "Маршрут ещё не готов"],
    [connected, connected ? "Связь установлена" : "Нет связи"],
  ];
  const earliest = earlyStartLimit(workspace);
  if (earliest) checklist.push([false, `Запуск доступен с ${operationDate(earliest, workspace.timeZone)}`]);
  if (workspace.adminStart) checklist.push([true, "Можно запустить в любое время"]);
  return <section className="dispatch-readiness">
    <h2>Готовность к запуску</h2>
    <div className="dispatch-readiness-card">
      <p className="dispatch-eyebrow">Плановый старт</p>
      <strong>{workspace.startsAt ? operationDate(workspace.startsAt, workspace.timeZone) : "—"}</strong>
      <p>Местное время · {workspace.city}</p>
      <ul>{checklist.map(([ok, label]) => <li key={label} data-ready={ok}>
        {ok ? <Icon name="check" /> : <AlertTriangle size={18} />}{label}
      </li>)}</ul>
      <p className="dispatch-gate-note">Фактический старт запустит общие часы.
        {workspace.stages[0] && workspace.clockGates?.[workspace.stages[0].position] === "start" &&
          " Зачётное время экипажа ждёт правильного кода заглушки."}</p>
    </div>
  </section>;
}

type OperationSnapshot = { workspace: GameOperationWorkspace; telegramDelivery?: TelegramDeliveryStatus[]; deliveryFailed?: boolean };

function isNewer(next: GameOperationWorkspace, current: GameOperationWorkspace) {
  return next.version > current.version || (next.version === current.version
    && (next.snapshotAt ?? 0) >= (current.snapshotAt ?? 0));
}

export function OperationConsole({ game, workspace: initialWorkspace, canSendTelegram, telegramDelivery: initialDelivery,
  deliveryFailed: initialDeliveryFailed }: {
  game: string; workspace: GameOperationWorkspace; canSendTelegram: boolean; telegramDelivery: TelegramDeliveryStatus[]; deliveryFailed: boolean;
}) {
  const query = useSearchParams();
  const [snapshot, setSnapshot] = useState<OperationSnapshot>();
  const current = snapshot && isNewer(snapshot.workspace, initialWorkspace) ? snapshot : null;
  const workspace = current?.workspace ?? initialWorkspace;
  const telegramDelivery = current?.telegramDelivery ?? initialDelivery;
  const { phase, teams, timeZone } = workspace;
  const [filter, setFilter] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [connected, setConnected] = useState(true);
  const [denied, setDenied] = useState(false);
  const [launched, setLaunched] = useState(false);
  const crewListScroll = useRef(0);
  const previousView = useRef<string | null>(null);
  const selected = teams.find(team => team.id === query.get("team"));
  const view = query.get("view");
  const detail = view === "team" && selected;
  const incident = view === "incident" && (!query.has("team") || selected);
  const missingTeam = !selected && (view === "team" || (view === "incident" && query.has("team")));
  const mode = query.get("mode");
  const audience = mode === "team" || mode === "stage" ? mode : "all";
  const recipient = query.get("recipient") ?? "";
  // The return destination must not narrow a route-wide decision to one crew.
  const sourceTeam = incident ? selected ?? teams.find(team => team.id === query.get("fromTeam"))
    : view === "send" && audience === "team" ? teams.find(team => team.id === recipient) : undefined;
  const back = sourceTeam ? `?view=team&team=${sourceTeam.id}` : incident ? "?" : "/operations";
  const crewNumbers = workspace.crewNumbers ?? Object.fromEntries(teams.map(team => team.id).sort().map((id, index) => [id, index + 1]));
  const crewNumber = (team: OperatorTeam) => crewNumbers[team.id] === undefined ? "—" : String(crewNumbers[team.id]).padStart(2, "0");
  const visible = teams.filter(team => team.name.toLocaleLowerCase("ru").includes(filter.trim().toLocaleLowerCase("ru")) &&
    (teamFilter === "all" || (teamFilter === "finished" ? team.finished : teamStatus(team, workspace).delayed)))
    .sort((a, b) => (crewNumbers[a.id] ?? Infinity) - (crewNumbers[b.id] ?? Infinity) || a.id.localeCompare(b.id));
  const focused = detail || visible[0];

  useEffect(() => {
    const previous = previousView.current;
    previousView.current = view;
    if (!window.matchMedia("(max-width: 899px)").matches || previous === view) return;
    if (view === "team" || view === "incident" || previous === "incident" || previous === "team") {
      const top = view === null ? crewListScroll.current : 0;
      const content = document.querySelector<HTMLElement>(".app-content");
      if (content && content.scrollHeight > content.clientHeight) content.scrollTop = top;
      else window.scrollTo({ top, behavior: "instant" });
    }
  }, [view]);

  const pollDelay = useEffectEvent(() =>
    (phase === "stopped" || phase === "expired") && !telegramDelivery.some(item => item.pending > 0) ? 15_000 : 5_000,
  );
  useEffect(() => {
    if (launched) return;
    const lifetime = new AbortController();
    let active = false;
    let revoked = false;
    let timer: number;
    const schedule = () => { timer = window.setTimeout(update, pollDelay()); };
    async function update() {
      if (active || revoked || lifetime.signal.aborted) return;
      window.clearTimeout(timer);
      if (document.hidden || !navigator.onLine) { schedule(); return; }
      active = true;
      try {
        const response = await fetch(`/api/operations/${game}`, { cache: "no-store",
          signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(6000)]) });
        if (lifetime.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          revoked = true;
          setDenied(true);
          setSnapshot(undefined);
          return;
        }
        if (!response.ok) throw new Error("Workspace unavailable");
        const next: OperationSnapshot = await response.json();
        if (lifetime.signal.aborted) return;
        setSnapshot(previous => previous && !isNewer(next.workspace, previous.workspace) ? previous : {
          ...next, telegramDelivery: next.telegramDelivery ?? previous?.telegramDelivery,
        });
        setConnected(navigator.onLine);
      } catch {
        if (!lifetime.signal.aborted) setConnected(false);
      } finally {
        active = false;
        if (!lifetime.signal.aborted && !revoked) schedule();
      }
    }
    const onOffline = () => setConnected(false);
    if (!navigator.onLine) onOffline();
    schedule();
    window.addEventListener("online", update);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", update);
    return () => {
      lifetime.abort();
      window.clearTimeout(timer);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", update);
    };
  }, [game, launched]);

  if (workspace.startOnly) return <div className="ops-console" data-view="start">
    <div className="dispatch-game-back"><DispatchBack href="/operations" label="Запуски" title={workspace.title} /></div>
    {!denied && !launched && phase === "waiting" ? <>
      <GameControl game={game} workspace={workspace} connected={connected} onLaunched={() => setLaunched(true)} />
      <Readiness workspace={workspace} connected={connected} />
    </> : <div className="dispatch-empty" role="status">
      <h1>{workspace.title}</h1>
      <p>{launched ? "Игра началась." : "Запуск больше недоступен. Проверьте статус игры."}</p>
      <Link href={`/games/${game}`} className="button primary">Открыть игру</Link>
    </div>}
    <p className="dispatch-gate-note">Управление игрой остаётся у назначенного диспетчера.</p>
  </div>;

  if (denied) return <><DispatchBack /><DispatchProblem denied /></>;

  const canMessage = phase === "active" || phase === "paused";
  const routeActions = canMessage && !workspace.resultsConfirmed;

  return <div className="ops-console" data-view={incident ? "incident" : detail ? "team" : missingTeam ? "list" : view || "list"}>
    <div className="dispatch-game-back"><DispatchBack href={back}
      label={incident || sourceTeam ? "Назад" : "Запуски"} title={workspace.title} /></div>
    {!incident && <GameControl game={game} workspace={workspace} connected={connected} />}
    {!connected && <p className="dispatch-offline" role="status">Последняя сводка сохранена. Действия недоступны до восстановления связи.</p>}
    <div className="ops-workspace">
      {!incident && <nav className="ops-tabs" aria-label="Разделы пульта">
        <Link href="?" aria-current={view !== "send" && view !== "journal" ? "page" : undefined}>Команды</Link>
        <Link href="?view=send" aria-current={view === "send" ? "page" : undefined}>Связь</Link>
        <Link href="?view=journal" aria-current={view === "journal" ? "page" : undefined}>Журнал</Link>
        <Link className="button secondary dispatch-outline dispatch-results-link" href={`/operations/${game}/results`}><Flag size={17} />Итоги</Link>
      </nav>}
      {missingTeam ? <div className="dispatch-empty" role="status"><UsersRound /><h2>Экипаж недоступен</h2>
        <p>Проверьте актуальные составы команд.</p><Link className="button secondary dispatch-outline" href="?">К списку экипажей</Link>
      </div> : view === "journal" ? <OperationJournal game={game} timeZone={timeZone} teams={teams} connected={connected} />
        : view === "send" ? <MessageComposer key={`${audience}-${recipient}-${query.get("hint")}`} game={game}
          workspace={workspace} initial={audience} initialRecipient={recipient} hint={query.get("hint") === "1"}
          canSendTelegram={canSendTelegram} telegramDelivery={telegramDelivery} connected={connected}
          deliveryFailed={current?.deliveryFailed ?? initialDeliveryFailed} />
        : incident ? <IncidentPanel key={`${selected?.id ?? "route"}:${query.get("stage") ?? ""}`} game={game} workspace={workspace}
          team={selected} connected={connected} selectedStage={query.get("stage") ?? undefined} />
        : <div className="ops-monitor" data-waiting={phase === "waiting"}>
          <section className="ops-monitor-list">
            <header><h2>Экипажи <span>{teams.length}</span></h2>
              {routeActions ? <Link className="button secondary dispatch-outline" aria-label="Действия с маршрутом"
                href="?view=incident"><SlidersHorizontal size={16} />Маршрут</Link> : <small>Утверждённые составы</small>}
            </header>
            {teams.length > 0 && <>
              <div className="dispatch-team-filters">
                <label className="dispatch-search"><Search size={17} /><span className="visually-hidden">Найти экипаж</span>
                  <input type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Найти экипаж" />
                </label>
                <SelectField labelledBy="dispatch-team-filter-label" value={teamFilter} onValueChange={setTeamFilter}
                  icon={<SlidersHorizontal size={16} />} options={[
                    { value: "all", label: "Все" }, { value: "delayed", label: "Долго на этапе" }, { value: "finished", label: "Финиш" },
                  ]} />
                <span className="visually-hidden" id="dispatch-team-filter-label">Фильтр экипажей</span>
              </div>
              <details className="mz-explainer">
                <summary>Обозначения на маршруте</summary>
                <div className="dispatch-legend"><span><CircleHelp />Загадка</span><span><i />Коды</span>
                  <span><Icon name="check" />Пройдено</span><span>! Долго на этапе</span>
                </div>
              </details>
            </>}
            {visible.length > 0 ?
              <ul className="ops-team-list" aria-label="Команды игры">
                {visible.map(team => <TeamRow key={team.id} team={team} number={crewNumber(team)}
                  workspace={workspace} selected={focused?.id === team.id} rememberScroll={() => {
                    crewListScroll.current = document.querySelector(".app-content")?.scrollTop || window.scrollY;
                  }} />)}
              </ul>
              : <div className="dispatch-empty"><UsersRound /><h3>{teams.length ? "Экипажи не найдены" : "Утверждённых составов пока нет"}</h3>
                <p>{teams.length ? "Измените запрос или фильтр." : "Здесь появятся экипажи после утверждения состава."}</p>
              </div>}
          </section>
          {phase === "waiting" ? <div className="dispatch-inspector"><Readiness workspace={workspace} connected={connected} /></div>
            : focused && <div className="dispatch-inspector" key={focused.id}><TeamDetail game={game} team={focused} number={crewNumber(focused)}
              workspace={workspace} canMessage={canMessage} connected={connected} /></div>}
        </div>}
    </div>
  </div>;
}
