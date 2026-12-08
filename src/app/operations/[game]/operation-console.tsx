"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { StageSegments } from "@/components/game-parts";
import { Icon } from "@/components/icons";
import type { GameOperationWorkspace, OperatorTeam } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";
import { operateGame } from "./actions";
import { OperationJournal, type TeamTone } from "./operation-journal";

const phases: Record<GameOperationWorkspace["phase"], string> = {
  unavailable: "Маршрут недоступен", waiting: "Ожидает старта", active: "Игра активна",
  paused: "На паузе", expired: "Время вышло", stopped: "Игра завершена",
};
const audiences = { all: "Всем", team: "Команде", stage: "По этапу" } as const;
type Audience = keyof typeof audiences;

function duration(seconds: number, hours = false) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, "0");
  return hours
    ? [Math.floor(minutes / 60), minutes % 60, seconds % 60].map(part => String(part).padStart(2, "0")).join(":")
    : `${minutes}:${remainder}`;
}

function currentStep(team: OperatorTeam, workspace: GameOperationWorkspace) {
  return workspace.stageCount > team.completed && !team.finished && workspace.phase !== "waiting"
    && workspace.phase !== "unavailable" ? team.completed + 1 : undefined;
}

function TeamRow({ team, identity, workspace }: { team: OperatorTeam; identity: TeamTone; workspace: GameOperationWorkspace }) {
  const current = currentStep(team, workspace);
  const active = workspace.phase === "active" && current !== undefined;
  const delayed = active && team.stageSeconds >= 20 * 60;
  const label = team.finished ? "Финиш" : delayed ? "Долго на этапе" : active ? "Сбор кодов" : phases[workspace.phase];
  return <li>
    <Link href={`?view=team&team=${team.id}`} className="ops-team" data-team-tone={identity.tone}>
      <span className="ops-team-number">{identity.number}</span>
      <div className="ops-team-progress">
        <div className="ops-team-heading">
          <strong>{team.name}</strong>
          <span className="ops-team-stage">{team.completed}/{workspace.stageCount}</span>
        </div>
        <StageSegments completed={team.completed} current={current} total={workspace.stageCount}
          label={`Пройденные этапы команды «${team.name}»`} />
        <span className="ops-team-status" data-status={delayed ? "delayed" : active || team.finished ? "live" : "neutral"}>
          {label}{active && <span> · {duration(team.stageSeconds)}</span>}
        </span>
      </div>
      <Icon name="forward" />
    </Link>
  </li>;
}

