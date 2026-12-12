"use client";

import { SelectField } from "@/components/select-field";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useEffectEvent, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { StageSegments } from "@/components/game-parts";
import { Icon } from "@/components/icons";
import type { GameOperationWorkspace, OperatorTeam, TelegramDeliveryStatus } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";
import { operateGame } from "./actions";
import { IncidentPanel } from "./incident-panel";
import { OperationJournal, type TeamTone } from "./operation-journal";
import { TeamStageProgress } from "./team-stage-progress";

const phases: Record<GameOperationWorkspace["phase"], string> = {
  unavailable: "Маршрут недоступен", waiting: "Ожидает старта", active: "Игра активна",
  paused: "На паузе", expired: "Время вышло", stopped: "Игра завершена",
};
const audiences = { all: "Объявление", team: "Команде", stage: "По этапу" } as const;
type Audience = keyof typeof audiences;

function duration(seconds: number, hours = false) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, "0");
  return hours
    ? [Math.floor(minutes / 60), minutes % 60, seconds % 60].map(part => String(part).padStart(2, "0")).join(":")
    : `${minutes}:${remainder}`;
}

function OperationTimer({ seconds, active }: { seconds: number | null; active: boolean }) {
  const [remaining, setRemaining] = useState(seconds);
  useEffect(() => {
    const deadline = seconds === null ? null : Date.now() + seconds * 1000;
    const update = () => setRemaining(active && deadline !== null ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : seconds);
    const frame = requestAnimationFrame(update);
    const interval = active && deadline !== null ? window.setInterval(update, 1000) : undefined;
    return () => { cancelAnimationFrame(frame); window.clearInterval(interval); };
  }, [seconds, active]);
  return <time role="timer">{remaining === null ? "—:—:—" : duration(remaining, true)}</time>;
}

function currentStep(team: OperatorTeam, workspace: GameOperationWorkspace) {
  return workspace.stageCount > team.completed && !team.finished && workspace.phase !== "waiting"
    && workspace.phase !== "unavailable" ? team.completed + 1 : undefined;
}

function TeamRow({ team, identity, workspace, selected }: {
  team: OperatorTeam; identity: TeamTone; workspace: GameOperationWorkspace; selected: boolean;
}) {
  const current = currentStep(team, workspace);
  const active = workspace.phase === "active" && current !== undefined;
  const gate = team.stagePosition != null ? workspace.clockGates?.[team.stagePosition] : undefined;
  const delayed = active && team.stageSeconds >= 20 * 60;
  const label = team.disqualified ? "Дисквалифицирована" : team.finished ? "Финиш"
    : active && gate ? "Ожидает код заглушки" : delayed ? "Долго на этапе"
    : active ? (team.pointLocked ? "Решает загадку" : "Сбор кодов") : phases[workspace.phase];
  return <li>
    <Link href={`?view=team&team=${team.id}`} className="ops-team" aria-current={selected ? "true" : undefined} data-delay={delayed}>
      <span className="ops-team-number">{identity.number}</span>
      <div className="ops-team-progress">
        <div className="ops-team-heading">
          <strong>{team.name}</strong>
          <span className="ops-team-stage">{team.completed}/{workspace.stageCount}</span>
        </div>
        <StageSegments completed={team.completed} current={current} total={workspace.stageCount}
          label={`Пройденные этапы команды «${team.name}»`} />
        <span className="ops-team-status" data-status={team.disqualified || delayed ? "delayed" : active || team.finished ? "live" : "neutral"}>
          {label}{active && !gate && !team.pointLocked && !team.disqualified && <span> · {team.stageFinds}/{team.stageRequired}</span>}
        </span>
      </div>
      {workspace.stageCount > 0 && workspace.stageCount <= 12 && <span className="ops-table-cells" aria-hidden="true">
        {Array.from({ length: workspace.stageCount }, (_, index) => <span key={index}
          data-step={index < team.completed ? "done" : index + 1 === current ? "current" : "waiting"}>
          {index < team.completed ? <Icon name="check" /> : index + 1 === current ? current : "·"}
        </span>)}
      </span>}
      <span className="ops-stage-time">{active && !team.disqualified ? duration(team.stageSeconds) : "—"}</span><Icon name="forward" />
    </Link>
  </li>;
}

