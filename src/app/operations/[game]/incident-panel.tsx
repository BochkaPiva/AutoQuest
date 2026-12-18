"use client";

import { SelectField } from "@/components/select-field";
import { ChevronRight, Clock3, CodeXml, MapPin, Minus, Plus, RotateCcw, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import type { GameIncident, GameOperationWorkspace, OperatorTeam } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";
import { resolveIncident } from "./actions";
import { DispatchDialog } from "../dispatch-dialog";

const incidentActions = {
  unlock: { label: "Открыть точку", icon: MapPin, detail: "Пропустить решение загадки" },
  skip: { label: "Снять этап", icon: Minus, detail: "Перевести дальше, сохранить коды" },
  credit: { label: "Зачесть код", icon: CodeXml, detail: "Записать обычный вклад игрока" },
  progress_credit: { label: "Добавить зачёт в порог", icon: Plus, detail: "Не влияет на личный XP" },
  threshold: { label: "Снизить порог", icon: SlidersHorizontal, detail: "Изменить требуемое число кодов" },
  time: { label: "Скорректировать время", icon: Clock3, detail: "Общая поправка экипажа" },
  disqualify: { label: "Дисквалифицировать", icon: TriangleAlert, detail: "Исключить из зачёта" },
  reinstate: { label: "Вернуть команду", icon: RotateCcw, detail: "Продолжить с сохранённого прогресса" },
} as const;

function crewLabel(workspace: GameOperationWorkspace, team: OperatorTeam) {
  const number = workspace.crewNumbers?.[team.id];
  return number ? `Экипаж ${String(number).padStart(2, "0")}` : "Экипаж";
}

function IncidentForm({ game, team, workspace, incident, cancel, connected, selectedStage }: {
  game: string; workspace: GameOperationWorkspace; team?: OperatorTeam; incident: GameIncident; cancel: () => void; connected: boolean;
  selectedStage?: string;
}) {
  const relief = incident === "threshold" || incident === "progress_credit";
  const withStage = incident === "unlock" || incident === "skip" || incident === "credit" || relief;
  const [stage, setStage] = useState(team?.stagePosition?.toString() ?? selectedStage ?? "");
  const [expectedVersion, setExpectedVersion] = useState(workspace.version);
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [player, setPlayer] = useState("");
  const [minutes, setMinutes] = useState(String((team?.timeAdjustment ?? 0) / 60));
  const [value, setValue] = useState("");
  const request = useRef<string | null>(null);
  const [feedback, submit, pending] = useActionState(async (_: Awaited<ReturnType<typeof resolveIncident>>, form: FormData) => {
    try {
      request.current ??= crypto.randomUUID();
      return await resolveIncident(game, request.current, form);
    } catch {
      return { error: "Нет подтверждения действия. Проверьте журнал или повторите эту же отправку после восстановления связи." };
    }
  }, {});
  const action = incidentActions[incident];
  const stageInfo = workspace.stages.find(item => item.position === Number(stage));
  const currentThreshold = team ? team.stageThreshold ?? team.stageRequired : stageInfo?.threshold;
  const remaining = currentThreshold === undefined ? undefined
    : team ? currentThreshold - team.stageFinds - (team.stageSkips ?? 0) - (team.stageCredits ?? 0) : currentThreshold - 1;
  const stale = expectedVersion !== workspace.version || Boolean(team && withStage && stage !== String(team.stagePosition ?? ""));
  const [acceptedConflict, setAcceptedConflict] = useState<typeof feedback>();
  const conflict = stale || (Boolean(feedback.stale) && acceptedConflict !== feedback);
  const stageAvailable = !withStage || Boolean(stageInfo && !workspace.removedStages?.includes(stageInfo.position)
    && !workspace.clockGates?.[stageInfo.position]);
  const invalidRelief = relief && (!/^[1-9]\d*$/.test(value) || Number(value) > Math.min(100, remaining ?? 100));
  const completed = Boolean(feedback.sent);
  const danger = incident === "disqualify" || incident === "skip";
  return <DispatchDialog title={completed ? "Решение записано в журнал" : action.label} close={cancel} pending={pending}>
    {completed ? <>
      <p className="form-note success" role="status"><Icon name="check" />Операция подтверждена сервером.</p>
      <button className="button primary" type="button" onClick={cancel}>Готово</button>
    </> :
      <form className="ops-incident-form" action={submit} aria-busy={pending} onChange={() => { request.current = null; }}>
        <input type="hidden" name="incident" value={incident} />
        <input type="hidden" name="version" value={expectedVersion} />
        {team && <input type="hidden" name="team" value={team.id} />}
        {withStage && <input type="hidden" name="stage" value={stage} />}
        <div className="dispatch-incident-scope" data-route={!team}>
          <p className="dispatch-eyebrow">Охват</p>
          <strong>{team ? `${team.name} · ${crewLabel(workspace, team).toLocaleLowerCase("ru")}` : `Весь маршрут · Экипажей ${workspace.teams.length}`}</strong>
          {withStage && stageInfo && <span>{String(stageInfo.position).padStart(2, "0")} · {stageInfo.title}</span>}
          <p>{action.detail}. {team ? "Только выбранный экипаж." : "Текущие и будущие подходящие прохождения."}</p>
        </div>
        {incident === "credit" && <>
          <SelectField label="Игрок" name="player" disabled={pending} value={player} required onValueChange={setPlayer}
            options={[{ value: "", label: "Выберите игрока" },
              ...(team?.roster ?? []).map(member => ({ value: member.id, label: playerHandle(member.nickname) })),
            ]} />
          <label>Код локации<input name="code" className="field" placeholder="3–7 цифр" pattern="[0-9]{3,7}|[A-Za-z0-9]{5}" spellCheck={false}
            autoCapitalize="characters" autoComplete="off" value={code} readOnly={pending} required
            onChange={event => setCode(event.target.value.toUpperCase())} /></label>
        </>}
        {incident === "time" && <label>Поправка, минуты · от −1440 до +1440<input name="minutes" className="field" type="number" step={1} min={-1440}
          max={1440} required value={minutes} readOnly={pending} onChange={event => setMinutes(event.target.value)} />
          <small>Минус уменьшит время, плюс добавит. Ноль снимет поправку.</small>
        </label>}
        {relief && <label htmlFor="dispatch-relief"><span>{incident === "threshold" ? "Новый порог" : "Сколько кодов зачесть"}
          {remaining !== undefined && (incident === "threshold" ? ` · текущий ${currentThreshold}` : ` · осталось ${Math.max(0, remaining)}`)}</span>
          <input id="dispatch-relief" aria-label={incident === "threshold" ? "Новый порог" : "Сколько кодов зачесть"}
            name="relief" className="field" type="number" min={1} max={Math.max(1, Math.min(100, remaining ?? 100))} step={1} required readOnly={pending}
            value={value} onChange={event => setValue(event.target.value)} />
          <small>{incident === "threshold" ? `${currentThreshold ?? "—"} → ${value || "—"} · записанные штрафы сохранятся`
            : "Реальные находки и личный XP сохранятся."}</small>
        </label>}
        <label>Причина · обязательно · до 400 символов<textarea name="reason" className="field" maxLength={400} rows={3}
          required readOnly={pending} value={reason} onChange={event => setReason(event.target.value)} /></label>
        {!connected && <p className="dispatch-warning" role="status">Нет связи. Ввод сохранён. Повторите после восстановления.</p>}
        {!stageAvailable && <p className="dispatch-warning" role="status">Эта локация больше недоступна для действия.</p>}
        {feedback.error && !feedback.stale && <p className="form-note error" role="alert">{feedback.error}</p>}
        {conflict && <div className="dispatch-warning" role="status">
          Экипаж сменил этап или состояние игры изменилось.
          <button className="button secondary" type="button" disabled={pending || !connected} onClick={() => {
            setExpectedVersion(workspace.version);
            if (team && withStage) setStage(team.stagePosition?.toString() ?? "");
            setAcceptedConflict(feedback);
            request.current = null;
          }}>Взять текущий этап и состояние</button>
        </div>}
        <div className="dispatch-dialog-actions">
          <button className="button secondary" type="button" disabled={pending} onClick={cancel}>Отмена</button>
          <button className={danger ? "button dispatch-danger" : "button primary"}
            disabled={!connected || pending || conflict || !stageAvailable || !reason.trim() || invalidRelief}>
            {pending ? "Подтверждаем…" : action.label}
          </button>
        </div>
      </form>}
  </DispatchDialog>;
}

export function IncidentPanel({ game, workspace, team, connected, selectedStage }: {
  game: string; workspace: GameOperationWorkspace; team?: OperatorTeam; connected: boolean; selectedStage?: string;
}) {
  const [incident, setIncident] = useState<GameIncident | null>(null);
  const availableStages = workspace.stages.filter(stage =>
    !workspace.clockGates?.[stage.position] && !workspace.removedStages?.includes(stage.position));
  const [routeStage, setRouteStage] = useState(() => availableStages.find(stage => String(stage.position) === selectedStage)?.position.toString()
    ?? availableStages.find(stage => workspace.teams.some(crew => crew.stagePosition === stage.position && !crew.finished))?.position.toString()
    ?? availableStages[0]?.position.toString() ?? "");
  const routeLive = workspace.phase === "active" || workspace.phase === "paused";
  const canAdvance = routeLive && (!team || (!team.finished && !team.disqualified && team.stagePosition != null
    && !workspace.clockGates?.[team.stagePosition]));
  const requestedStage = availableStages.find(stage => String(stage.position) === routeStage);
  const actions: GameIncident[] = [];
  if (canAdvance) {
    if (team ? team.pointLocked : requestedStage?.riddle !== false) actions.push("unlock");
    actions.push("skip");
    if (!team && (requestedStage?.threshold ?? 2) > 1) actions.push("threshold");
    if (team && !team.pointLocked) {
      const credited = team.stageFinds + (team.stageSkips ?? 0) + (team.stageCredits ?? 0);
      if (credited < (team.stageThreshold ?? team.stageRequired)) actions.push("progress_credit");
      actions.push("credit");
    }
  }
  if (team && workspace.phase !== "waiting" && workspace.phase !== "unavailable") {
    if (!team.disqualified) actions.push("time");
    actions.push(team.disqualified ? "reinstate" : "disqualify");
  }
  return <section className="ops-detail ops-incidents" aria-labelledby="ops-incident-heading">
    <p className="dispatch-eyebrow">{team ? crewLabel(workspace, team) : "Все экипажи"}</p>
    <h2 id="ops-incident-heading">{team ? "Действия с командой" : "Действия с маршрутом"}</h2>
    <p className={team ? "dispatch-gate-note" : "dispatch-warning"}>{team
      ? `Адресное решение · ${team.name}${team.stagePosition ? ` · этап ${String(team.stagePosition).padStart(2, "0")}` : ""}`
      : "Решение применяется ко всем подходящим прохождениям этапа."}</p>
    {!team && routeLive && availableStages.length > 0 && <SelectField label="Локация" value={requestedStage ? routeStage : ""}
      onValueChange={setRouteStage} options={[{ value: "", label: "Выберите локацию" }, ...availableStages
        .map(stage => ({ value: String(stage.position), label: `${String(stage.position).padStart(2, "0")} · ${stage.title}` }))]} />}
    {workspace.resultsConfirmed ? <p className="ops-empty">Протокол утверждён.</p>
      : actions.length > 0 ? <div className="ops-incident-options">
        {actions.map(item => {
          const action = incidentActions[item];
          return <button className="dispatch-incident-row" type="button" key={item} onClick={() => setIncident(item)}
            aria-label={action.label} disabled={!team && !requestedStage} data-danger={item === "skip" || item === "disqualify"}>
            <span><action.icon /></span><span><strong>{action.label}</strong><small>{action.detail}</small></span><ChevronRight />
          </button>;
        })}
      </div> : <p className="ops-empty">Действия с маршрутом доступны после старта.</p>}
    {incident && !workspace.resultsConfirmed && <IncidentForm key={incident} game={game} workspace={workspace} team={team}
      incident={incident} connected={connected} selectedStage={requestedStage?.position.toString()} cancel={() => setIncident(null)} />}
  </section>;
}