function TeamDetail({ team, identity, workspace, canMessage }: {
  team: OperatorTeam; identity: TeamTone; workspace: GameOperationWorkspace; canMessage: boolean;
}) {
  const current = currentStep(team, workspace);
  const time = new Intl.DateTimeFormat("ru-RU", { timeZone: workspace.timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return <section className="ops-detail" aria-labelledby="ops-team-title">
    <Link href="?" className="ops-panel-back"><Icon name="back" />Команды</Link>
    <div className="ops-detail-banner">
      <div>
        <h2 id="ops-team-title">{team.name}</h2>
        <span className="ops-team-number" data-team-tone={identity.tone}>{identity.number}</span>
      </div>
      <p>{team.completed} / {workspace.stageCount} этапов пройдено</p>
      <StageSegments completed={team.completed} current={current} total={workspace.stageCount} label="Пройденные этапы" />
    </div>
    {current !== undefined && <div className="ops-current-stage">
      <Icon name="pin" />
      <div><small>Этап {team.stagePosition ?? current}</small><strong>{team.stageTitle ?? `Этап ${current}`}</strong></div>
      {canMessage && <span>{duration(team.stageSeconds)}</span>}
    </div>}
    <dl className="ops-team-facts">
      <div><dt><Icon name="code" />{current !== undefined ? "Коды этапа" : "Коды зачтены"}</dt>
        <dd>{current !== undefined ? `${team.stageFinds} из ${team.stageRequired}` : team.finds}</dd></div>
      <div><dt><Icon name="close" />Неверных кодов</dt><dd>{team.errors}</dd></div>
      <div><dt><Icon name="light" />Использовано подсказок</dt><dd>{team.hints}</dd></div>
      <div><dt><Icon name="activity" />Последняя активность</dt>
        <dd>{team.lastActivity ? <time dateTime={team.lastActivity}>{time.format(new Date(team.lastActivity))}</time> : "—"}</dd></div>
    </dl>
    <section className="ops-roster" aria-label="Стартовый состав">
      <h3>Состав команды <span>{team.players}</span></h3>
      <ul>{team.roster.map(player => <li key={player.id}>
        <span className="ops-roster-avatar" aria-hidden="true">{player.nickname?.slice(0, 2).toUpperCase() ?? "?"}</span>
        <span>{player.nickname ? playerHandle(player.nickname) : "Игрок"}</span>
        {player.guest && <small>Гость</small>}
      </li>)}</ul>
    </section>
    {canMessage && <div className="ops-detail-actions">
      <Link className="button primary" href={`?view=send&mode=team&recipient=${team.id}`}><Icon name="message" />Сообщение команде</Link>
      <Link className="button secondary" href={`?view=send&mode=team&recipient=${team.id}&hint=1`}><Icon name="light" />Выдать подсказку</Link>
    </div>}
  </section>;
}

function MessageComposer({ game, workspace, initial, initialRecipient, hint }: {
  game: string; workspace: GameOperationWorkspace; initial: Audience; initialRecipient: string; hint: boolean;
}) {
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<Audience>(initial);
  const [recipient, setRecipient] = useState(initialRecipient);
  const [sendAsHint, setSendAsHint] = useState(hint);
  const [feedback, submit, pending] = useActionState(async (previous: Parameters<typeof operateGame>[1], form: FormData) => {
    try {
      const result = await operateGame(game, previous, form);
      if (result.sent) setMessage("");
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
  const isHint = audience === "stage" || sendAsHint;
  return <section className="ops-compose" aria-labelledby="ops-compose-title">
    <h2 id="ops-compose-title">{isHint ? "Подсказка участникам" : "Сообщение участникам"}</h2>
    {!canSend ? <p className="ops-empty">Сообщения доступны после старта игры.</p> :
      <form className="ops-message" action={submit} aria-busy={pending}>
        <input type="hidden" name="version" value={workspace.version} />
        <input type="hidden" name="audience" value={audience} />
        <input type="hidden" name="kind" value={isHint ? "hint" : "message"} />
        <div className="ops-pills" aria-label="Кому отправить">
          {(Object.keys(audiences) as Audience[]).map(option => <button key={option} type="button" disabled={pending}
            aria-pressed={option === audience} onClick={() => { setAudience(option); setRecipient(""); }}>
            {audiences[option]}
          </button>)}
        </div>
        {audience !== "stage" && <label className="ops-message-kind">
          <input type="checkbox" checked={sendAsHint} disabled={pending}
            onChange={event => setSendAsHint(event.target.checked)} />
          Отправить как подсказку
        </label>}
        <label className="ops-message-field">
          <span className="visually-hidden">Текст сообщения</span>
          <textarea name="message" rows={5} maxLength={500} required readOnly={pending}
            placeholder={isHint ? "Текст подсказки" : "Текст сообщения"} value={message} onChange={event => setMessage(event.target.value)} />
          <span aria-hidden="true">{message.length} / 500</span>
        </label>
        <div className="ops-message-audience">
          <span id="ops-recipient-label">Получатели</span>
          {audience === "all" ? <div className="ops-select"><Icon name="team" />Все экипажи ({teams.length})</div>
            : <div className="ops-select"><Icon name={audience === "team" ? "team" : "pin"} />
              <select name="recipient" aria-labelledby="ops-recipient-label" value={recipient} required
                onChange={event => setRecipient(event.target.value)} disabled={pending}>
                <option value="">{audience === "team" ? "Выберите команду" : "Выберите этап"}</option>
                {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select><Icon name="chevron" />
            </div>}
        </div>
        {message.trim() && <div className="ops-message-preview">
          <span>Предпросмотр в комнате{target ? ` · ${target.label}` : ""}</span>
          <div><Image src="/brand/monogram.webp" width={34} height={19} alt="" unoptimized />
            <p><strong>{isHint ? "Подсказка организатора" : "Сообщение организатора"}</strong>{message.trim()}</p></div>
        </div>}
        {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
        {feedback.notice && <p className="form-note success" role="status">{feedback.notice}</p>}
        <button type="submit" className="button primary" name="action" value="announce"
          disabled={pending || !message.trim() || (audience !== "all" && !target)}>
          <Icon name={isHint ? "light" : "message"} />{pending ? "Отправляем…" : "Отправить"}
        </button>
      </form>}
  </section>;
}

function GameControl({ game, workspace }: { game: string; workspace: GameOperationWorkspace }) {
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
      <Image src="/images/announcement-night.webp" width={72} height={72} alt="" />
      <div><h2>{workspace.title}</h2><p data-phase={phase}>{phases[phase]}</p><span>{workspace.city}</span></div>
    </header>
    <form className="ops-control-form" action={submit} aria-busy={pending}>
      <input type="hidden" name="version" value={version} />
      <div className="ops-clock">
        <div>
          <time role="timer">{remainingSeconds === null ? "—:—:—" : duration(remainingSeconds, true)}</time>
          <span>{phase === "waiting" ? "Длительность игры" : phase === "paused" ? "Таймер на паузе" : "До завершения игры"}</span>
        </div>
        {(inGame || phase === "waiting") && <button className="button primary" name="action" value={control}
          aria-label={label} title={label} disabled={pending || (!inGame && !canStart)}>
          <Icon name={control === "pause" ? "pause" : "play"} />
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
          <button className="button primary" name="action" value="finish" disabled={pending}>Завершить</button>
        </div>
      </div>}
    </form>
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

export function OperationConsole({ game, workspace }: { game: string; workspace: GameOperationWorkspace }) {
  const router = useRouter();
  const query = useSearchParams();
  const { phase, teams, timeZone } = workspace;
  const selected = teams.find(team => team.id === query.get("team"));
  const view = query.get("view");
  const detail = view === "team" && selected;
  const mode = query.get("mode");
  const audience = mode === "team" || mode === "stage" ? mode : "all";
  const recipient = query.get("recipient") ?? "";
  const tones = new Map(teams.map(team => team.id).sort().map((id, index) =>
    [id, { number: String(index + 1).padStart(2, "0"), tone: index % 12 }]));

  useEffect(() => {
    if (phase === "stopped" || phase === "expired") return;
    const update = () => { if (!document.hidden) router.refresh(); };
    const interval = window.setInterval(update, 5000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [router, phase]);

  return <div className="ops-console" data-section={view === "journal" || view === "send" || detail ? "detail" : "overview"}>
    <GameControl game={game} workspace={workspace} />
    <div className="ops-workspace">
      <nav className="ops-tabs" aria-label="Разделы пульта">
        <Link href="?" aria-current={view !== "send" && view !== "journal" ? "page" : undefined}>Команды</Link>
        <Link href="?view=send" aria-current={view === "send" ? "page" : undefined}>Связь</Link>
        <Link href="?view=journal" aria-current={view === "journal" ? "page" : undefined}>Журнал</Link>
      </nav>
      {view === "journal" ? <OperationJournal game={game} timeZone={timeZone} teams={teams} tones={tones} />
        : view === "send" ? <MessageComposer key={`${audience}-${recipient}-${query.get("hint")}`} game={game}
          workspace={workspace} initial={audience} initialRecipient={recipient} hint={query.get("hint") === "1"} />
        : detail ? <TeamDetail team={detail} identity={tones.get(detail.id)!} workspace={workspace}
          canMessage={phase === "active" || phase === "paused"} />
        : teams.length ? <ul className="ops-team-list" aria-label="Команды игры">
          {teams.map(team => <TeamRow key={team.id} team={team} identity={tones.get(team.id)!} workspace={workspace} />)}
        </ul> : <p className="ops-empty">Утверждённых составов пока нет.</p>}
    </div>
  </div>;
}