function TeamDetail({ game, team, identity, workspace, canMessage, showRoute }: {
  game: string; team: OperatorTeam; identity: TeamTone; workspace: GameOperationWorkspace; canMessage: boolean; showRoute: boolean;
}) {
  const current = currentStep(team, workspace);
  const gate = team.stagePosition != null ? workspace.clockGates?.[team.stagePosition] : undefined;
  const time = new Intl.DateTimeFormat("ru-RU", { timeZone: workspace.timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return <section className="ops-detail" aria-labelledby="ops-team-title">
    <Link href="?" className="ops-panel-back"><Icon name="back" />Команды</Link>
    <div className="ops-detail-banner">
      <div>
        <h2 id="ops-team-title">{team.name}</h2>
        <span className="ops-team-number">Экипаж {identity.number}</span>
      </div>
      <p>{team.completed} / {workspace.stageCount} этапов пройдено</p>
      {team.disqualified && <p className="form-note error">Дисквалифицирована · {team.disqualificationReason}</p>}
      <StageSegments completed={team.completed} current={current} total={workspace.stageCount} label="Пройденные этапы" />
    </div>
    {current !== undefined && <div className="ops-current-stage">
      <Icon name="pin" />
      <div><small>Этап {team.stagePosition ?? current}</small><strong>{team.stageTitle ?? `Этап ${current}`}</strong></div>
      {canMessage && <span>{duration(team.stageSeconds)}</span>}
    </div>}
    <dl className="ops-team-facts">
      {(current === undefined || !gate) && <div><dt><Icon name="code" />{current !== undefined ? "Коды этапа" : "Коды зачтены"}</dt>
        <dd>{current !== undefined ? `${team.stageFinds} из ${team.stageRequired}` : team.finds}</dd></div>}
      {current !== undefined && !team.pointLocked && Boolean(team.stageThreshold) && <div>
        <dt><Icon name="check" />Порог сдачи</dt><dd>{Math.min(team.stageThreshold ?? 0, team.stageFinds + (team.stageSkips ?? 0) + (team.stageCredits ?? 0))} / {team.stageThreshold}</dd>
      </div>}
      {Boolean(team.stageSkips) && <div><dt><Icon name="code" />Сливов на этапе</dt><dd>{team.stageSkips}</dd></div>}
      {(team.stagePenaltySeconds ?? 0) > (team.surrenderPenaltySeconds ?? 0) && <div><dt><Icon name="clock" />Штраф за сливы</dt>
        <dd>+{duration((team.stagePenaltySeconds ?? 0) - (team.surrenderPenaltySeconds ?? 0))}</dd></div>}
      {Boolean(team.surrenderPenaltySeconds) && <div><dt><Icon name="clock" />Штраф за сдачу по таймеру</dt>
        <dd>+{duration(team.surrenderPenaltySeconds ?? 0)}</dd></div>}
      {Boolean(team.surrenderedStages) && <div><dt><Icon name="flag" />Сдач по таймеру</dt><dd>{team.surrenderedStages}</dd></div>}
      <div><dt><Icon name="close" />Неверных кодов</dt><dd>{team.errors}</dd></div>
      <div><dt><Icon name="light" />Использовано подсказок</dt><dd>{team.hints}</dd></div>
      {Boolean(team.timeAdjustment) && <div><dt><Icon name="clock" />Поправка времени</dt>
        <dd>{(team.timeAdjustment ?? 0) > 0 ? "+" : "−"}{duration(Math.abs(team.timeAdjustment ?? 0))}</dd></div>}
      <div><dt><Icon name="activity" />Последняя активность</dt>
        <dd>{team.lastActivity ? <time dateTime={team.lastActivity}>{time.format(new Date(team.lastActivity))}</time> : "—"}</dd></div>
    </dl>
    {showRoute && <TeamStageProgress key={team.id} game={game} team={team.id} snapshot={workspace.snapshotAt}
      canAct={canMessage && !workspace.resultsConfirmed} />}
    <details className="ops-roster">
      <summary>Состав <span>{team.players}</span></summary>
      <ul>{team.roster.map(player => <li key={player.id}>
        <span className="ops-roster-avatar" aria-hidden="true">{player.nickname?.slice(0, 2).toUpperCase() ?? "?"}</span>
        <span>{player.nickname ? playerHandle(player.nickname) : "Игрок"}</span>
        {player.guest && <small>Гость</small>}
      </li>)}</ul>
    </details>
    {canMessage && <div className="ops-detail-actions">
      <Link className="button primary" href={`?view=send&mode=team&recipient=${team.id}`}><Icon name="message" />Сообщение</Link>
      <Link className="button secondary" href={`?view=send&mode=team&recipient=${team.id}&hint=1`}><Icon name="light" />Подсказка</Link>
    </div>}
    {workspace.phase !== "waiting" && !workspace.resultsConfirmed &&
      <Link className="button secondary ops-incident-link" href={`?view=incident&team=${team.id}`}><Icon name="activity" />Действия с командой</Link>}
  </section>;
}

function MessageComposer({ game, workspace, initial, initialRecipient, hint, canSendTelegram, telegramDelivery, connected }: {
  game: string; workspace: GameOperationWorkspace; initial: Audience; initialRecipient: string; hint: boolean;
  canSendTelegram: boolean; telegramDelivery: TelegramDeliveryStatus[]; connected: boolean;
}) {
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<Audience>(initial);
  const [recipient, setRecipient] = useState(initialRecipient);
  const [sendAsHint, setSendAsHint] = useState(hint);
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
  const teams = workspace.teams.map(team => ({ value: team.id, label: team.name }));
  const stages = workspace.stages.map(stage => ({ value: String(stage.position), label: `${stage.position}. ${stage.title}` }));
  const options = audience === "stage" ? stages : teams;
  const canSend = workspace.phase === "active" || workspace.phase === "paused";
  const target = options.find(option => option.value === recipient);
  const recipients = workspace.teams.filter(team => audience === "all" ||
    (audience === "team" ? team.id === recipient : team.stagePosition === Number(recipient)))
    .reduce((sum, team) => sum + team.players, 0);
  const isHint = audience === "stage" || sendAsHint;
  return <section className="ops-compose" aria-labelledby="ops-compose-title">
    <h2 id="ops-compose-title">{isHint ? "Подсказка участникам" : "Сообщение участникам"}</h2>
    {!canSend ? <p className="ops-empty">Сообщения доступны после старта игры.</p> :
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
        {audience !== "stage" && <label className="ops-message-kind">
          <input type="checkbox" checked={sendAsHint} disabled={pending}
            onChange={event => setSendAsHint(event.target.checked)} />
          Отправить как подсказку
        </label>}
        <label className="ops-message-field">
          <span>Текст сообщения</span>
          <textarea name="message" rows={5} maxLength={500} required readOnly={pending}
            placeholder={isHint ? "Текст подсказки" : "Текст сообщения"} value={message} onChange={event => setMessage(event.target.value)} />
          <span aria-hidden="true">{message.length} / 500</span>
        </label>
        <div className="ops-message-audience">
          <span id="ops-recipient-label">Получатели</span>
          {audience === "all" ? <div className="ops-select"><Icon name="team" />Все экипажи ({teams.length})</div>
            : <SelectField name="recipient" labelledBy="ops-recipient-label" value={recipient} required
              onValueChange={setRecipient} disabled={pending} icon={<Icon name={audience === "team" ? "team" : "pin"} />}
              options={[{ value: "", label: audience === "team" ? "Выберите команду" : "Выберите этап" }, ...options]} />}
        </div>
        {message.trim() && <div className="ops-message-preview">
          <h3>Предпросмотр</h3>
          <div><Image src="/images/shum.webp" width={36} height={36} alt="" />
            <p><strong>{isHint ? "Подсказка организатора" : "Сообщение организатора"}</strong>{message.trim()}</p></div>
        </div>}
        {canSendTelegram && <label className="ops-message-kind">
          <input type="checkbox" name="telegram" defaultChecked disabled={pending} />
          Дублировать через ШУМа
        </label>}
        {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
        {feedback.notice && <p className="form-note success" role="status">{feedback.notice}</p>}
        <p className="ops-recipient-count">Игроков: {recipients}</p>
        <button type="submit" className="button primary" name="action" value="announce"
          disabled={!connected || pending || !message.trim() || (audience !== "all" && !target)}>
          <Icon name={isHint ? "light" : "message"} />{pending ? "Отправляем…" : "Отправить"}
        </button>
      </form>}
    {telegramDelivery.length > 0 && <section className="ops-telegram-delivery" aria-label="Доставка через ШУМа">
      <h3>Доставка через ШУМа</h3>
      <ul>{telegramDelivery.map(item => <li key={item.version}>
        <p>{item.message}</p>
        <small>{[
          item.sent > 0 && `Доставлено ${item.sent}`, item.pending > 0 && `В очереди ${item.pending}`,
          item.unavailable > 0 && `ШУМ недоступен у ${item.unavailable}`, item.failed > 0 && `Не доставлено ${item.failed}`,
          item.uncertain > 0 && `Нет подтверждения у ${item.uncertain}`,
        ].filter(Boolean).join(" · ")}</small>
      </li>)}</ul>
    </section>}
  </section>;
}

function GameControl({ game, workspace, connected }: { game: string; workspace: GameOperationWorkspace; connected: boolean }) {
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [feedback, submit, pending] = useActionState(async (previous: Parameters<typeof operateGame>[1], form: FormData) => {
    try {
      const result = await operateGame(game, previous, form);
      if (!result.error && form.get("action") === "finish") setConfirmFinish(false);
      return result;
    } catch {
      return { error: "Нет подтверждения действия. Когда связь вернётся, проверьте состояние игры перед повтором." };
    }
  }, {});
  const { phase, version, teams, stageCount, remainingSeconds, registrationOpen } = workspace;
  const inGame = phase === "active" || phase === "paused";
  const canStart = phase === "waiting" && !registrationOpen && teams.length > 0 && stageCount > 0;
  const control = phase === "paused" ? "resume" : phase === "active" ? "pause" : "start";
  const label = control === "pause" ? "Пауза" : control === "resume" ? "Продолжить" : "Старт";
  return <aside className="ops-sidebar" aria-label="Управление игрой">
    <header className="ops-summary">
      <div><h1>{workspace.title}</h1><span>{workspace.city} · Этапов: {stageCount}</span></div>
    </header>
    <form className="ops-control-form" action={submit} aria-busy={pending}>
      <input type="hidden" name="version" value={version} />
      <div className="ops-clock">
        <div>
          <span>{phase === "waiting" ? "Длительность игры" : phase === "paused" ? "Таймер на паузе" : "До завершения игры"}</span>
          <OperationTimer seconds={remainingSeconds} active={phase === "active"} />
        </div>
        {(inGame || phase === "waiting") && <button className={inGame ? "button secondary" : "button primary"} name="action" value={control}
          aria-label={label} title={label} disabled={!connected || pending || (!inGame && !canStart)}>
          <Icon name={control === "pause" ? "pause" : "play"} />{label}
        </button>}
      </div>
      {inGame && <button className="ops-finish-toggle" type="button" disabled={pending} onClick={() => setConfirmFinish(!confirmFinish)}
        aria-expanded={confirmFinish} aria-controls={confirmFinish ? "ops-finish" : undefined}>
        <Icon name="stop" />Завершить игру
      </button>}
      {confirmFinish && inGame && <div className="ops-finish" id="ops-finish">
        <p>Остановить игру для всех экипажей? Уже зачтённые коды сохранятся.</p>
        <div>
          <button className="button secondary" type="button" disabled={pending} onClick={() => setConfirmFinish(false)}>Отмена</button>
          <button className="button primary" name="action" value="finish" disabled={!connected || pending}>Завершить</button>
        </div>
      </div>}
    </form>
    <p className="ops-state" data-phase={phase}>{phases[phase]} <span role="status" data-connected={connected}>{connected ? "Связь" : "Нет связи"}</span></p>
    {phase === "waiting" && !canStart && <p className="form-note">{registrationOpen ? "Старт доступен после закрытия заявок."
      : teams.length === 0 ? "Для старта нужен утверждённый экипаж." : "Для старта добавьте этапы маршрута."}</p>}
    {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
    {feedback.notice && <p className="form-note success" role="status">{feedback.notice}</p>}
    <dl className="ops-counts">
      <div><dt><Icon name="team" /><span>Команд</span></dt><dd>{teams.length}</dd></div>
      <div><dt><Icon name="profile" /><span>Игроков</span></dt><dd>{teams.reduce((total, team) => total + team.players, 0)}</dd></div>
      <div><dt><Icon name="flag" /><span>На финише</span></dt><dd>{teams.filter(team => team.finished).length}</dd></div>
    </dl>
  </aside>;
}

type OperationSnapshot = { workspace: GameOperationWorkspace; telegramDelivery?: TelegramDeliveryStatus[] };

function isNewer(next: GameOperationWorkspace, current: GameOperationWorkspace) {
  return next.version > current.version || (next.version === current.version
    && (next.snapshotAt ?? 0) >= (current.snapshotAt ?? 0));
}

export function OperationConsole({ game, workspace: initialWorkspace, canSendTelegram, telegramDelivery: initialDelivery }: {
  game: string; workspace: GameOperationWorkspace; canSendTelegram: boolean; telegramDelivery: TelegramDeliveryStatus[];
}) {
  const query = useSearchParams();
  const [snapshot, setSnapshot] = useState<OperationSnapshot>();
  const current = snapshot && isNewer(snapshot.workspace, initialWorkspace) ? snapshot : null;
  const workspace = current?.workspace ?? initialWorkspace;
  const telegramDelivery = current?.telegramDelivery ?? initialDelivery;
  const { phase, teams, timeZone } = workspace;
  const [filter, setFilter] = useState("");
  const [connected, setConnected] = useState(true);
  const [denied, setDenied] = useState(false);
  const selected = teams.find(team => team.id === query.get("team"));
  const view = query.get("view");
  const detail = view === "team" && selected;
  const incident = view === "incident" && (!query.has("team") || selected);
  const mode = query.get("mode");
  const audience = mode === "team" || mode === "stage" ? mode : "all";
  const recipient = query.get("recipient") ?? "";
  const visible = teams.filter(team => team.name.toLocaleLowerCase("ru").includes(filter.trim().toLocaleLowerCase("ru")));
  const focused = detail || visible[0];
  const tones = new Map(teams.map(team => team.id).sort().map((id, index) =>
    [id, { number: String(index + 1).padStart(2, "0"), tone: index % 12 }]));

  const pollDelay = useEffectEvent(() =>
    (phase === "stopped" || phase === "expired") && !telegramDelivery.some(item => item.pending > 0) ? 15_000 : 5_000,
  );
  useEffect(() => {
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
  }, [game]);

  if (denied) return <div className="ops-workspace">
    <p className="empty-state" role="alert">Доступ к пульту закрыт. Войди снова или проверь назначение.</p>
    <Link className="button secondary" href="/operations">К списку игр</Link>
  </div>;

  return <div className="ops-console" data-view={incident ? "incident" : detail ? "team" : view || "list"}>
    <GameControl game={game} workspace={workspace} connected={connected} />
    <div className="ops-workspace">
      <nav className="ops-tabs" aria-label="Разделы пульта">
        <Link href="?" aria-current={view !== "send" && view !== "journal" ? "page" : undefined}>Команды</Link>
        <Link href="?view=send" aria-current={view === "send" ? "page" : undefined}>Связь</Link>
        <Link href="?view=journal" aria-current={view === "journal" ? "page" : undefined}>Журнал</Link>
      </nav>
      {view === "journal" ? <OperationJournal game={game} timeZone={timeZone} teams={teams} tones={tones} />
        : view === "send" ? <MessageComposer key={`${audience}-${recipient}-${query.get("hint")}`} game={game}
          workspace={workspace} initial={audience} initialRecipient={recipient} hint={query.get("hint") === "1"}
          canSendTelegram={canSendTelegram} telegramDelivery={telegramDelivery} connected={connected} />
        : incident ? <IncidentPanel key={`${selected?.id ?? "route"}:${query.get("stage") ?? ""}`} game={game} workspace={workspace}
          team={selected} connected={connected} selectedStage={query.get("stage") ?? undefined} />
        : <div className="ops-monitor" data-dense={workspace.stageCount < 1 || workspace.stageCount > 12}
            style={{ "--ops-stages": Math.max(1, workspace.stageCount) } as React.CSSProperties}>
          <section className="ops-monitor-list">
            <header><h2>Экипажи</h2><label><span className="visually-hidden">Найти экипаж</span>
              <input type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Найти экипаж" /></label></header>
            {visible.length > 0 ? <>
              {workspace.stageCount > 0 && workspace.stageCount <= 12 && <div className="ops-table-header" aria-hidden="true">
                <span>Экипаж</span><span>{workspace.stages.map(stage => <span key={stage.position}>{String(stage.position).padStart(2, "0")}</span>)}</span>
                <span>На этапе</span>
              </div>}
              <ul className="ops-team-list" aria-label="Команды игры">
                {visible.map(team => <TeamRow key={team.id} team={team} identity={tones.get(team.id)!}
                  workspace={workspace} selected={focused?.id === team.id} />)}
              </ul>
            </> : <p className="ops-empty">{filter ? "Экипажи не найдены." : "Утверждённых составов пока нет."}</p>}
            <div className="ops-monitor-actions">
              {(phase === "active" || phase === "paused") && !workspace.resultsConfirmed &&
                <Link className="button secondary ops-incident-link" href="?view=incident"><Icon name="activity" />Действия с маршрутом</Link>}
              <Link className="button secondary" href={`/operations/${game}/results`}><Icon name="rating" />Итоги</Link>
            </div>
          </section>
          {focused && <div className="ops-team-preview"><TeamDetail game={game} team={focused} identity={tones.get(focused.id)!}
            workspace={workspace} showRoute={Boolean(detail)} canMessage={phase === "active" || phase === "paused"} /></div>}
        </div>}
    </div>
  </div>;
}
